import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOKING_STATUSES,
  HOLD_STATUSES,
  PAYMENT_PROVIDERS,
  PAYMENT_RECONCILIATION_STATES,
  PAYMENT_STATUSES,
  PAYMENT_TRANSACTION_STATUSES,
  ROOM_CATEGORIES,
  ROOM_PRICING_UNITS,
} from '@keram/constants';
import { KeramApiClient, KeramApiError } from '@keram/api-client';
import {
  SECURE_STORAGE_KEYS,
  type ISecureStorageAdapter,
} from '../src/auth/secure-storage';
import { TokenManager } from '../src/auth/token-manager';
import {
  RazorpayCheckoutError,
  type IRazorpayCheckoutAdapter,
} from '../src/services/razorpay.adapter';
import { BookingFlowController } from '../src/state/booking-flow.controller';
import {
  deriveScreenUiState,
  describeBookingStatusBadge,
  describePaymentStatusBadge,
} from '../src/screens/screen-state.helpers';
import { toInclusiveAvailabilityRange } from '../src/utils/mobile-date.util';

function createMemorySecureStore(): ISecureStorageAdapter & { dump: () => Map<string, string> } {
  const store = new Map<string, string>();
  return {
    getItemAsync: async (key) => store.get(key) ?? null,
    setItemAsync: async (key, value) => {
      store.set(key, value);
    },
    deleteItemAsync: async (key) => {
      store.delete(key);
    },
    dump: () => new Map(store),
  };
}

describe('Day 25: Mobile Auth, Booking Holds, Razorpay Checkout & Recovery Suite', () => {
  describe('Authentication & Secure Storage', () => {
    it('persists refresh token only in SecureStore while keeping access token strictly in memory', async () => {
      const storage = createMemorySecureStore();
      const manager = new TokenManager({
        storage,
        requestRefresh: async (rt) => ({
          tokens: {
            accessToken: `acc_from_${rt}`,
            refreshToken: 'ref_rotated_2',
            expiresIn: 900,
          },
        }),
      });

      await manager.setSessionTokens({
        accessToken: 'acc_secret_mem_only',
        refreshToken: 'ref_initial_1',
        expiresIn: 900,
      });

      assert.equal(manager.getAccessToken(), 'acc_secret_mem_only');
      const storedValues = Array.from(storage.dump().values());
      assert.equal(storedValues.includes('ref_initial_1'), true);
      assert.equal(storedValues.includes('acc_secret_mem_only'), false);
    });

    it('coalesces concurrent 401 refreshes into a single-flight refresh request and updates rotated token', async () => {
      const storage = createMemorySecureStore();
      let refreshCalls = 0;
      let bookingsAttempt = 0;

      const manager = new TokenManager({
        storage,
        requestRefresh: async (rt) => {
          refreshCalls += 1;
          await new Promise((r) => setTimeout(r, 20));
          assert.equal(rt, 'ref_v1');
          return {
            tokens: {
              accessToken: 'acc_v2',
              refreshToken: 'ref_v2',
              expiresIn: 900,
            },
          };
        },
      });

      await manager.setSessionTokens({
        accessToken: 'acc_expired_v1',
        refreshToken: 'ref_v1',
        expiresIn: 900,
      });

      const mockFetch: typeof fetch = async (_url, init) => {
        const auth = (init?.headers as Record<string, string>)?.Authorization;
        bookingsAttempt += 1;
        if (auth === 'Bearer acc_expired_v1') {
          return new Response(JSON.stringify({ success: false, message: 'Expired', code: 'TOKEN_EXPIRED' }), {
            status: 401,
          });
        }
        assert.equal(auth, 'Bearer acc_v2');
        return new Response(
          JSON.stringify({
            success: true,
            data: { items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1, hasNextPage: false, hasPrevPage: false } },
            timestamp: new Date().toISOString(),
          }),
          { status: 200 }
        );
      };

      const client = new KeramApiClient({
        baseUrl: 'https://api.keram.test',
        fetchFn: mockFetch,
        tokenProvider: {
          getAccessToken: () => manager.getAccessToken(),
          refreshAccessToken: () => manager.refreshAccessToken(),
        },
      });

      const results = await Promise.all([
        client.bookings.listBookings(),
        client.bookings.listBookings(),
        client.bookings.listBookings(),
      ]);

      assert.equal(results.length, 3);
      assert.equal(refreshCalls, 1);
      assert.equal(bookingsAttempt, 6);
      assert.equal(await storage.getItemAsync(SECURE_STORAGE_KEYS.REFRESH_TOKEN), 'ref_v2');
      assert.equal(manager.getAccessToken(), 'acc_v2');
    });

    it('clears storage and triggers session expired on failed refresh & revokes cleanly on logout', async () => {
      const storage = createMemorySecureStore();
      let sessionClearedCalled = false;
      let logoutRevokedToken: string | null = null;

      const manager = new TokenManager({
        storage,
        requestRefresh: async () => {
          throw new Error('Refresh token revoked');
        },
        onSessionExpired: () => {
          sessionClearedCalled = true;
        },
      });

      await manager.setSessionTokens({
        accessToken: 'acc_1',
        refreshToken: 'ref_1',
        expiresIn: 900,
      });

      const refreshed = await manager.refreshAccessToken();
      assert.equal(refreshed, null);
      assert.equal(sessionClearedCalled, true);
      assert.equal(manager.getAccessToken(), null);
      assert.equal(await storage.getItemAsync(SECURE_STORAGE_KEYS.REFRESH_TOKEN), null);

      await manager.setSessionTokens({
        accessToken: 'acc_2',
        refreshToken: 'ref_2',
        expiresIn: 900,
      });
      await storage.setItemAsync(
        SECURE_STORAGE_KEYS.ACTIVE_CHECKOUT_RECOVERY,
        JSON.stringify({ bookingId: 'b1', holdId: 'h1' })
      );

      await manager.logout(async (rt) => {
        logoutRevokedToken = rt;
        throw new Error('Simulated offline logout');
      });

      assert.equal(logoutRevokedToken, 'ref_2');
      assert.equal(manager.getAccessToken(), null);
      assert.equal(storage.dump().size, 0);
    });
  });

  describe('Booking Availability & Inventory Hold Lifecycle', () => {
    it('maps check-in/check-out to inclusive availability range and detects shortages cleanly', async () => {
      const inclusive = toInclusiveAvailabilityRange('2026-12-20', '2026-12-22');
      assert.deepEqual(inclusive, { startDate: '2026-12-20', endDate: '2026-12-21' });

      let capturedUrl = '';
      const storage = createMemorySecureStore();
      const mockFetch: typeof fetch = async (url) => {
        capturedUrl = typeof url === 'string' ? url : url.toString();
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              propertyId: 'prop1',
              timezone: 'Asia/Kolkata',
              startDate: '2026-12-20',
              endDate: '2026-12-21',
              rooms: [
                {
                  roomTypeId: 'room1',
                  name: 'Deluxe Suite',
                  slug: 'deluxe-suite',
                  roomCategory: ROOM_CATEGORIES.SUITE,
                  maxAdults: 2,
                  maxChildren: 1,
                  maxOccupancy: 3,
                  basePricePaise: 500000,
                  currency: 'INR',
                  pricingUnit: ROOM_PRICING_UNITS.PER_NIGHT,
                  dates: [
                    { date: '2026-12-20', isAvailable: true, availableUnits: 3 },
                    { date: '2026-12-21', isAvailable: true, availableUnits: 2 },
                  ],
                },
              ],
            },
            timestamp: new Date().toISOString(),
          }),
          { status: 200 }
        );
      };

      const client = new KeramApiClient({ baseUrl: 'https://api.keram.test', fetchFn: mockFetch });
      const controller = new BookingFlowController(
        client,
        { isNativeAvailable: () => true, openCheckout: async () => ({ razorpay_order_id: '', razorpay_payment_id: '', razorpay_signature: '' }) },
        storage
      );

      const okRes = await controller.checkRoomAvailability({
        propertyId: 'prop1',
        roomTypeId: 'room1',
        checkInDate: '2026-12-20',
        checkOutDate: '2026-12-22',
        numberOfRooms: 2,
        adults: 2,
        children: 0,
      });
      assert.equal(capturedUrl.includes('startDate=2026-12-20&endDate=2026-12-21'), true);
      assert.equal(okRes.available, true);
      assert.equal(okRes.minAvailableUnits, 2);

      const insufficientRes = await controller.checkRoomAvailability({
        propertyId: 'prop1',
        roomTypeId: 'room1',
        checkInDate: '2026-12-20',
        checkOutDate: '2026-12-22',
        numberOfRooms: 3,
        adults: 2,
        children: 0,
      });
      assert.equal(insufficientRes.available, false);
    });

    it('preserves Idempotency-Key across retry on network error and resets on release', async () => {
      const storage = createMemorySecureStore();
      const capturedHeaders: string[] = [];
      let callCount = 0;

      const futureIso = new Date(Date.now() + 14 * 60 * 1000).toISOString();
      const mockFetch: typeof fetch = async (url, init) => {
        const u = typeof url === 'string' ? url : url.toString();
        if (u.endsWith('/holds') && init?.method === 'POST') {
          callCount += 1;
          capturedHeaders.push((init.headers as Record<string, string>)['Idempotency-Key']);
          if (callCount === 1) {
            throw new Error('Network dropped');
          }
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                hold: {
                  id: 'hold_1',
                  bookingId: 'book_1',
                  touristAccountId: 'tour_1',
                  propertyId: 'prop_1',
                  roomTypeId: 'room_1',
                  checkInDate: '2026-12-20',
                  checkOutDate: '2026-12-22',
                  numberOfRooms: 1,
                  status: HOLD_STATUSES.ACTIVE,
                  expiresAt: futureIso,
                  releasedAt: null,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
                booking: {
                  id: 'book_1',
                  bookingReference: 'KER-20261220-ABCD1234',
                  touristAccountId: 'tour_1',
                  propertyId: 'prop_1',
                  roomTypeId: 'room_1',
                  checkInDate: '2026-12-20',
                  checkOutDate: '2026-12-22',
                  numberOfRooms: 1,
                  adults: 2,
                  children: 0,
                  nights: 2,
                  status: BOOKING_STATUSES.AWAITING_PAYMENT,
                  paymentStatus: PAYMENT_STATUSES.UNPAID,
                  priceSnapshot: {
                    currency: 'INR',
                    basePricePaise: 500000,
                    pricingUnit: ROOM_PRICING_UNITS.PER_NIGHT,
                    numberOfRooms: 1,
                    nights: 2,
                    subtotalPaise: 1000000,
                    taxPaise: 0,
                    taxApplied: false,
                    grandTotalPaise: 1000000,
                    quotedAt: new Date().toISOString(),
                  },
                  guestDetails: {
                    primaryGuestName: 'Arjun',
                    contactEmail: 'arjun@example.com',
                    contactPhone: '+919847011111',
                  },
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              },
              timestamp: new Date().toISOString(),
            }),
            { status: 201 }
          );
        }
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              hold: { id: 'hold_1', status: HOLD_STATUSES.RELEASED, expiresAt: futureIso },
              booking: { id: 'book_1', status: BOOKING_STATUSES.RELEASED },
            },
            timestamp: new Date().toISOString(),
          }),
          { status: 200 }
        );
      };

      const client = new KeramApiClient({ baseUrl: 'https://api.keram.test', fetchFn: mockFetch });
      const controller = new BookingFlowController(
        client,
        { isNativeAvailable: () => true, openCheckout: async () => ({ razorpay_order_id: '', razorpay_payment_id: '', razorpay_signature: '' }) },
        storage
      );

      const holdInput = {
        propertyId: 'prop_1',
        roomTypeId: 'room_1',
        checkInDate: '2026-12-20',
        checkOutDate: '2026-12-22',
        numberOfRooms: 1,
        adults: 2,
        children: 0,
        guestDetails: {
          primaryGuestName: 'Arjun',
          contactEmail: 'arjun@example.com',
          contactPhone: '+919847011111',
        },
      };

      await assert.rejects(
        () => controller.createOrRetryHold(holdInput),
        (err: unknown) => err instanceof KeramApiError && err.code === 'NETWORK_ERROR'
      );

      const retry = await controller.createOrRetryHold(holdInput);
      assert.equal(retry.result.hold.id, 'hold_1');
      assert.equal(capturedHeaders[0], capturedHeaders[1]);
      assert.ok(await controller.getRecoveryPointer());

      await controller.releaseHold('hold_1');
      assert.equal(await controller.getRecoveryPointer(), null);
      const nextKey = controller.getHoldIdempotencyKeyForAttempt(holdInput);
      assert.notEqual(nextKey, capturedHeaders[0]);
    });
  });

  describe('Razorpay Checkout, Backend Verification & Recovery', () => {
    it('completes initiation -> Razorpay SDK -> backend verify -> confirmed booking', async () => {
      const storage = createMemorySecureStore();
      const futureIso = new Date(Date.now() + 10 * 60 * 1000).toISOString();
      let passedCheckoutKey = '';

      const mockFetch: typeof fetch = async (url, init) => {
        const u = typeof url === 'string' ? url : url.toString();
        if (u.includes('/holds/hold_1') && init?.method === 'GET') {
          return new Response(
            JSON.stringify({
              success: true,
              data: { hold: { id: 'hold_1', status: HOLD_STATUSES.ACTIVE, expiresAt: futureIso }, booking: { id: 'book_1' } },
              timestamp: new Date().toISOString(),
            }),
            { status: 200 }
          );
        }
        if (u.endsWith('/bookings/book_1/payments')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                payment: { id: 'pay_db_1', status: PAYMENT_TRANSACTION_STATUSES.PENDING },
                checkout: {
                  provider: PAYMENT_PROVIDERS.RAZORPAY,
                  keyId: 'rzp_test_pub_123',
                  orderId: 'order_rzp_123',
                  amountPaise: 900000,
                  currency: 'INR',
                  bookingReference: 'KER-20261220-TEST1234',
                },
                bookingStatus: BOOKING_STATUSES.AWAITING_PAYMENT,
                bookingPaymentStatus: PAYMENT_STATUSES.PENDING,
              },
              timestamp: new Date().toISOString(),
            }),
            { status: 201 }
          );
        }
        if (u.endsWith('/payments/verify')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                payment: { id: 'pay_db_1', status: PAYMENT_TRANSACTION_STATUSES.CAPTURED },
                bookingStatus: BOOKING_STATUSES.CONFIRMED,
                bookingPaymentStatus: PAYMENT_STATUSES.PAID,
                holdStatus: HOLD_STATUSES.CONSUMED,
                confirmed: true,
                requiresManualReconciliation: false,
              },
              timestamp: new Date().toISOString(),
            }),
            { status: 200 }
          );
        }
        return new Response('Not found', { status: 404 });
      };

      const razorpayMock: IRazorpayCheckoutAdapter = {
        isNativeAvailable: () => true,
        openCheckout: async (checkout) => {
          passedCheckoutKey = checkout.keyId;
          return {
            razorpay_order_id: checkout.orderId,
            razorpay_payment_id: 'pay_rzp_123',
            razorpay_signature: 'a'.repeat(64),
          };
        },
      };

      const client = new KeramApiClient({ baseUrl: 'https://api.keram.test', fetchFn: mockFetch });
      const controller = new BookingFlowController(client, razorpayMock, storage);

      const res = await controller.executeCheckoutAndVerify({
        bookingId: 'book_1',
        holdId: 'hold_1',
        holdExpiresAt: futureIso,
      });

      assert.equal(passedCheckoutKey, 'rzp_test_pub_123');
      assert.equal(res.outcome, 'CONFIRMED');
      assert.equal(res.verification?.bookingStatus, BOOKING_STATUSES.CONFIRMED);
      assert.equal(await controller.getRecoveryPointer(), null);
    });

    it('stops expired hold cleanly and handles user checkout cancellation safely', async () => {
      const storage = createMemorySecureStore();
      const pastIso = new Date(Date.now() - 60_000).toISOString();
      const futureIso = new Date(Date.now() + 600_000).toISOString();

      let currentHoldStatus: string = HOLD_STATUSES.EXPIRED;
      let currentExpires = pastIso;

      const mockFetch: typeof fetch = async (url) => {
        const u = typeof url === 'string' ? url : url.toString();
        if (u.includes('/holds/hold_1')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: { hold: { id: 'hold_1', status: currentHoldStatus, expiresAt: currentExpires }, booking: { id: 'book_1' } },
              timestamp: new Date().toISOString(),
            }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              payment: { id: 'pay_1', status: PAYMENT_TRANSACTION_STATUSES.PENDING },
              checkout: {
                provider: PAYMENT_PROVIDERS.RAZORPAY,
                keyId: 'rzp_test_1',
                orderId: 'order_1',
                amountPaise: 500000,
                currency: 'INR',
                bookingReference: 'KER-1',
              },
              bookingStatus: BOOKING_STATUSES.AWAITING_PAYMENT,
              bookingPaymentStatus: PAYMENT_STATUSES.PENDING,
            },
            timestamp: new Date().toISOString(),
          }),
          { status: 201 }
        );
      };

      const razorpayCancel: IRazorpayCheckoutAdapter = {
        isNativeAvailable: () => true,
        openCheckout: async () => {
          throw new RazorpayCheckoutError('Cancelled by user', 'CANCELLED', 0);
        },
      };

      const client = new KeramApiClient({ baseUrl: 'https://api.keram.test', fetchFn: mockFetch });
      const controller = new BookingFlowController(client, razorpayCancel, storage);

      const expiredResult = await controller.executeCheckoutAndVerify({
        bookingId: 'book_1',
        holdId: 'hold_1',
        holdExpiresAt: pastIso,
      });
      assert.equal(expiredResult.outcome, 'HOLD_EXPIRED');

      currentHoldStatus = HOLD_STATUSES.ACTIVE;
      currentExpires = futureIso;
      const cancelledResult = await controller.executeCheckoutAndVerify({
        bookingId: 'book_1',
        holdId: 'hold_1',
        holdExpiresAt: futureIso,
      });
      assert.equal(cancelledResult.outcome, 'CANCELLED');
    });

    it('recovers without creating duplicate payment orders when app restarts or verify hits network drop, and handles late reconciliation', async () => {
      const storage = createMemorySecureStore();
      let initiateCalled = false;
      let scenario: 'CAPTURED_CONFIRMED' | 'CAPTURED_NOT_YET_CONFIRMED' | 'LATE_RECONCILIATION' =
        'CAPTURED_CONFIRMED';

      const mockFetch: typeof fetch = async (url) => {
        const u = typeof url === 'string' ? url : url.toString();
        if (u.endsWith('/payments') && !u.includes('/verify')) {
          initiateCalled = true;
        }
        if (u.endsWith('/bookings/book_rec_1')) {
          const isConf = scenario === 'CAPTURED_CONFIRMED';
          const isLate = scenario === 'LATE_RECONCILIATION';
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                booking: {
                  id: 'book_rec_1',
                  bookingReference: 'KER-REC-1',
                  status: isConf
                    ? BOOKING_STATUSES.CONFIRMED
                    : isLate
                      ? BOOKING_STATUSES.EXPIRED
                      : BOOKING_STATUSES.AWAITING_PAYMENT,
                  paymentStatus: isConf
                    ? PAYMENT_STATUSES.PAID
                    : isLate
                      ? PAYMENT_STATUSES.RECONCILIATION_REQUIRED
                      : PAYMENT_STATUSES.PENDING,
                  hold: { id: 'h1', status: isConf ? HOLD_STATUSES.CONSUMED : HOLD_STATUSES.ACTIVE, expiresAt: new Date().toISOString(), releasedAt: null },
                  latestPayment: {
                    id: 'pay_rec_1',
                    paymentReference: 'PAY-1',
                    status: PAYMENT_TRANSACTION_STATUSES.CAPTURED,
                    providerOrderId: 'order_1',
                    providerPaymentId: 'pay_1',
                    reconciliationState: isLate
                      ? PAYMENT_RECONCILIATION_STATES.LATE_PAYMENT_HOLD_EXPIRED
                      : PAYMENT_RECONCILIATION_STATES.NONE,
                    requiresManualReconciliation: isLate,
                    paidAt: new Date().toISOString(),
                  },
                },
              },
              timestamp: new Date().toISOString(),
            }),
            { status: 200 }
          );
        }
        if (u.endsWith('/payments/pay_rec_1')) {
          const isLate = scenario === 'LATE_RECONCILIATION';
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                payment: {
                  id: 'pay_rec_1',
                  status: PAYMENT_TRANSACTION_STATUSES.CAPTURED,
                  reconciliationState: isLate
                    ? PAYMENT_RECONCILIATION_STATES.LATE_PAYMENT_HOLD_EXPIRED
                    : PAYMENT_RECONCILIATION_STATES.NONE,
                  requiresManualReconciliation: isLate,
                },
              },
              timestamp: new Date().toISOString(),
            }),
            { status: 200 }
          );
        }
        return new Response('Not Found', { status: 404 });
      };

      const client = new KeramApiClient({ baseUrl: 'https://api.keram.test', fetchFn: mockFetch });
      const controller = new BookingFlowController(
        client,
        { isNativeAvailable: () => true, openCheckout: async () => ({ razorpay_order_id: '', razorpay_payment_id: '', razorpay_signature: '' }) },
        storage
      );

      await controller.saveRecoveryPointer({ bookingId: 'book_rec_1', holdId: 'h1' });
      const resConfirmed = await controller.recoverBookingAndPaymentStatus('book_rec_1');
      assert.equal(resConfirmed.outcome, 'CONFIRMED');
      assert.equal(initiateCalled, false);
      assert.equal(await controller.getRecoveryPointer(), null);

      scenario = 'CAPTURED_NOT_YET_CONFIRMED';
      const resAwaiting = await controller.recoverBookingAndPaymentStatus('book_rec_1');
      assert.equal(resAwaiting.outcome, 'AWAITING_CONFIRMATION');

      scenario = 'LATE_RECONCILIATION';
      const resLate = await controller.recoverBookingAndPaymentStatus('book_rec_1');
      assert.equal(resLate.outcome, 'RECONCILIATION_REQUIRED');
    });
  });

  describe('UI Screen State & Badge Presenters', () => {
    it('renders explicit loading, empty, error, pending payment, confirmed, and reconciliation states', () => {
      assert.equal(
        deriveScreenUiState({ loading: true, error: null, itemCount: 0, loadingMessage: 'Loading...' }).kind,
        'loading'
      );
      assert.equal(
        deriveScreenUiState({ loading: false, error: 'Timeout', itemCount: 0 }).kind,
        'error'
      );
      assert.equal(
        deriveScreenUiState({ loading: false, error: null, itemCount: 0 }).kind,
        'empty'
      );

      assert.equal(describeBookingStatusBadge(BOOKING_STATUSES.CONFIRMED).label, 'Confirmed');
      assert.equal(
        describeBookingStatusBadge(BOOKING_STATUSES.AWAITING_PAYMENT).label,
        'Awaiting Payment'
      );
      assert.equal(
        describePaymentStatusBadge({ bookingPaymentStatus: PAYMENT_STATUSES.PENDING }).label,
        'Payment Pending'
      );
      assert.equal(
        describePaymentStatusBadge({
          bookingPaymentStatus: PAYMENT_STATUSES.RECONCILIATION_REQUIRED,
          reconciliationState: PAYMENT_RECONCILIATION_STATES.LATE_PAYMENT_HOLD_EXPIRED,
        }).label,
        'Reconciliation Required'
      );
    });
  });
});
