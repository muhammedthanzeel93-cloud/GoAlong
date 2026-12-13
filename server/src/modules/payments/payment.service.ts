import crypto from 'node:crypto';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  BOOKING_STATUSES,
  HOLD_STATUSES,
  HTTP_STATUS,
  IDEMPOTENCY_KEY_TTL_HOURS,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_RESOURCE_TYPES,
  NOTIFICATION_TYPES,
  PAYMENT_PROVIDERS,
  PAYMENT_RECONCILIATION_STATES,
  PAYMENT_STATUSES,
  PAYMENT_TRANSACTION_STATUSES,
  RAZORPAY_WEBHOOK_EVENTS,
  WEBHOOK_EVENT_STATUSES,
} from '@keram/constants';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  UnprocessableEntityError,
  ValidationError,
} from '../../shared/errors/index.js';
import {
  AuditLogService,
  auditLogService as defaultAuditService,
} from '../audit/audit-log.service.js';
import {
  notificationService as defaultNotificationService,
  NotificationService,
} from '../notifications/notification.service.js';
import { getTodayInIST } from '../rooms/room-date.util.js';
import {
  defaultPaymentProviderFactory,
  PaymentProviderFactory,
} from './providers/payment-provider.factory.js';
import {
  paymentRepository as defaultPaymentRepository,
  PaymentRepository,
} from './payment.repository.js';
import { RazorpayWebhookPayloadSchema } from './payment.validation.js';
import type {
  InitiatePaymentInputDTO,
  IPaymentDocument,
  IPaymentIdempotencyDocument,
  PaymentDTO,
  PaymentInitiationDTO,
  PaymentRequestMeta,
  PaymentVerificationResultDTO,
  VerifyRazorpayPaymentInputDTO,
  WebhookProcessingResultDTO,
} from './payment.types.js';

function generatePaymentReference(): string {
  const datePart = getTodayInIST().replace(/-/g, '');
  const randomHex = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `PAY-${datePart}-${randomHex}`;
}

function stableHashInitiatePayload(
  bookingId: string,
  input: InitiatePaymentInputDTO
): string {
  const sortedNotes = input.notes
    ? Object.keys(input.notes)
        .sort()
        .reduce<Record<string, string>>((acc, key) => {
          acc[key] = input.notes![key];
          return acc;
        }, {})
    : null;

  return crypto
    .createHash('sha256')
    .update(JSON.stringify({ bookingId, notes: sortedNotes }))
    .digest('hex');
}

function toPaymentDTO(doc: IPaymentDocument): PaymentDTO {
  return {
    id: doc._id.toString(),
    paymentReference: doc.paymentReference,
    bookingId: doc.bookingId.toString(),
    holdId: doc.holdId.toString(),
    provider: doc.provider,
    providerOrderId: doc.providerOrderId ?? null,
    providerPaymentId: doc.providerPaymentId ?? null,
    amountPaise: doc.amountPaise,
    currency: doc.currency,
    status: doc.status,
    reconciliationState: doc.reconciliationState,
    requiresManualReconciliation: doc.requiresManualReconciliation,
    failureCode: doc.failureCode ?? null,
    failureDescription: doc.failureDescription ?? null,
    paidAt: doc.paidAt ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export class PaymentService {
  constructor(
    private readonly repository: PaymentRepository = defaultPaymentRepository,
    private readonly providerFactory: PaymentProviderFactory = defaultPaymentProviderFactory,
    private readonly auditService: AuditLogService = defaultAuditService,
    private readonly notificationService: NotificationService = defaultNotificationService
  ) {}

  private async ensureActiveTourist(touristAccountId: string): Promise<void> {
    const account = await this.repository.findAccountById(touristAccountId);
    if (!account) {
      throw new NotFoundError('Tourist account not found');
    }
    if (account.status !== ACCOUNT_STATUSES.ACTIVE) {
      throw new ForbiddenError('Your account is not active');
    }
    if (account.accountType !== ACCOUNT_TYPES.TOURIST) {
      throw new ForbiddenError('Only tourist accounts can manage booking payments');
    }
  }

  public async initiatePayment(
    touristAccountId: string,
    bookingId: string,
    idempotencyKey: string | undefined,
    input: InitiatePaymentInputDTO = {},
    meta: PaymentRequestMeta = {}
  ): Promise<{ response: PaymentInitiationDTO; isReplay: boolean }> {
    await this.ensureActiveTourist(touristAccountId);

    const provider = this.providerFactory.getProvider(PAYMENT_PROVIDERS.RAZORPAY);
    let claimedIdempotency: IPaymentIdempotencyDocument | null = null;

    if (idempotencyKey) {
      const requestHash = stableHashInitiatePayload(bookingId, input);
      const expiresAt = new Date(
        Date.now() + IDEMPOTENCY_KEY_TTL_HOURS * 60 * 60 * 1000
      );

      const idempotencyClaim = await this.repository.claimOrFindIdempotencyKey({
        touristAccountId,
        bookingId,
        idempotencyKey,
        requestHash,
        expiresAt,
      });

      if (idempotencyClaim.isExisting) {
        const existing = idempotencyClaim.record;
        if (existing.requestHash !== requestHash) {
          throw new ConflictError(
            'Idempotency key has already been used with a different payment payload',
            'IDEMPOTENCY_KEY_CONFLICT'
          );
        }
        if (existing.responsePayload) {
          return {
            response: existing.responsePayload as unknown as PaymentInitiationDTO,
            isReplay: true,
          };
        }
        throw new ConflictError(
          'A payment initiation request with this idempotency key is currently in progress',
          'IDEMPOTENCY_REQUEST_IN_PROGRESS'
        );
      }

      claimedIdempotency = idempotencyClaim.record;
    }

    try {
      const booking = await this.repository.findBookingByIdAndTourist(
        bookingId,
        touristAccountId
      );
      if (!booking) {
        throw new NotFoundError('Booking not found');
      }

      if (
        booking.status === BOOKING_STATUSES.CONFIRMED ||
        booking.paymentStatus === PAYMENT_STATUSES.PAID ||
        booking.paymentStatus === PAYMENT_STATUSES.RECONCILIATION_REQUIRED
      ) {
        throw new ConflictError(
          'Booking payment has already been completed or requires reconciliation',
          'BOOKING_ALREADY_PAID'
        );
      }

      if (booking.status !== BOOKING_STATUSES.AWAITING_PAYMENT) {
        throw new ConflictError(
          `Booking cannot accept payment in status '${booking.status}'`,
          'BOOKING_NOT_PAYABLE'
        );
      }

      const hold = await this.repository.findHoldById(booking.holdId);
      const now = new Date();
      if (
        !hold ||
        hold.status !== HOLD_STATUSES.ACTIVE ||
        hold.expiresAt <= now
      ) {
        throw new ConflictError(
          'Inventory hold is expired, released, or no longer active',
          'HOLD_NOT_ACTIVE'
        );
      }

      const authoritativeAmountPaise = booking.priceSnapshot.grandTotalPaise;
      if (
        !Number.isInteger(authoritativeAmountPaise) ||
        authoritativeAmountPaise < 1
      ) {
        throw new UnprocessableEntityError(
          'Booking quote amount is invalid for payment processing'
        );
      }

      const alreadyCaptured = await this.repository.findCapturedPaymentByBooking(
        booking._id
      );
      if (alreadyCaptured) {
        throw new ConflictError(
          'A captured payment already exists for this booking',
          'PAYMENT_ALREADY_CAPTURED'
        );
      }

      // Reuse an existing active PENDING order for this booking instead of spawning duplicate provider orders
      const existingPending = await this.repository.findPendingPaymentByBooking(
        booking._id
      );
      if (
        existingPending &&
        existingPending.providerOrderId &&
        existingPending.amountPaise === authoritativeAmountPaise
      ) {
        const keyId = provider.getPublicCheckoutKey();
        const replayResponse: PaymentInitiationDTO = {
          payment: toPaymentDTO(existingPending),
          checkout: {
            provider: PAYMENT_PROVIDERS.RAZORPAY,
            keyId,
            orderId: existingPending.providerOrderId,
            amountPaise: existingPending.amountPaise,
            currency: 'INR',
            bookingReference: booking.bookingReference,
          },
          bookingStatus: booking.status,
          bookingPaymentStatus: booking.paymentStatus,
        };

        if (claimedIdempotency) {
          await this.repository.completeIdempotencyRecord(
            claimedIdempotency._id,
            {
              paymentId: existingPending._id,
              providerOrderId: existingPending.providerOrderId,
              responseStatusCode: 200,
              responsePayload: replayResponse as unknown as Record<
                string,
                unknown
              >,
            }
          );
        }

        return { response: replayResponse, isReplay: true };
      }

      const paymentReference = generatePaymentReference();
      const createdPayment = await this.repository.createPayment({
        paymentReference,
        bookingId: booking._id,
        holdId: hold._id,
        touristAccountId: booking.touristAccountId,
        businessProfileId: booking.businessProfileId,
        provider: PAYMENT_PROVIDERS.RAZORPAY,
        amountPaise: authoritativeAmountPaise,
      });

      const mergedNotes: Record<string, string> = {
        ...(input.notes ?? {}),
        bookingReference: booking.bookingReference,
        paymentReference,
      };

      let providerOrder;
      try {
        providerOrder = await provider.createOrder({
          amountPaise: authoritativeAmountPaise,
          currency: 'INR',
          receipt: paymentReference,
          notes: mergedNotes,
        });
      } catch (err) {
        const failureCode =
          err instanceof AppError
            ? err.code
            : 'PAYMENT_PROVIDER_ORDER_FAILED';
        const failureDescription =
          err instanceof Error
            ? err.message
            : 'Failed to create payment provider order';

        await this.repository.markPaymentOrderCreationFailed(
          createdPayment._id,
          failureCode,
          failureDescription
        );

        await this.auditService.createLog({
          adminAccountId: touristAccountId,
          targetAccountId: touristAccountId,
          targetEntity: 'PAYMENT',
          targetId: createdPayment._id,
          action: 'PAYMENT_PROVIDER_ORDER_FAILED',
          reason: failureCode,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            bookingId: booking._id.toString(),
            paymentReference,
            amountPaise: authoritativeAmountPaise,
          },
        });

        throw err;
      }

      const keyId = provider.getPublicCheckoutKey();
      const initiated = await this.repository.runTransaction(async (session) => {
        const updatedPayment = await this.repository.markPaymentOrderCreated(
          createdPayment._id,
          providerOrder.providerOrderId,
          session
        );
        if (!updatedPayment) {
          throw new ConflictError(
            'Unable to attach provider order to payment record',
            'PAYMENT_STATE_CONFLICT'
          );
        }

        const updatedBooking =
          (await this.repository.transitionBookingToPaymentPending(
            booking._id,
            session
          )) ?? (await this.repository.findBookingById(booking._id, session));

        if (!updatedBooking) {
          throw new NotFoundError('Booking not found');
        }

        await this.auditService.createLog(
          {
            adminAccountId: touristAccountId,
            targetAccountId: touristAccountId,
            targetEntity: 'PAYMENT',
            targetId: updatedPayment._id,
            action: 'PAYMENT_INITIATED',
            reason: `Initiated Razorpay sandbox order (${paymentReference})`,
            metadata: {
              ipAddress: meta.ipAddress,
              userAgent: meta.userAgent,
              bookingId: booking._id.toString(),
              holdId: hold._id.toString(),
              paymentReference,
              providerOrderId: providerOrder.providerOrderId,
              amountPaise: authoritativeAmountPaise,
            },
          },
          session
        );

        return {
          payment: toPaymentDTO(updatedPayment),
          checkout: {
            provider: PAYMENT_PROVIDERS.RAZORPAY,
            keyId,
            orderId: providerOrder.providerOrderId,
            amountPaise: authoritativeAmountPaise,
            currency: 'INR' as const,
            bookingReference: updatedBooking.bookingReference,
          },
          bookingStatus: updatedBooking.status,
          bookingPaymentStatus: updatedBooking.paymentStatus,
        };
      });

      if (claimedIdempotency) {
        await this.repository.completeIdempotencyRecord(claimedIdempotency._id, {
          paymentId: createdPayment._id,
          providerOrderId: providerOrder.providerOrderId,
          responseStatusCode: 201,
          responsePayload: initiated as unknown as Record<string, unknown>,
        });
      }

      return { response: initiated, isReplay: false };
    } catch (err) {
      if (claimedIdempotency) {
        await this.repository
          .deleteIdempotencyRecord(claimedIdempotency._id)
          .catch(() => {});
      }
      throw err;
    }
  }

  public async verifyPayment(
    touristAccountId: string,
    dto: VerifyRazorpayPaymentInputDTO,
    meta: PaymentRequestMeta = {}
  ): Promise<PaymentVerificationResultDTO> {
    await this.ensureActiveTourist(touristAccountId);

    const provider = this.providerFactory.getProvider(PAYMENT_PROVIDERS.RAZORPAY);
    const isSignatureValid = provider.verifyPaymentSignature({
      orderId: dto.razorpay_order_id,
      paymentId: dto.razorpay_payment_id,
      signature: dto.razorpay_signature,
    });

    if (!isSignatureValid) {
      throw new UnauthorizedError(
        'Invalid payment verification signature',
        'INVALID_PAYMENT_SIGNATURE'
      );
    }

    const payment = await this.repository.findPaymentByProviderOrderIdAndTourist(
      PAYMENT_PROVIDERS.RAZORPAY,
      dto.razorpay_order_id,
      touristAccountId
    );
    if (!payment) {
      throw new NotFoundError('Payment record not found');
    }

    if (payment.status === PAYMENT_TRANSACTION_STATUSES.CAPTURED) {
      if (
        payment.providerPaymentId &&
        payment.providerPaymentId !== dto.razorpay_payment_id
      ) {
        throw new ConflictError(
          'This payment order has already been captured under a different provider payment ID',
          'PAYMENT_ALREADY_CAPTURED'
        );
      }

      const [booking, hold] = await Promise.all([
        this.repository.findBookingById(payment.bookingId),
        this.repository.findHoldById(payment.holdId),
      ]);
      if (!booking || !hold) {
        throw new NotFoundError('Associated booking or hold not found');
      }

      return {
        payment: toPaymentDTO(payment),
        bookingStatus: booking.status,
        bookingPaymentStatus: booking.paymentStatus,
        holdStatus: hold.status,
        confirmed: booking.status === BOOKING_STATUSES.CONFIRMED,
        requiresManualReconciliation: payment.requiresManualReconciliation,
      };
    }

    const providerPayment = await provider.fetchPayment(dto.razorpay_payment_id);

    if (
      providerPayment.providerOrderId !== payment.providerOrderId ||
      providerPayment.providerPaymentId !== dto.razorpay_payment_id ||
      providerPayment.amountPaise !== payment.amountPaise ||
      providerPayment.currency !== payment.currency
    ) {
      throw new AppError(
        'Provider payment details do not match internal payment record',
        HTTP_STATUS.UNPROCESSABLE_ENTITY,
        'PAYMENT_MISMATCH'
      );
    }

    if (providerPayment.status === 'failed') {
      await this.repository.runTransaction(async (session) => {
        const failedPayment = await this.repository.transitionPaymentToFailed(
          payment._id,
          providerPayment.providerPaymentId,
          providerPayment.errorCode,
          providerPayment.errorDescription,
          session
        );
        if (failedPayment) {
          await this.repository.transitionBookingToPaymentFailed(
            payment.bookingId,
            session
          );
          await this.auditService.createLog(
            {
              adminAccountId: touristAccountId,
              targetAccountId: touristAccountId,
              targetEntity: 'PAYMENT',
              targetId: payment._id,
              action: 'PAYMENT_FAILED',
              reason: providerPayment.errorCode ?? 'PROVIDER_PAYMENT_FAILED',
              metadata: {
                ipAddress: meta.ipAddress,
                userAgent: meta.userAgent,
                bookingId: payment.bookingId.toString(),
                providerOrderId: payment.providerOrderId,
                providerPaymentId: providerPayment.providerPaymentId,
              },
            },
            session
          );

          await this.notificationService.enqueueOutboxEvent(
            {
              dedupKey: `payment_failed:${payment._id.toString()}`,
              recipientAccountId: payment.touristAccountId,
              notificationType: NOTIFICATION_TYPES.PAYMENT_FAILED,
              category: NOTIFICATION_CATEGORIES.PAYMENT,
              title: 'Payment Failed',
              body: 'Your booking payment could not be completed. Retry while your hold is active.',
              relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
              relatedResourceId: payment.bookingId.toString(),
              bookingId: payment.bookingId.toString(),
            },
            session
          );
        }
      });
      this.notificationService.scheduleAsyncWorkerDispatch();

      throw new ConflictError(
        'Payment failed at the payment provider',
        'PAYMENT_FAILED'
      );
    }

    if (providerPayment.status !== 'captured') {
      if (providerPayment.status === 'authorized') {
        await this.repository.runTransaction(async (session) => {
          const authPayment =
            await this.repository.transitionPaymentToAuthorized(
              payment._id,
              providerPayment.providerPaymentId,
              session
            );
          if (authPayment) {
            await this.auditService.createLog(
              {
                adminAccountId: touristAccountId,
                targetAccountId: touristAccountId,
                targetEntity: 'PAYMENT',
                targetId: payment._id,
                action: 'PAYMENT_AUTHORIZED',
                reason: 'Provider reported payment authorized, awaiting capture',
                metadata: {
                  ipAddress: meta.ipAddress,
                  userAgent: meta.userAgent,
                  bookingId: payment.bookingId.toString(),
                  providerPaymentId: providerPayment.providerPaymentId,
                },
              },
              session
            );
          }
        });
      }

      throw new ConflictError(
        `Payment is currently '${providerPayment.status}' and cannot confirm booking until captured`,
        'PAYMENT_NOT_CAPTURED'
      );
    }

    return this.confirmCapturedPaymentAndConsumeHold(
      payment._id.toString(),
      dto.razorpay_payment_id,
      'CHECKOUT_VERIFY',
      meta
    );
  }

  public async confirmCapturedPaymentAndConsumeHold(
    paymentId: string,
    providerPaymentId: string,
    source: 'CHECKOUT_VERIFY' | 'WEBHOOK_CAPTURED',
    meta: PaymentRequestMeta = {}
  ): Promise<PaymentVerificationResultDTO> {
    const verificationResult = await this.repository.runTransaction(async (session) => {
      const payment = await this.repository.findPaymentById(paymentId, session);
      if (!payment) {
        throw new NotFoundError('Payment record not found');
      }

      const booking = await this.repository.findBookingById(
        payment.bookingId,
        session
      );
      if (!booking) {
        throw new NotFoundError('Booking not found');
      }

      const hold = await this.repository.findHoldById(booking.holdId, session);
      if (!hold) {
        throw new NotFoundError('Inventory hold not found');
      }

      // Idempotent guard: already captured by a concurrent verify or webhook call
      if (payment.status === PAYMENT_TRANSACTION_STATUSES.CAPTURED) {
        return {
          payment: toPaymentDTO(payment),
          bookingStatus: booking.status,
          bookingPaymentStatus: booking.paymentStatus,
          holdStatus: hold.status,
          confirmed: booking.status === BOOKING_STATUSES.CONFIRMED,
          requiresManualReconciliation: payment.requiresManualReconciliation,
        };
      }

      const now = new Date();
      let consumedHold = null;

      if (booking.status === BOOKING_STATUSES.AWAITING_PAYMENT) {
        consumedHold =
          await this.repository.transitionHoldToConsumedIfActiveUnexpired(
            booking.holdId,
            now,
            session
          );
      }

      if (consumedHold) {
        const capturedPayment =
          await this.repository.transitionPaymentToCaptured(
            payment._id,
            {
              providerPaymentId,
              paidAt: now,
              reconciliationState: PAYMENT_RECONCILIATION_STATES.NONE,
              requiresManualReconciliation: false,
            },
            session
          );

        if (!capturedPayment) {
          const latestPayment = await this.repository.findPaymentById(
            payment._id,
            session
          );
          const latestBooking = await this.repository.findBookingById(
            booking._id,
            session
          );
          const latestHold = await this.repository.findHoldById(
            hold._id,
            session
          );
          return {
            payment: toPaymentDTO(latestPayment ?? payment),
            bookingStatus: latestBooking?.status ?? booking.status,
            bookingPaymentStatus:
              latestBooking?.paymentStatus ?? booking.paymentStatus,
            holdStatus: latestHold?.status ?? hold.status,
            confirmed:
              (latestBooking?.status ?? booking.status) ===
              BOOKING_STATUSES.CONFIRMED,
            requiresManualReconciliation:
              latestPayment?.requiresManualReconciliation ?? false,
          };
        }

        const confirmedBooking =
          await this.repository.transitionBookingToConfirmed(
            booking._id,
            session
          );
        if (!confirmedBooking) {
          throw new ConflictError(
            'Unable to confirm booking due to concurrent state change',
            'BOOKING_CONFIRMATION_CONFLICT'
          );
        }

        await this.auditService.createLog(
          {
            adminAccountId: payment.touristAccountId,
            targetAccountId: payment.touristAccountId,
            targetEntity: 'PAYMENT',
            targetId: payment._id,
            action: 'PAYMENT_CAPTURED',
            reason: `Payment captured via ${source} (${payment.paymentReference})`,
            metadata: {
              ipAddress: meta.ipAddress,
              userAgent: meta.userAgent,
              source,
              bookingId: booking._id.toString(),
              holdId: hold._id.toString(),
              providerOrderId: payment.providerOrderId,
              providerPaymentId,
              amountPaise: payment.amountPaise,
            },
          },
          session
        );

        await this.auditService.createLog(
          {
            adminAccountId: payment.touristAccountId,
            targetAccountId: payment.touristAccountId,
            targetEntity: 'BOOKING',
            targetId: booking._id,
            action: 'BOOKING_CONFIRMED',
            reason: `Booking confirmed upon captured payment (${confirmedBooking.bookingReference})`,
            metadata: {
              source,
              paymentId: payment._id.toString(),
              holdId: hold._id.toString(),
              bookingReference: confirmedBooking.bookingReference,
            },
          },
          session
        );

        await this.notificationService.enqueueOutboxEvent(
          {
            dedupKey: `payment_captured:${payment._id.toString()}`,
            recipientAccountId: payment.touristAccountId,
            notificationType: NOTIFICATION_TYPES.PAYMENT_CAPTURED,
            category: NOTIFICATION_CATEGORIES.PAYMENT,
            title: 'Payment Captured',
            body: `Your payment for booking ${confirmedBooking.bookingReference} succeeded.`,
            relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
            relatedResourceId: booking._id.toString(),
            bookingId: booking._id.toString(),
          },
          session
        );

        await this.notificationService.enqueueOutboxEvent(
          {
            dedupKey: `booking_confirmed:${booking._id.toString()}`,
            recipientAccountId: payment.touristAccountId,
            notificationType: NOTIFICATION_TYPES.BOOKING_CONFIRMED,
            category: NOTIFICATION_CATEGORIES.BOOKING,
            title: 'Booking Confirmed',
            body: `Your stay (${confirmedBooking.bookingReference}) is confirmed.`,
            relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
            relatedResourceId: booking._id.toString(),
            bookingId: booking._id.toString(),
          },
          session
        );

        return {
          payment: toPaymentDTO(capturedPayment),
          bookingStatus: confirmedBooking.status,
          bookingPaymentStatus: confirmedBooking.paymentStatus,
          holdStatus: consumedHold.status,
          confirmed: true,
          requiresManualReconciliation: false,
        };
      }

      // CRITICAL LATE-PAYMENT RECONCILIATION PATH:
      // Hold expired, released, or booking is no longer AWAITING_PAYMENT.
      // Never consume hold, never confirm booking, never recreate/decrement inventory.
      const lateCapturedPayment =
        await this.repository.transitionPaymentToCaptured(
          payment._id,
          {
            providerPaymentId,
            paidAt: now,
            reconciliationState:
              PAYMENT_RECONCILIATION_STATES.LATE_PAYMENT_HOLD_EXPIRED,
            requiresManualReconciliation: true,
          },
          session
        );

      if (!lateCapturedPayment) {
        const latestPayment = await this.repository.findPaymentById(
          payment._id,
          session
        );
        return {
          payment: toPaymentDTO(latestPayment ?? payment),
          bookingStatus: booking.status,
          bookingPaymentStatus: booking.paymentStatus,
          holdStatus: hold.status,
          confirmed: booking.status === BOOKING_STATUSES.CONFIRMED,
          requiresManualReconciliation:
            latestPayment?.requiresManualReconciliation ?? true,
        };
      }

      const reconciledBooking =
        await this.repository.transitionBookingToReconciliationRequired(
          booking._id,
          session
        );

      await this.auditService.createLog(
        {
          adminAccountId: payment.touristAccountId,
          targetAccountId: payment.touristAccountId,
          targetEntity: 'PAYMENT',
          targetId: payment._id,
          action: 'PAYMENT_LATE_RECONCILIATION_REQUIRED',
          reason: `Payment captured after hold expiry/release via ${source}; manual reconciliation required`,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            source,
            bookingId: booking._id.toString(),
            holdId: hold._id.toString(),
            holdStatus: hold.status,
            holdExpiresAt: hold.expiresAt.toISOString(),
            providerOrderId: payment.providerOrderId,
            providerPaymentId,
            amountPaise: payment.amountPaise,
          },
        },
        session
      );

      await this.notificationService.enqueueOutboxEvent(
        {
          dedupKey: `payment_reconciliation:${payment._id.toString()}`,
          recipientAccountId: payment.touristAccountId,
          notificationType: NOTIFICATION_TYPES.PAYMENT_RECONCILIATION_REQUIRED,
          category: NOTIFICATION_CATEGORIES.SECURITY,
          isEssential: true,
          title: 'Payment Reconciliation Required',
          body: `Payment for booking ${booking.bookingReference} arrived after hold expiry. Check status.`,
          relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
          relatedResourceId: booking._id.toString(),
          bookingId: booking._id.toString(),
        },
        session
      );

      const finalBookingStatus = reconciledBooking?.status ?? booking.status;
      const finalPaymentStatus =
        reconciledBooking?.paymentStatus ??
        PAYMENT_STATUSES.RECONCILIATION_REQUIRED;

      return {
        payment: toPaymentDTO(lateCapturedPayment),
        bookingStatus: finalBookingStatus,
        bookingPaymentStatus: finalPaymentStatus,
        holdStatus: hold.status,
        confirmed: false,
        requiresManualReconciliation: true,
      };
    });

    this.notificationService.scheduleAsyncWorkerDispatch();
    return verificationResult;
  }

  public async processRazorpayWebhook(
    rawBody: Buffer,
    signatureHeader: string | undefined,
    eventIdHeader: string | undefined,
    meta: PaymentRequestMeta = {}
  ): Promise<WebhookProcessingResultDTO> {
    if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
      throw new ValidationError('Webhook raw JSON body is required', [
        { field: 'body', message: 'Expected non-empty raw application/json body' },
      ]);
    }

    const provider = this.providerFactory.getProvider(PAYMENT_PROVIDERS.RAZORPAY);
    if (
      !signatureHeader ||
      !provider.verifyWebhookSignature(rawBody, signatureHeader)
    ) {
      throw new UnauthorizedError(
        'Invalid Razorpay webhook signature',
        'INVALID_WEBHOOK_SIGNATURE'
      );
    }

    const normalizedEventId = eventIdHeader?.trim();
    if (!normalizedEventId || normalizedEventId.length > 140) {
      throw new ValidationError(
        'Valid x-razorpay-event-id header is required',
        [
          {
            field: 'x-razorpay-event-id',
            message: 'Missing or invalid webhook event identifier header',
          },
        ]
      );
    }

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new ValidationError('Webhook payload is not valid JSON', [
        { field: 'body', message: 'Malformed JSON webhook body' },
      ]);
    }

    const parsedPayload = RazorpayWebhookPayloadSchema.safeParse(rawJson);
    if (!parsedPayload.success) {
      throw new ValidationError(
        'Invalid Razorpay webhook payload structure',
        parsedPayload.error.errors.map((err) => ({
          field: err.path.join('.') || 'body',
          message: err.message,
        }))
      );
    }

    const { event: eventType, payload } = parsedPayload.data;
    const entity = payload.payment?.entity;
    const providerOrderId = entity?.order_id ?? null;
    const providerPaymentId = entity?.id ?? null;
    const payloadHash = crypto
      .createHash('sha256')
      .update(rawBody)
      .digest('hex');

    const claim = await this.repository.claimWebhookEvent({
      provider: PAYMENT_PROVIDERS.RAZORPAY,
      providerEventId: normalizedEventId,
      eventType,
      payloadHash,
      providerOrderId,
      providerPaymentId,
    });

    if (!claim.claimed) {
      return {
        processed: false,
        duplicate: true,
        ignored: claim.event.processingStatus === WEBHOOK_EVENT_STATUSES.IGNORED,
        status: claim.event.processingStatus,
        reasonCode: claim.event.reasonCode ?? null,
        eventId: normalizedEventId,
        eventType,
        paymentId: claim.event.paymentId?.toString() ?? null,
        bookingId: null,
      };
    }

    const eventRecord = claim.event;

    try {
      const supportedEvents: string[] = Object.values(RAZORPAY_WEBHOOK_EVENTS);
      if (!entity || !supportedEvents.includes(eventType)) {
        await this.repository.markWebhookEventResult(eventRecord._id, {
          processingStatus: WEBHOOK_EVENT_STATUSES.IGNORED,
          reasonCode: 'UNSUPPORTED_EVENT_TYPE',
        });
        return {
          processed: false,
          duplicate: false,
          ignored: true,
          status: WEBHOOK_EVENT_STATUSES.IGNORED,
          reasonCode: 'UNSUPPORTED_EVENT_TYPE',
          eventId: normalizedEventId,
          eventType,
          paymentId: null,
          bookingId: null,
        };
      }

      const payment = await this.repository.findPaymentByProviderIds(
        PAYMENT_PROVIDERS.RAZORPAY,
        providerOrderId,
        providerPaymentId
      );

      if (!payment) {
        await this.repository.markWebhookEventResult(eventRecord._id, {
          processingStatus: WEBHOOK_EVENT_STATUSES.IGNORED,
          reasonCode: 'UNKNOWN_PAYMENT',
        });
        return {
          processed: false,
          duplicate: false,
          ignored: true,
          status: WEBHOOK_EVENT_STATUSES.IGNORED,
          reasonCode: 'UNKNOWN_PAYMENT',
          eventId: normalizedEventId,
          eventType,
          paymentId: null,
          bookingId: null,
        };
      }

      if (
        (entity.amount !== undefined && entity.amount !== payment.amountPaise) ||
        (entity.currency !== undefined && entity.currency !== payment.currency)
      ) {
        await this.repository.markWebhookEventResult(eventRecord._id, {
          processingStatus: WEBHOOK_EVENT_STATUSES.IGNORED,
          paymentId: payment._id,
          reasonCode: 'AMOUNT_OR_CURRENCY_MISMATCH',
        });
        return {
          processed: false,
          duplicate: false,
          ignored: true,
          status: WEBHOOK_EVENT_STATUSES.IGNORED,
          reasonCode: 'AMOUNT_OR_CURRENCY_MISMATCH',
          eventId: normalizedEventId,
          eventType,
          paymentId: payment._id.toString(),
          bookingId: payment.bookingId.toString(),
        };
      }

      if (eventType === RAZORPAY_WEBHOOK_EVENTS.PAYMENT_AUTHORIZED) {
        if (
          payment.status === PAYMENT_TRANSACTION_STATUSES.CAPTURED ||
          payment.status === PAYMENT_TRANSACTION_STATUSES.REFUND_PENDING ||
          payment.status === PAYMENT_TRANSACTION_STATUSES.REFUNDED
        ) {
          await this.repository.markWebhookEventResult(eventRecord._id, {
            processingStatus: WEBHOOK_EVENT_STATUSES.IGNORED,
            paymentId: payment._id,
            reasonCode: 'STALE_EVENT_ALREADY_CAPTURED',
          });
          return {
            processed: false,
            duplicate: false,
            ignored: true,
            status: WEBHOOK_EVENT_STATUSES.IGNORED,
            reasonCode: 'STALE_EVENT_ALREADY_CAPTURED',
            eventId: normalizedEventId,
            eventType,
            paymentId: payment._id.toString(),
            bookingId: payment.bookingId.toString(),
          };
        }

        await this.repository.runTransaction(async (session) => {
          const authPayment =
            await this.repository.transitionPaymentToAuthorized(
              payment._id,
              entity.id,
              session
            );
          if (authPayment) {
            await this.auditService.createLog(
              {
                adminAccountId: payment.touristAccountId,
                targetAccountId: payment.touristAccountId,
                targetEntity: 'PAYMENT',
                targetId: payment._id,
                action: 'PAYMENT_AUTHORIZED',
                reason: `Webhook ${eventType} received`,
                metadata: {
                  ipAddress: meta.ipAddress,
                  providerEventId: normalizedEventId,
                  bookingId: payment.bookingId.toString(),
                  providerPaymentId: entity.id,
                },
              },
              session
            );
          }
        });
        this.notificationService.scheduleAsyncWorkerDispatch();

        await this.repository.markWebhookEventResult(eventRecord._id, {
          processingStatus: WEBHOOK_EVENT_STATUSES.PROCESSED,
          paymentId: payment._id,
          providerPaymentId: entity.id,
        });

        return {
          processed: true,
          duplicate: false,
          ignored: false,
          status: WEBHOOK_EVENT_STATUSES.PROCESSED,
          reasonCode: null,
          eventId: normalizedEventId,
          eventType,
          paymentId: payment._id.toString(),
          bookingId: payment.bookingId.toString(),
        };
      }

      if (eventType === RAZORPAY_WEBHOOK_EVENTS.PAYMENT_FAILED) {
        if (
          payment.status === PAYMENT_TRANSACTION_STATUSES.CAPTURED ||
          payment.status === PAYMENT_TRANSACTION_STATUSES.REFUND_PENDING ||
          payment.status === PAYMENT_TRANSACTION_STATUSES.REFUNDED
        ) {
          await this.repository.markWebhookEventResult(eventRecord._id, {
            processingStatus: WEBHOOK_EVENT_STATUSES.IGNORED,
            paymentId: payment._id,
            reasonCode: 'STALE_FAILED_AFTER_CAPTURE',
          });
          return {
            processed: false,
            duplicate: false,
            ignored: true,
            status: WEBHOOK_EVENT_STATUSES.IGNORED,
            reasonCode: 'STALE_FAILED_AFTER_CAPTURE',
            eventId: normalizedEventId,
            eventType,
            paymentId: payment._id.toString(),
            bookingId: payment.bookingId.toString(),
          };
        }

        await this.repository.runTransaction(async (session) => {
          const failedPayment =
            await this.repository.transitionPaymentToFailed(
              payment._id,
              entity.id,
              entity.error_code ?? null,
              entity.error_description ?? null,
              session
            );
          if (failedPayment) {
            await this.repository.transitionBookingToPaymentFailed(
              payment.bookingId,
              session
            );
            await this.auditService.createLog(
              {
                adminAccountId: payment.touristAccountId,
                targetAccountId: payment.touristAccountId,
                targetEntity: 'PAYMENT',
                targetId: payment._id,
                action: 'PAYMENT_FAILED',
                reason: entity.error_code ?? `Webhook ${eventType}`,
                metadata: {
                  ipAddress: meta.ipAddress,
                  providerEventId: normalizedEventId,
                  bookingId: payment.bookingId.toString(),
                  providerPaymentId: entity.id,
                },
              },
              session
            );

            await this.notificationService.enqueueOutboxEvent(
              {
                dedupKey: `payment_failed:${payment._id.toString()}`,
                recipientAccountId: payment.touristAccountId,
                notificationType: NOTIFICATION_TYPES.PAYMENT_FAILED,
                category: NOTIFICATION_CATEGORIES.PAYMENT,
                title: 'Payment Failed',
                body: 'Your booking payment failed. Please retry if your hold is still active.',
                relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
                relatedResourceId: payment.bookingId.toString(),
                bookingId: payment.bookingId.toString(),
              },
              session
            );
          }
        });
        this.notificationService.scheduleAsyncWorkerDispatch();

        await this.repository.markWebhookEventResult(eventRecord._id, {
          processingStatus: WEBHOOK_EVENT_STATUSES.PROCESSED,
          paymentId: payment._id,
          providerPaymentId: entity.id,
        });

        return {
          processed: true,
          duplicate: false,
          ignored: false,
          status: WEBHOOK_EVENT_STATUSES.PROCESSED,
          reasonCode: null,
          eventId: normalizedEventId,
          eventType,
          paymentId: payment._id.toString(),
          bookingId: payment.bookingId.toString(),
        };
      }

      // payment.captured
      const captureResult = await this.confirmCapturedPaymentAndConsumeHold(
        payment._id.toString(),
        entity.id,
        'WEBHOOK_CAPTURED',
        meta
      );

      await this.repository.markWebhookEventResult(eventRecord._id, {
        processingStatus: WEBHOOK_EVENT_STATUSES.PROCESSED,
        paymentId: payment._id,
        providerPaymentId: entity.id,
        reasonCode: captureResult.requiresManualReconciliation
          ? 'LATE_PAYMENT_HOLD_EXPIRED'
          : null,
      });

      return {
        processed: true,
        duplicate: false,
        ignored: false,
        status: WEBHOOK_EVENT_STATUSES.PROCESSED,
        reasonCode: captureResult.requiresManualReconciliation
          ? 'LATE_PAYMENT_HOLD_EXPIRED'
          : null,
        eventId: normalizedEventId,
        eventType,
        paymentId: payment._id.toString(),
        bookingId: payment.bookingId.toString(),
      };
    } catch (err) {
      const failureCode =
        err instanceof AppError ? err.code : 'WEBHOOK_PROCESSING_ERROR';
      await this.repository
        .markWebhookEventResult(eventRecord._id, {
          processingStatus: WEBHOOK_EVENT_STATUSES.FAILED,
          failureCode,
        })
        .catch(() => {});
      throw err;
    }
  }

  public async getOwnPayment(
    touristAccountId: string,
    paymentId: string
  ): Promise<PaymentDTO> {
    await this.ensureActiveTourist(touristAccountId);

    const payment = await this.repository.findPaymentByIdAndTourist(
      paymentId,
      touristAccountId
    );
    if (!payment) {
      throw new NotFoundError('Payment not found');
    }

    return toPaymentDTO(payment);
  }

  public async getPaymentByBookingForTourist(
    touristAccountId: string,
    bookingId: string
  ): Promise<{
    payment: PaymentDTO;
    bookingStatus: string;
    bookingPaymentStatus: string;
  }> {
    await this.ensureActiveTourist(touristAccountId);

    const booking = await this.repository.findBookingByIdAndTourist(
      bookingId,
      touristAccountId
    );
    if (!booking) {
      throw new NotFoundError('Booking not found');
    }

    const payment = await this.repository.findLatestPaymentByBookingAndTourist(
      booking._id,
      touristAccountId
    );
    if (!payment) {
      throw new NotFoundError('No payment record found for this booking');
    }

    return {
      payment: toPaymentDTO(payment),
      bookingStatus: booking.status,
      bookingPaymentStatus: booking.paymentStatus,
    };
  }
}

export const paymentService = new PaymentService();
