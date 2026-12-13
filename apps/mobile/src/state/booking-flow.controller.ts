import {
  BOOKING_STATUSES,
  HOLD_STATUSES,
  PAYMENT_RECONCILIATION_STATES,
  PAYMENT_STATUSES,
  PAYMENT_TRANSACTION_STATUSES,
} from '@keram/constants';
import { KeramApiClient, KeramApiError } from '@keram/api-client';
import type {
  CreateHoldRequestDTO,
  HoldBookingResponseDTO,
  PaymentTransactionDTO,
  PublicRoomAvailabilitySummaryItemDTO,
  TouristBookingDetailDTO,
  VerifyPaymentResponseDTO,
} from '@keram/shared-types';
import { SECURE_STORAGE_KEYS, type ISecureStorageAdapter } from '../auth/secure-storage';
import {
  RazorpayCheckoutError,
  type IRazorpayCheckoutAdapter,
} from '../services/razorpay.adapter';
import {
  computeStayNights,
  formatCountdownSeconds,
  toInclusiveAvailabilityRange,
} from '../utils/mobile-date.util';

export interface ActiveCheckoutRecoveryPointer {
  bookingId: string;
  holdId: string;
  paymentId?: string;
}

export type CheckoutOutcomeStatus =
  | 'CONFIRMED'
  | 'RECONCILIATION_REQUIRED'
  | 'AWAITING_CONFIRMATION'
  | 'CANCELLED'
  | 'HOLD_EXPIRED'
  | 'FAILED';

export interface CheckoutExecutionResult {
  outcome: CheckoutOutcomeStatus;
  message: string;
  verification?: VerifyPaymentResponseDTO;
  recoveredBooking?: TouristBookingDetailDTO;
  recoveredPayment?: PaymentTransactionDTO | null;
}

export interface AvailabilityCheckOutcome {
  available: boolean;
  nights: number;
  minAvailableUnits: number;
  roomAvailability: PublicRoomAvailabilitySummaryItemDTO | null;
  reason?: string;
}

function generateIdempotencyKey(): string {
  const randomSuffix = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
  return `mob_${Date.now().toString(36)}_${randomSuffix}`;
}

function buildPayloadFingerprint(input: CreateHoldRequestDTO): string {
  return JSON.stringify({
    propertyId: input.propertyId,
    roomTypeId: input.roomTypeId,
    checkInDate: input.checkInDate,
    checkOutDate: input.checkOutDate,
    numberOfRooms: input.numberOfRooms,
    adults: input.adults,
    children: input.children,
    guestDetails: {
      primaryGuestName: input.guestDetails.primaryGuestName.trim(),
      contactEmail: input.guestDetails.contactEmail.trim().toLowerCase(),
      contactPhone: input.guestDetails.contactPhone.trim(),
      specialRequests: input.guestDetails.specialRequests?.trim() ?? null,
    },
  });
}

export class BookingFlowController {
  private lastHoldFingerprint: string | null = null;
  private activeHoldIdempotencyKey: string | null = null;
  private lastPayBookingId: string | null = null;
  private activePayIdempotencyKey: string | null = null;
  private inFlightCheckoutPromise: Promise<CheckoutExecutionResult> | null = null;

  constructor(
    private readonly apiClient: KeramApiClient,
    private readonly razorpayAdapter: IRazorpayCheckoutAdapter,
    private readonly storage: ISecureStorageAdapter
  ) {}

  public async checkRoomAvailability(params: {
    propertyId: string;
    roomTypeId: string;
    checkInDate: string;
    checkOutDate: string;
    numberOfRooms: number;
    adults: number;
    children: number;
  }): Promise<AvailabilityCheckOutcome> {
    const nights = computeStayNights(params.checkInDate, params.checkOutDate);
    if (nights <= 0) {
      return {
        available: false,
        nights: 0,
        minAvailableUnits: 0,
        roomAvailability: null,
        reason: 'Check-out date must be after check-in date.',
      };
    }

    const { startDate, endDate } = toInclusiveAvailabilityRange(
      params.checkInDate,
      params.checkOutDate
    );

    const res = await this.apiClient.properties.getAvailability(params.propertyId, {
      startDate,
      endDate,
      roomTypeId: params.roomTypeId,
      adults: params.adults,
      children: params.children,
    });

    const roomAvail =
      res.data.rooms.find((r) => r.roomTypeId === params.roomTypeId) ?? null;

    if (!roomAvail) {
      return {
        available: false,
        nights,
        minAvailableUnits: 0,
        roomAvailability: null,
        reason: 'Selected room cannot accommodate this party size or is unavailable.',
      };
    }

    if (roomAvail.dates.length < nights) {
      return {
        available: false,
        nights,
        minAvailableUnits: 0,
        roomAvailability: roomAvail,
        reason: 'Inventory has not been configured for all nights in your stay.',
      };
    }

    const minUnits = roomAvail.dates.reduce(
      (min, d) => Math.min(min, d.availableUnits),
      Number.POSITIVE_INFINITY
    );
    const hasShortage = roomAvail.dates.some(
      (d) => !d.isAvailable || d.availableUnits < params.numberOfRooms
    );

    if (hasShortage) {
      return {
        available: false,
        nights,
        minAvailableUnits: Number.isFinite(minUnits) ? minUnits : 0,
        roomAvailability: roomAvail,
        reason: `Insufficient inventory for ${params.numberOfRooms} room(s) across all selected nights.`,
      };
    }

    return {
      available: true,
      nights,
      minAvailableUnits: Number.isFinite(minUnits) ? minUnits : 0,
      roomAvailability: roomAvail,
    };
  }

  public getHoldIdempotencyKeyForAttempt(payload: CreateHoldRequestDTO): string {
    const fingerprint = buildPayloadFingerprint(payload);
    if (this.lastHoldFingerprint === fingerprint && this.activeHoldIdempotencyKey) {
      return this.activeHoldIdempotencyKey;
    }
    this.lastHoldFingerprint = fingerprint;
    this.activeHoldIdempotencyKey = generateIdempotencyKey();
    return this.activeHoldIdempotencyKey;
  }

  public resetHoldAttemptKey(): void {
    this.lastHoldFingerprint = null;
    this.activeHoldIdempotencyKey = null;
  }

  public async createOrRetryHold(
    payload: CreateHoldRequestDTO
  ): Promise<{ result: HoldBookingResponseDTO; isReplay: boolean }> {
    const idempotencyKey = this.getHoldIdempotencyKeyForAttempt(payload);
    const response = await this.apiClient.bookings.createHold(payload, idempotencyKey);

    await this.saveRecoveryPointer({
      bookingId: response.data.booking.id,
      holdId: response.data.hold.id,
    });

    return {
      result: response.data,
      isReplay: Boolean(response.idempotentReplay),
    };
  }

  public async refreshHoldStatus(holdId: string): Promise<HoldBookingResponseDTO> {
    const res = await this.apiClient.bookings.getHold(holdId);
    if (
      res.data.hold.status !== HOLD_STATUSES.ACTIVE ||
      formatCountdownSeconds(res.data.hold.expiresAt) === 0
    ) {
      await this.clearRecoveryPointer();
    }
    return res.data;
  }

  public async releaseHold(holdId: string): Promise<HoldBookingResponseDTO> {
    const res = await this.apiClient.bookings.releaseHold(holdId);
    this.resetHoldAttemptKey();
    await this.clearRecoveryPointer();
    return res.data;
  }

  public async executeCheckoutAndVerify(params: {
    bookingId: string;
    holdId: string;
    holdExpiresAt: string;
    guestPrefill?: { name?: string; email?: string; contact?: string };
  }): Promise<CheckoutExecutionResult> {
    if (this.inFlightCheckoutPromise) {
      return this.inFlightCheckoutPromise;
    }

    this.inFlightCheckoutPromise = this.runSingleFlightCheckout(params).finally(() => {
      this.inFlightCheckoutPromise = null;
    });

    return this.inFlightCheckoutPromise;
  }

  private async runSingleFlightCheckout(params: {
    bookingId: string;
    holdId: string;
    holdExpiresAt: string;
    guestPrefill?: { name?: string; email?: string; contact?: string };
  }): Promise<CheckoutExecutionResult> {
    // 1. Check authoritative hold state from backend before initiating checkout
    const latestHold = await this.apiClient.bookings.getHold(params.holdId);
    if (
      latestHold.data.hold.status !== HOLD_STATUSES.ACTIVE ||
      formatCountdownSeconds(latestHold.data.hold.expiresAt) === 0
    ) {
      await this.clearRecoveryPointer();
      return {
        outcome: 'HOLD_EXPIRED',
        message: 'Your 15-minute inventory hold has expired. Please check room availability again.',
      };
    }

    if (this.lastPayBookingId !== params.bookingId || !this.activePayIdempotencyKey) {
      this.lastPayBookingId = params.bookingId;
      this.activePayIdempotencyKey = generateIdempotencyKey();
    }

    await this.saveRecoveryPointer({
      bookingId: params.bookingId,
      holdId: params.holdId,
    });

    // 2. Initiate payment through backend (reuses existing PENDING order cleanly)
    let initiation;
    try {
      initiation = await this.apiClient.payments.initiateBookingPayment(params.bookingId, {
        idempotencyKey: this.activePayIdempotencyKey,
        notes: { source: 'mobile_app' },
      });
    } catch (err) {
      if (err instanceof KeramApiError && err.code === 'HOLD_NOT_ACTIVE') {
        await this.clearRecoveryPointer();
        return {
          outcome: 'HOLD_EXPIRED',
          message: err.message,
        };
      }
      return {
        outcome: 'FAILED',
        message: err instanceof Error ? err.message : 'Could not initiate payment.',
      };
    }

    await this.saveRecoveryPointer({
      bookingId: params.bookingId,
      holdId: params.holdId,
      paymentId: initiation.data.payment.id,
    });

    // 3. Open Razorpay Checkout strictly with server-issued keyId, orderId, amountPaise
    let sdkPayload;
    try {
      sdkPayload = await this.razorpayAdapter.openCheckout(
        initiation.data.checkout,
        params.guestPrefill
      );
    } catch (err) {
      if (err instanceof RazorpayCheckoutError && err.kind === 'CANCELLED') {
        return {
          outcome: 'CANCELLED',
          message: 'Payment checkout was cancelled. Your hold remains active until expiry.',
        };
      }
      return {
        outcome: 'FAILED',
        message:
          err instanceof Error
            ? err.message
            : 'Payment checkout failed. You can check status or retry while hold is active.',
      };
    }

    // 4. Never trust SDK callback as confirmed booking — submit to backend verify endpoint
    try {
      const verifyRes = await this.apiClient.payments.verifyPayment(sdkPayload);
      const verification = verifyRes.data;

      if (verification.requiresManualReconciliation) {
        await this.clearRecoveryPointer();
        return {
          outcome: 'RECONCILIATION_REQUIRED',
          message:
            'Payment was captured after your hold expired. Booking was not confirmed; manual reconciliation has been flagged.',
          verification,
        };
      }

      if (verification.confirmed && verification.bookingStatus === BOOKING_STATUSES.CONFIRMED) {
        await this.clearRecoveryPointer();
        return {
          outcome: 'CONFIRMED',
          message: 'Payment verified and booking confirmed.',
          verification,
        };
      }

      return {
        outcome: 'AWAITING_CONFIRMATION',
        message: 'Payment received; awaiting final booking confirmation.',
        verification,
      };
    } catch (verifyErr) {
      // If network drops after checkout SDK succeeded, recover authoritatively from backend
      if (verifyErr instanceof KeramApiError && (verifyErr.status === 0 || verifyErr.status >= 500 || verifyErr.status === 408)) {
        return this.recoverBookingAndPaymentStatus(params.bookingId);
      }

      return {
        outcome: 'FAILED',
        message:
          verifyErr instanceof Error
            ? verifyErr.message
            : 'Payment verification failed on server.',
      };
    }
  }

  /**
   * Authoritative recovery check (used after app restart or interrupted network call).
   * Never creates a duplicate payment order automatically.
   */
  public async recoverBookingAndPaymentStatus(bookingId: string): Promise<CheckoutExecutionResult> {
    const bookingRes = await this.apiClient.bookings.getBooking(bookingId);
    const booking = bookingRes.data.booking;

    let latestPayment: PaymentTransactionDTO | null = null;
    if (booking.latestPayment) {
      try {
        const payRes = await this.apiClient.payments.getPayment(booking.latestPayment.id);
        latestPayment = payRes.data.payment;
      } catch {
        // Fallback to summary embedded in getBooking
      }
    }

    const effectiveReconciliation =
      latestPayment?.reconciliationState === PAYMENT_RECONCILIATION_STATES.LATE_PAYMENT_HOLD_EXPIRED ||
      latestPayment?.requiresManualReconciliation ||
      booking.paymentStatus === PAYMENT_STATUSES.RECONCILIATION_REQUIRED ||
      booking.latestPayment?.requiresManualReconciliation;

    if (effectiveReconciliation) {
      await this.clearRecoveryPointer();
      return {
        outcome: 'RECONCILIATION_REQUIRED',
        message:
          'Payment was captured after the inventory hold expired. Manual reconciliation is in progress.',
        recoveredBooking: booking,
        recoveredPayment: latestPayment,
      };
    }

    if (booking.status === BOOKING_STATUSES.CONFIRMED) {
      await this.clearRecoveryPointer();
      return {
        outcome: 'CONFIRMED',
        message: 'Your booking is confirmed.',
        recoveredBooking: booking,
        recoveredPayment: latestPayment,
      };
    }

    const paymentCaptured =
      latestPayment?.status === PAYMENT_TRANSACTION_STATUSES.CAPTURED ||
      booking.latestPayment?.status === PAYMENT_TRANSACTION_STATUSES.CAPTURED;

    if (paymentCaptured) {
      return {
        outcome: 'AWAITING_CONFIRMATION',
        message:
          'Payment is captured by Razorpay, awaiting booking confirmation sync. Tap Refresh Status shortly.',
        recoveredBooking: booking,
        recoveredPayment: latestPayment,
      };
    }

    if (
      booking.status === BOOKING_STATUSES.EXPIRED ||
      booking.status === BOOKING_STATUSES.RELEASED ||
      booking.hold?.status === HOLD_STATUSES.EXPIRED ||
      booking.hold?.status === HOLD_STATUSES.RELEASED
    ) {
      await this.clearRecoveryPointer();
      return {
        outcome: 'HOLD_EXPIRED',
        message: 'Your inventory hold is no longer active. Please start a new search.',
        recoveredBooking: booking,
        recoveredPayment: latestPayment,
      };
    }

    return {
      outcome: 'AWAITING_CONFIRMATION',
      message: 'Pending payment completion. You can resume checkout or refresh status.',
      recoveredBooking: booking,
      recoveredPayment: latestPayment,
    };
  }

  public async saveRecoveryPointer(pointer: ActiveCheckoutRecoveryPointer): Promise<void> {
    await this.storage.setItemAsync(
      SECURE_STORAGE_KEYS.ACTIVE_CHECKOUT_RECOVERY,
      JSON.stringify(pointer)
    );
  }

  public async getRecoveryPointer(): Promise<ActiveCheckoutRecoveryPointer | null> {
    const raw = await this.storage.getItemAsync(SECURE_STORAGE_KEYS.ACTIVE_CHECKOUT_RECOVERY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<ActiveCheckoutRecoveryPointer>;
      if (typeof parsed.bookingId === 'string' && typeof parsed.holdId === 'string') {
        return {
          bookingId: parsed.bookingId,
          holdId: parsed.holdId,
          paymentId: typeof parsed.paymentId === 'string' ? parsed.paymentId : undefined,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  public async clearRecoveryPointer(): Promise<void> {
    await this.storage.deleteItemAsync(SECURE_STORAGE_KEYS.ACTIVE_CHECKOUT_RECOVERY);
  }
}
