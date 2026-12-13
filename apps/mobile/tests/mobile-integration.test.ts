import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOKING_STATUSES,
  HOLD_STATUSES,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_RESOURCE_TYPES,
  NOTIFICATION_TYPES,
  PAYMENT_PROVIDERS,
  PAYMENT_RECONCILIATION_STATES,
  PAYMENT_STATUSES,
  PAYMENT_TRANSACTION_STATUSES,
  ROOM_PRICING_UNITS,
} from '@keram/constants';
import { KeramApiClient, KeramApiError } from '@keram/api-client';
import { BookingFlowController } from '../src/state/booking-flow.controller';
import {
  MobileNotificationCoordinator,
  validateNotificationRoutingData,
} from '../src/notifications/notification-coordinator';
import {
  deriveScreenUiState,
  describeBookingStatusBadge,
  describePaymentStatusBadge,
} from '../src/screens/screen-state.helpers';
import {
  RazorpayCheckoutError,
  type IRazorpayCheckoutAdapter,
} from '../src/services/razorpay.adapter';
import { type ISecureStorageAdapter } from '../src/auth/secure-storage';
import type { IMobileNotificationAdapter } from '../src/services/notifications.adapter';

function createMemorySecureStore(): ISecureStorageAdapter {
  const store = new Map<string, string>();
  return {
    getItemAsync: async (key) => store.get(key) ?? null,
    setItemAsync: async (key, value) => {
      store.set(key, value);
    },
    deleteItemAsync: async (key) => {
      store.delete(key);
    },
  };
}

describe('Day 27: Mobile Offline, Retry, Screen States, Payment Recovery & Deep-Link Security', () => {
  it('handles offline hold failure + retry with identical Idempotency-Key and transitions loading/empty/error/ready UI states', async () => {
    const emptyState = deriveScreenUiState({
      loading: false,
      error: null,
      itemCount: 0,
      emptyMessage: 'No bookings found',
    });
    assert.equal(emptyState.kind, 'empty');

    const loadingState = deriveScreenUiState({ loading: true, error: null, itemCount: 0 });
    assert.equal(loadingState.kind, 'loading');

    const errorState = deriveScreenUiState({
      loading: false,
      error: 'Network offline. Please try again.',
      itemCount: 0,
    });
    assert.equal(errorState.kind, 'error');

    const storage = createMemorySecureStore();
    const seenKeys: string[] = [];
    let attempt = 0;

    const api = new KeramApiClient({
      baseUrl: 'http://127.0.0.1:5000/api/v1',
      tokenProvider: {
        getAccessToken: () => 'mem_access_token',
        refreshAccessToken: async () => null,
      },
      fetchFn: (async (url, init) => {
        const u = String(url);
        if (u.endsWith('/tourist/bookings/holds') && init?.method === 'POST') {
          attempt += 1;
          const headers = init.headers as Record<string, string>;
          seenKeys.push(headers['Idempotency-Key']);
          if (attempt === 1) {
            throw new TypeError('Network request failed (offline)');
          }
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                booking: {
                  id: '65f1a2b3c4d5e6f7a8b9c001',
                  bookingReference: 'KER-20261212-MBL01',
                  touristAccountId: '65f1a2b3c4d5e6f7a8b9c099',
                  propertyId: '65f1a2b3c4d5e6f7a8b9c010',
                  roomTypeId: '65f1a2b3c4d5e6f7a8b9c011',
                  status: BOOKING_STATUSES.AWAITING_PAYMENT,
                  paymentStatus: PAYMENT_STATUSES.UNPAID,
                  checkInDate: '2026-12-20',
                  checkOutDate: '2026-12-22',
                  nights: 2,
                  numberOfRooms: 1,
                  adults: 2,
                  children: 0,
                  priceSnapshot: {
                    currency: 'INR',
                    basePricePaise: 400000,
                    pricingUnit: ROOM_PRICING_UNITS.PER_NIGHT,
                    numberOfRooms: 1,
                    nights: 2,
                    subtotalPaise: 800000,
                    taxPaise: 0,
                    taxApplied: false,
                    grandTotalPaise: 800000,
                    quotedAt: new Date().toISOString(),
                  },
                  guestDetails: {
                    primaryGuestName: 'Kavya Nair',
                    contactEmail: 'kavya@example.com',
                    contactPhone: '+919847088990',
                  },
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
                hold: {
                  id: '65f1a2b3c4d5e6f7a8b9c002',
                  bookingId: '65f1a2b3c4d5e6f7a8b9c001',
                  touristAccountId: '65f1a2b3c4d5e6f7a8b9c099',
                  propertyId: '65f1a2b3c4d5e6f7a8b9c010',
                  roomTypeId: '65f1a2b3c4d5e6f7a8b9c011',
                  checkInDate: '2026-12-20',
                  checkOutDate: '2026-12-22',
                  numberOfRooms: 1,
                  status: HOLD_STATUSES.ACTIVE,
                  expiresAt: new Date(Date.now() + 900_000).toISOString(),
                  releasedAt: null,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              },
            }),
            { status: 201 }
          );
        }
        return new Response(JSON.stringify({ success: false, message: 'Unhandled mock' }), { status: 404 });
      }) as typeof fetch,
    });

    const checkout: IRazorpayCheckoutAdapter = {
      isNativeAvailable: () => true,
      openCheckout: async () => ({
        razorpay_order_id: 'order_m27',
        razorpay_payment_id: 'pay_m27',
        razorpay_signature: 'sig_m27',
      }),
    };

    const controller = new BookingFlowController(api, checkout, storage);
    const input = {
      propertyId: '65f1a2b3c4d5e6f7a8b9c010',
      roomTypeId: '65f1a2b3c4d5e6f7a8b9c011',
      checkInDate: '2026-12-20',
      checkOutDate: '2026-12-22',
      numberOfRooms: 1,
      adults: 2,
      children: 0,
      guestDetails: {
        primaryGuestName: 'Kavya Nair',
        contactEmail: 'kavya@example.com',
        contactPhone: '+919847088990',
      },
    };

    await assert.rejects(
      () => controller.createOrRetryHold(input),
      (err: unknown) => err instanceof KeramApiError && err.code === 'NETWORK_ERROR'
    );
    const retryRes = await controller.createOrRetryHold(input);

    assert.equal(attempt, 2);
    assert.equal(seenKeys[0], seenKeys[1]);
    assert.equal(retryRes.result.booking.priceSnapshot.grandTotalPaise, 800000);
    assert.equal(deriveScreenUiState({ loading: false, error: null, itemCount: 1 }).kind, 'ready');
  });

  it('recovers authoritative booking state after checkout cancellation or app restart and renders reconciliation badges', async () => {
    const storage = createMemorySecureStore();
    const futureIso = new Date(Date.now() + 600_000).toISOString();
    let restartPhase = false;

    const api = new KeramApiClient({
      baseUrl: 'http://127.0.0.1:5000/api/v1',
      tokenProvider: {
        getAccessToken: () => 'mem_access_token',
        refreshAccessToken: async () => null,
      },
      fetchFn: (async (url) => {
        const u = String(url);
        if (u.endsWith('/holds/65f1a2b3c4d5e6f7a8b9c102')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                hold: { id: '65f1a2b3c4d5e6f7a8b9c102', status: HOLD_STATUSES.ACTIVE, expiresAt: futureIso },
                booking: { id: '65f1a2b3c4d5e6f7a8b9c101' },
              },
            }),
            { status: 200 }
          );
        }
        if (u.endsWith('/tourist/bookings/65f1a2b3c4d5e6f7a8b9c101/payments')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                payment: {
                  id: '65f1a2b3c4d5e6f7a8b9c201',
                  paymentReference: 'PAY-20261212-REC',
                  bookingId: '65f1a2b3c4d5e6f7a8b9c101',
                  holdId: '65f1a2b3c4d5e6f7a8b9c102',
                  provider: PAYMENT_PROVIDERS.RAZORPAY,
                  providerOrderId: 'order_rec_27',
                  providerPaymentId: null,
                  amountPaise: 500000,
                  currency: 'INR',
                  status: PAYMENT_TRANSACTION_STATUSES.PENDING,
                  reconciliationState: PAYMENT_RECONCILIATION_STATES.NONE,
                  requiresManualReconciliation: false,
                  failureCode: null,
                  failureDescription: null,
                  paidAt: null,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
                checkout: {
                  provider: PAYMENT_PROVIDERS.RAZORPAY,
                  keyId: 'rzp_test_day27',
                  orderId: 'order_rec_27',
                  amountPaise: 500000,
                  currency: 'INR',
                  bookingReference: 'KER-20261212-REC',
                },
                bookingStatus: BOOKING_STATUSES.AWAITING_PAYMENT,
                bookingPaymentStatus: PAYMENT_STATUSES.PENDING,
              },
            }),
            { status: 201 }
          );
        }
        if (u.endsWith('/tourist/bookings/65f1a2b3c4d5e6f7a8b9c101')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                booking: {
                  id: '65f1a2b3c4d5e6f7a8b9c101',
                  bookingReference: 'KER-20261212-REC',
                  status: restartPhase
                    ? BOOKING_STATUSES.EXPIRED
                    : BOOKING_STATUSES.AWAITING_PAYMENT,
                  paymentStatus: restartPhase
                    ? PAYMENT_STATUSES.RECONCILIATION_REQUIRED
                    : PAYMENT_STATUSES.PENDING,
                  hold: {
                    id: '65f1a2b3c4d5e6f7a8b9c102',
                    status: HOLD_STATUSES.EXPIRED,
                    expiresAt: new Date(Date.now() - 1000).toISOString(),
                    releasedAt: null,
                  },
                  latestPayment: {
                    id: '65f1a2b3c4d5e6f7a8b9c201',
                    paymentReference: 'PAY-20261212-REC',
                    status: PAYMENT_TRANSACTION_STATUSES.CAPTURED,
                    providerOrderId: 'order_rec_27',
                    providerPaymentId: 'pay_rec_27',
                    reconciliationState: PAYMENT_RECONCILIATION_STATES.LATE_PAYMENT_HOLD_EXPIRED,
                    requiresManualReconciliation: true,
                    paidAt: new Date().toISOString(),
                  },
                },
              },
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ success: false }), { status: 404 });
      }) as typeof fetch,
    });

    const controller = new BookingFlowController(
      api,
      {
        isNativeAvailable: () => true,
        openCheckout: async () => {
          throw new RazorpayCheckoutError('Cancelled by user', 'CANCELLED', 0);
        },
      },
      storage
    );

    const cancelled = await controller.executeCheckoutAndVerify({
      bookingId: '65f1a2b3c4d5e6f7a8b9c101',
      holdId: '65f1a2b3c4d5e6f7a8b9c102',
      holdExpiresAt: futureIso,
    });
    assert.equal(cancelled.outcome, 'CANCELLED');

    restartPhase = true;
    const controllerAfterRestart = new BookingFlowController(
      api,
      {
        isNativeAvailable: () => true,
        openCheckout: async () => {
          throw new Error('Should not reopen checkout during recovery');
        },
      },
      storage
    );

    await controllerAfterRestart.saveRecoveryPointer({
      bookingId: '65f1a2b3c4d5e6f7a8b9c101',
      holdId: '65f1a2b3c4d5e6f7a8b9c102',
    });
    const recovered = await controllerAfterRestart.recoverBookingAndPaymentStatus(
      '65f1a2b3c4d5e6f7a8b9c101'
    );
    assert.equal(recovered.outcome, 'RECONCILIATION_REQUIRED');

    const bBadge = describeBookingStatusBadge(recovered.recoveredBooking!.status);
    assert.equal(bBadge.label, 'Expired');
    const pBadge = describePaymentStatusBadge({
      bookingPaymentStatus: recovered.recoveredBooking!.paymentStatus,
      reconciliationState: recovered.recoveredBooking!.latestPayment?.reconciliationState,
    });
    assert.equal(pBadge.label, 'Reconciliation Required');
  });

  it('blocks untrusted notification deep-link payloads and degrades gracefully when unread sync is offline', async () => {
    assert.equal(validateNotificationRoutingData(null), null);
    assert.equal(
      validateNotificationRoutingData({
        type: NOTIFICATION_TYPES.BOOKING_CONFIRMED,
        category: NOTIFICATION_CATEGORIES.BOOKING,
        relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
        relatedResourceId: 'https://evil.example.com/phish',
      }),
      null
    );
    assert.equal(
      validateNotificationRoutingData({
        type: 'UNKNOWN_MALICIOUS_EVENT',
        category: NOTIFICATION_CATEGORIES.BOOKING,
        relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
        relatedResourceId: '65f1a2b3c4d5e6f7a8b9c999',
      }),
      null
    );

    const validAction = validateNotificationRoutingData({
      type: NOTIFICATION_TYPES.PAYMENT_CAPTURED,
      category: NOTIFICATION_CATEGORIES.PAYMENT,
      relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
      relatedResourceId: '65f1a2b3c4d5e6f7a8b9c999',
      bookingId: '65f1a2b3c4d5e6f7a8b9c999',
    });
    assert.equal(validAction?.bookingId, '65f1a2b3c4d5e6f7a8b9c999');

    const storage = createMemorySecureStore();
    const apiOffline = new KeramApiClient({
      baseUrl: 'http://127.0.0.1:5000/api/v1',
      tokenProvider: {
        getAccessToken: () => 'mem_token',
        refreshAccessToken: async () => null,
      },
      fetchFn: (async () => {
        throw new TypeError('Offline');
      }) as typeof fetch,
    });
    const adapter: IMobileNotificationAdapter = {
      isSupported: () => false,
      getCurrentPlatform: () => 'ANDROID',
      configureForegroundHandler: () => {},
      getPermissionStatus: async () => 'undetermined',
      requestPermissions: async () => 'denied',
      getNativePushToken: async () => null,
      setBadgeCount: async () => {},
      addPushTokenListener: () => () => {},
      addNotificationReceivedListener: () => () => {},
      addNotificationResponseListener: () => () => {},
      getLastNotificationResponse: async () => null,
    };

    const coordinator = new MobileNotificationCoordinator(apiOffline, adapter, storage);
    const registered = await coordinator.registerCurrentDeviceToken('fcm_offline_token_1234567890');
    assert.equal(registered, null);
  });
});
