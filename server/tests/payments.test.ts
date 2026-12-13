/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { Types, type ClientSession } from 'mongoose';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  BOOKING_STATUSES,
  HOLD_STATUSES,
  PAYMENT_PROVIDERS,
  PAYMENT_RECONCILIATION_STATES,
  PAYMENT_STATUSES,
  PAYMENT_TRANSACTION_STATUSES,
  RAZORPAY_WEBHOOK_EVENTS,
  ROOM_PRICING_UNITS,
  WEBHOOK_EVENT_STATUSES,
} from '@keram/constants';
import { createApp } from '../src/app.js';
import { AuditLogRepository } from '../src/modules/audit/audit-log.repository.js';
import { AuditLogService } from '../src/modules/audit/audit-log.service.js';
import type { CreateAuditLogDTO, IAuditLogDocument } from '../src/modules/audit/audit-log.types.js';
import { PaymentRepository } from '../src/modules/payments/payment.repository.js';
import { PaymentService } from '../src/modules/payments/payment.service.js';
import { paymentController } from '../src/modules/payments/payment.controller.js';
import { RazorpayPaymentProvider } from '../src/modules/payments/providers/razorpay.provider.js';
import { PaymentProviderFactory } from '../src/modules/payments/providers/payment-provider.factory.js';
import {
  InitiatePaymentSchema,
  PaymentBookingIdParamSchema,
  PaymentIdParamSchema,
  VerifyRazorpayPaymentSchema,
} from '../src/modules/payments/payment.validation.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../src/shared/errors/index.js';
import type {
  IPaymentDocument,
  IPaymentIdempotencyDocument,
  IPaymentWebhookEventDocument,
} from '../src/modules/payments/payment.types.js';
import type { IBookingDocument, IInventoryHoldDocument } from '../src/modules/bookings/booking.types.js';

function cloneObj<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return new Date(value.getTime()) as unknown as T;
  if (value instanceof Types.ObjectId) return new Types.ObjectId(value.toString()) as unknown as T;
  if (Array.isArray(value)) return value.map((item) => cloneObj(item)) as unknown as T;
  const copy: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    copy[k] = cloneObj(v);
  }
  return copy as T;
}

const TEST_KEY_ID = 'rzp_test_unit_key_123';
const TEST_KEY_SECRET = 'rzp_test_unit_secret_456';
const TEST_WEBHOOK_SECRET = 'rzp_test_webhook_secret_789';

function signCheckout(orderId: string, paymentId: string, secret = TEST_KEY_SECRET): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`, 'utf8')
    .digest('hex');
}

function signWebhook(rawBody: Buffer | string, secret = TEST_WEBHOOK_SECRET): string {
  return crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');
}

describe('Day 24: Payment Integration, Payment Lifecycle & Webhook Security Unit Suite', () => {
  let accounts: Map<string, any>;
  let bookingsStore: Map<string, IBookingDocument>;
  let holdsStore: Map<string, IInventoryHoldDocument>;
  let paymentsStore: Map<string, IPaymentDocument>;
  let webhookEventsStore: Map<string, IPaymentWebhookEventDocument>;
  let idempotencyStore: Map<string, IPaymentIdempotencyDocument>;
  let auditLogs: any[];

  let orderCounter: number;
  let mockOrderResponseBehavior: 'SUCCESS' | 'FAIL_502' | 'MISMATCH_AMOUNT';
  let mockFetchPaymentBehavior: {
    status: 'created' | 'authorized' | 'captured' | 'refunded' | 'failed';
    amountPaise?: number;
    currency?: string;
    orderIdOverride?: string;
    errorCode?: string;
  };

  const tourist1Id = new Types.ObjectId().toString();
  const tourist2Id = new Types.ObjectId().toString();
  const suspendedTouristId = new Types.ObjectId().toString();
  const businessAccountId = new Types.ObjectId().toString();
  const businessProfileId = new Types.ObjectId();
  const propertyId = new Types.ObjectId();
  const roomTypeId = new Types.ObjectId();

  let bookingId: string;
  let holdId: string;

  let paymentRepo: PaymentRepository;
  let paymentService: PaymentService;

  beforeEach(() => {
    accounts = new Map();
    bookingsStore = new Map();
    holdsStore = new Map();
    paymentsStore = new Map();
    webhookEventsStore = new Map();
    idempotencyStore = new Map();
    auditLogs = [];
    orderCounter = 0;
    mockOrderResponseBehavior = 'SUCCESS';
    mockFetchPaymentBehavior = { status: 'captured' };

    accounts.set(tourist1Id, {
      _id: new Types.ObjectId(tourist1Id),
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    accounts.set(tourist2Id, {
      _id: new Types.ObjectId(tourist2Id),
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    accounts.set(suspendedTouristId, {
      _id: new Types.ObjectId(suspendedTouristId),
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.SUSPENDED,
    });
    accounts.set(businessAccountId, {
      _id: new Types.ObjectId(businessAccountId),
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });

    const bObjId = new Types.ObjectId();
    const hObjId = new Types.ObjectId();
    bookingId = bObjId.toString();
    holdId = hObjId.toString();

    const now = new Date();
    const holdExpiresAt = new Date(now.getTime() + 15 * 60 * 1000);

    holdsStore.set(holdId, {
      _id: hObjId,
      bookingId: bObjId,
      touristAccountId: new Types.ObjectId(tourist1Id),
      propertyId,
      roomTypeId,
      businessProfileId,
      checkInDate: new Date('2027-01-10T00:00:00.000Z'),
      checkOutDate: new Date('2027-01-12T00:00:00.000Z'),
      stayDates: [new Date('2027-01-10T00:00:00.000Z'), new Date('2027-01-11T00:00:00.000Z')],
      numberOfRooms: 1,
      status: HOLD_STATUSES.ACTIVE,
      expiresAt: holdExpiresAt,
      releasedAt: null,
      createdAt: now,
      updatedAt: now,
    } as IInventoryHoldDocument);

    bookingsStore.set(bookingId, {
      _id: bObjId,
      bookingReference: 'KER-20261211-AAAABBBB',
      touristAccountId: new Types.ObjectId(tourist1Id),
      propertyId,
      roomTypeId,
      businessProfileId,
      checkInDate: new Date('2027-01-10T00:00:00.000Z'),
      checkOutDate: new Date('2027-01-12T00:00:00.000Z'),
      numberOfRooms: 1,
      adults: 2,
      children: 0,
      nights: 2,
      status: BOOKING_STATUSES.AWAITING_PAYMENT,
      paymentStatus: PAYMENT_STATUSES.UNPAID,
      holdId: hObjId,
      priceSnapshot: {
        currency: 'INR',
        basePricePaise: 450000,
        pricingUnit: ROOM_PRICING_UNITS.PER_NIGHT,
        numberOfRooms: 1,
        nights: 2,
        subtotalPaise: 900000,
        taxPaise: 0,
        taxApplied: false,
        grandTotalPaise: 900000,
        quotedAt: now,
      },
      guestDetails: {
        primaryGuestName: 'Arjun Menon',
        contactEmail: 'arjun@example.com',
        contactPhone: '+919847011111',
        specialRequests: null,
      },
      createdAt: now,
      updatedAt: now,
    } as IBookingDocument);

    const fakeAuditRepo = {
      createLog: async (dto: CreateAuditLogDTO): Promise<IAuditLogDocument> => {
        const entry = { _id: new Types.ObjectId(), ...dto, createdAt: new Date() };
        auditLogs.push(entry);
        return entry as unknown as IAuditLogDocument;
      },
    } as unknown as AuditLogRepository;
    const fakeAuditService = new AuditLogService(fakeAuditRepo);

    paymentRepo = new PaymentRepository();

    paymentRepo.runTransaction = async <T>(op: (session: ClientSession) => Promise<T>) => {
      // Atomic snapshot-clone rollback semantics for unit tests
      const snapBookings = cloneObj(Array.from(bookingsStore.entries()));
      const snapHolds = cloneObj(Array.from(holdsStore.entries()));
      const snapPayments = cloneObj(Array.from(paymentsStore.entries()));
      const snapAuditCount = auditLogs.length;

      try {
        return await op({ inTransaction: () => true } as unknown as ClientSession);
      } catch (err) {
        bookingsStore = new Map(snapBookings);
        holdsStore = new Map(snapHolds);
        paymentsStore = new Map(snapPayments);
        auditLogs.length = snapAuditCount;
        throw err;
      }
    };

    paymentRepo.findAccountById = async (id) => cloneObj(accounts.get(id.toString()) ?? null);

    paymentRepo.findBookingById = async (id) => cloneObj(bookingsStore.get(id.toString()) ?? null);

    paymentRepo.findBookingByIdAndTourist = async (bId, tId) => {
      const b = bookingsStore.get(bId.toString());
      if (!b || b.touristAccountId.toString() !== tId.toString()) return null;
      return cloneObj(b);
    };

    paymentRepo.findHoldById = async (hId) => cloneObj(holdsStore.get(hId.toString()) ?? null);

    paymentRepo.findPaymentById = async (pId) => cloneObj(paymentsStore.get(pId.toString()) ?? null);

    paymentRepo.findPaymentByIdAndTourist = async (pId, tId) => {
      const p = paymentsStore.get(pId.toString());
      if (!p || p.touristAccountId.toString() !== tId.toString()) return null;
      return cloneObj(p);
    };

    paymentRepo.findLatestPaymentByBookingAndTourist = async (bId, tId) => {
      const matches = Array.from(paymentsStore.values())
        .filter(
          (p) =>
            p.bookingId.toString() === bId.toString() &&
            p.touristAccountId.toString() === tId.toString()
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return matches[0] ? cloneObj(matches[0]) : null;
    };

    paymentRepo.findPendingPaymentByBooking = async (bId) => {
      const match = Array.from(paymentsStore.values()).find(
        (p) =>
          p.bookingId.toString() === bId.toString() &&
          p.status === PAYMENT_TRANSACTION_STATUSES.PENDING &&
          p.providerOrderId !== null
      );
      return match ? cloneObj(match) : null;
    };

    paymentRepo.findCapturedPaymentByBooking = async (bId) => {
      const match = Array.from(paymentsStore.values()).find(
        (p) =>
          p.bookingId.toString() === bId.toString() &&
          (p.status === PAYMENT_TRANSACTION_STATUSES.CAPTURED ||
            p.status === PAYMENT_TRANSACTION_STATUSES.REFUND_PENDING ||
            p.status === PAYMENT_TRANSACTION_STATUSES.REFUNDED)
      );
      return match ? cloneObj(match) : null;
    };

    paymentRepo.findPaymentByProviderOrderIdAndTourist = async (provider, orderId, tId) => {
      const match = Array.from(paymentsStore.values()).find(
        (p) =>
          p.provider === provider &&
          p.providerOrderId === orderId &&
          p.touristAccountId.toString() === tId.toString()
      );
      return match ? cloneObj(match) : null;
    };

    paymentRepo.findPaymentByProviderIds = async (provider, orderId, providerPaymentId) => {
      if (providerPaymentId) {
        const byPay = Array.from(paymentsStore.values()).find(
          (p) => p.provider === provider && p.providerPaymentId === providerPaymentId
        );
        if (byPay) return cloneObj(byPay);
      }
      if (orderId) {
        const byOrd = Array.from(paymentsStore.values()).find(
          (p) => p.provider === provider && p.providerOrderId === orderId
        );
        if (byOrd) return cloneObj(byOrd);
      }
      return null;
    };

    paymentRepo.createPayment = async (input) => {
      const t = new Date();
      const doc: IPaymentDocument = {
        _id: new Types.ObjectId(),
        paymentReference: input.paymentReference,
        bookingId: input.bookingId,
        holdId: input.holdId,
        touristAccountId: input.touristAccountId,
        businessProfileId: input.businessProfileId,
        provider: input.provider,
        providerOrderId: null,
        providerPaymentId: null,
        amountPaise: input.amountPaise,
        currency: 'INR',
        status: PAYMENT_TRANSACTION_STATUSES.CREATED,
        reconciliationState: PAYMENT_RECONCILIATION_STATES.NONE,
        requiresManualReconciliation: false,
        failureCode: null,
        failureDescription: null,
        paidAt: null,
        createdAt: t,
        updatedAt: t,
      };
      paymentsStore.set(doc._id.toString(), doc);
      return cloneObj(doc);
    };

    paymentRepo.markPaymentOrderCreated = async (paymentId, providerOrderId) => {
      const p = paymentsStore.get(paymentId.toString());
      if (!p || p.status !== PAYMENT_TRANSACTION_STATUSES.CREATED) return null;
      p.status = PAYMENT_TRANSACTION_STATUSES.PENDING;
      p.providerOrderId = providerOrderId;
      p.updatedAt = new Date();
      return cloneObj(p);
    };

    paymentRepo.markPaymentOrderCreationFailed = async (paymentId, code, desc) => {
      const p = paymentsStore.get(paymentId.toString());
      if (!p || p.status !== PAYMENT_TRANSACTION_STATUSES.CREATED) return null;
      p.status = PAYMENT_TRANSACTION_STATUSES.FAILED;
      p.failureCode = code;
      p.failureDescription = desc;
      p.updatedAt = new Date();
      return cloneObj(p);
    };

    paymentRepo.transitionPaymentToAuthorized = async (paymentId, providerPaymentId) => {
      const p = paymentsStore.get(paymentId.toString());
      if (
        !p ||
        !(
          [
            PAYMENT_TRANSACTION_STATUSES.CREATED,
            PAYMENT_TRANSACTION_STATUSES.PENDING,
            PAYMENT_TRANSACTION_STATUSES.FAILED,
          ] as string[]
        ).includes(p.status)
      ) {
        return null;
      }
      p.status = PAYMENT_TRANSACTION_STATUSES.AUTHORIZED;
      p.providerPaymentId = providerPaymentId;
      p.failureCode = null;
      p.failureDescription = null;
      p.updatedAt = new Date();
      return cloneObj(p);
    };

    paymentRepo.transitionPaymentToFailed = async (paymentId, providerPaymentId, code, desc) => {
      const p = paymentsStore.get(paymentId.toString());
      if (
        !p ||
        !(
          [
            PAYMENT_TRANSACTION_STATUSES.CREATED,
            PAYMENT_TRANSACTION_STATUSES.PENDING,
            PAYMENT_TRANSACTION_STATUSES.AUTHORIZED,
          ] as string[]
        ).includes(p.status)
      ) {
        return null;
      }
      p.status = PAYMENT_TRANSACTION_STATUSES.FAILED;
      if (providerPaymentId) p.providerPaymentId = providerPaymentId;
      p.failureCode = code;
      p.failureDescription = desc;
      p.updatedAt = new Date();
      return cloneObj(p);
    };

    paymentRepo.transitionPaymentToCaptured = async (paymentId, params) => {
      const p = paymentsStore.get(paymentId.toString());
      if (
        !p ||
        !(
          [
            PAYMENT_TRANSACTION_STATUSES.CREATED,
            PAYMENT_TRANSACTION_STATUSES.PENDING,
            PAYMENT_TRANSACTION_STATUSES.AUTHORIZED,
            PAYMENT_TRANSACTION_STATUSES.FAILED,
          ] as string[]
        ).includes(p.status)
      ) {
        return null;
      }
      p.status = PAYMENT_TRANSACTION_STATUSES.CAPTURED;
      p.providerPaymentId = params.providerPaymentId;
      p.paidAt = params.paidAt;
      p.reconciliationState = params.reconciliationState;
      p.requiresManualReconciliation = params.requiresManualReconciliation;
      p.failureCode = null;
      p.failureDescription = null;
      p.updatedAt = new Date();
      return cloneObj(p);
    };

    paymentRepo.transitionBookingToPaymentPending = async (bId) => {
      const b = bookingsStore.get(bId.toString());
      if (
        !b ||
        b.status !== BOOKING_STATUSES.AWAITING_PAYMENT ||
        (b.paymentStatus !== PAYMENT_STATUSES.UNPAID &&
          b.paymentStatus !== PAYMENT_STATUSES.FAILED)
      ) {
        return null;
      }
      b.paymentStatus = PAYMENT_STATUSES.PENDING;
      b.updatedAt = new Date();
      return cloneObj(b);
    };

    paymentRepo.transitionBookingToPaymentFailed = async (bId) => {
      const b = bookingsStore.get(bId.toString());
      if (
        !b ||
        b.status !== BOOKING_STATUSES.AWAITING_PAYMENT ||
        (b.paymentStatus !== PAYMENT_STATUSES.UNPAID &&
          b.paymentStatus !== PAYMENT_STATUSES.PENDING)
      ) {
        return null;
      }
      b.paymentStatus = PAYMENT_STATUSES.FAILED;
      b.updatedAt = new Date();
      return cloneObj(b);
    };

    paymentRepo.transitionBookingToConfirmed = async (bId) => {
      const b = bookingsStore.get(bId.toString());
      if (!b || b.status !== BOOKING_STATUSES.AWAITING_PAYMENT) return null;
      b.status = BOOKING_STATUSES.CONFIRMED;
      b.paymentStatus = PAYMENT_STATUSES.PAID;
      b.updatedAt = new Date();
      return cloneObj(b);
    };

    paymentRepo.transitionBookingToReconciliationRequired = async (bId) => {
      const b = bookingsStore.get(bId.toString());
      if (!b || b.status === BOOKING_STATUSES.CONFIRMED) return null;
      if (b.status === BOOKING_STATUSES.AWAITING_PAYMENT) {
        b.status = BOOKING_STATUSES.EXPIRED;
      }
      b.paymentStatus = PAYMENT_STATUSES.RECONCILIATION_REQUIRED;
      b.updatedAt = new Date();
      return cloneObj(b);
    };

    paymentRepo.transitionHoldToConsumedIfActiveUnexpired = async (hId, at) => {
      const h = holdsStore.get(hId.toString());
      if (!h || h.status !== HOLD_STATUSES.ACTIVE || h.expiresAt <= at) return null;
      h.status = HOLD_STATUSES.CONSUMED;
      h.updatedAt = new Date();
      return cloneObj(h);
    };

    paymentRepo.claimWebhookEvent = async (input) => {
      const mapKey = `${input.provider}:${input.providerEventId}`;
      const existing = webhookEventsStore.get(mapKey);
      if (!existing) {
        const nowTs = new Date();
        const created: IPaymentWebhookEventDocument = {
          _id: new Types.ObjectId(),
          provider: input.provider,
          providerEventId: input.providerEventId,
          eventType: input.eventType,
          paymentId: null,
          providerOrderId: input.providerOrderId,
          providerPaymentId: input.providerPaymentId,
          payloadHash: input.payloadHash,
          processingStatus: WEBHOOK_EVENT_STATUSES.PROCESSING,
          reasonCode: null,
          receivedAt: nowTs,
          processedAt: null,
          failureCode: null,
          createdAt: nowTs,
          updatedAt: nowTs,
        };
        webhookEventsStore.set(mapKey, created);
        return { claimed: true, event: cloneObj(created) };
      }
      if (existing.processingStatus === WEBHOOK_EVENT_STATUSES.FAILED) {
        existing.processingStatus = WEBHOOK_EVENT_STATUSES.PROCESSING;
        existing.failureCode = null;
        existing.reasonCode = null;
        existing.payloadHash = input.payloadHash;
        return { claimed: true, event: cloneObj(existing) };
      }
      return { claimed: false, event: cloneObj(existing) };
    };

    paymentRepo.markWebhookEventResult = async (eventId, input) => {
      for (const ev of webhookEventsStore.values()) {
        if (ev._id.toString() === eventId.toString()) {
          ev.processingStatus = input.processingStatus;
          ev.paymentId = input.paymentId ?? null;
          if (input.providerOrderId !== undefined) ev.providerOrderId = input.providerOrderId;
          if (input.providerPaymentId !== undefined) ev.providerPaymentId = input.providerPaymentId;
          ev.reasonCode = input.reasonCode ?? null;
          ev.failureCode = input.failureCode ?? null;
          ev.processedAt =
            input.processingStatus === WEBHOOK_EVENT_STATUSES.PROCESSED ||
            input.processingStatus === WEBHOOK_EVENT_STATUSES.IGNORED
              ? new Date()
              : null;
          return;
        }
      }
    };

    paymentRepo.claimOrFindIdempotencyKey = async (input) => {
      const key = `${input.touristAccountId}:${input.bookingId}:${input.idempotencyKey}`;
      const existing = idempotencyStore.get(key);
      if (existing) {
        return { isExisting: true, record: cloneObj(existing) };
      }
      const created: IPaymentIdempotencyDocument = {
        _id: new Types.ObjectId(),
        touristAccountId: new Types.ObjectId(input.touristAccountId),
        bookingId: new Types.ObjectId(input.bookingId),
        idempotencyKey: input.idempotencyKey,
        requestHash: input.requestHash,
        paymentId: null,
        providerOrderId: null,
        responseStatusCode: null,
        responsePayload: null,
        expiresAt: input.expiresAt,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      idempotencyStore.set(key, created);
      return { isExisting: false, record: cloneObj(created) };
    };

    paymentRepo.completeIdempotencyRecord = async (recId, input) => {
      for (const rec of idempotencyStore.values()) {
        if (rec._id.toString() === recId.toString()) {
          rec.paymentId = input.paymentId;
          rec.providerOrderId = input.providerOrderId;
          rec.responseStatusCode = input.responseStatusCode;
          rec.responsePayload = input.responsePayload;
          return;
        }
      }
    };

    paymentRepo.deleteIdempotencyRecord = async (recId) => {
      for (const [k, v] of idempotencyStore.entries()) {
        if (v._id.toString() === recId.toString()) {
          idempotencyStore.delete(k);
          return;
        }
      }
    };

    const mockFetch: typeof fetch = async (url, init) => {
      const urlStr = typeof url === 'string' ? url : url.toString();
      if (urlStr.endsWith('/orders') && init?.method === 'POST') {
        if (mockOrderResponseBehavior === 'FAIL_502') {
          return new Response(JSON.stringify({ error: { description: 'Gateway error' } }), {
            status: 502,
          });
        }
        const parsed = JSON.parse(init.body as string);
        orderCounter += 1;
        return new Response(
          JSON.stringify({
            id: `order_test_${String(orderCounter).padStart(4, '0')}`,
            amount: mockOrderResponseBehavior === 'MISMATCH_AMOUNT' ? 100 : parsed.amount,
            currency: parsed.currency,
            status: 'created',
            receipt: parsed.receipt,
          }),
          { status: 200 }
        );
      }

      if (urlStr.includes('/payments/')) {
        const payId = decodeURIComponent(urlStr.split('/payments/')[1]);
        const targetPayment = Array.from(paymentsStore.values())[paymentsStore.size - 1];
        return new Response(
          JSON.stringify({
            id: payId,
            order_id:
              mockFetchPaymentBehavior.orderIdOverride ??
              targetPayment?.providerOrderId ??
              'order_unknown',
            amount:
              mockFetchPaymentBehavior.amountPaise ??
              targetPayment?.amountPaise ??
              900000,
            currency: mockFetchPaymentBehavior.currency ?? 'INR',
            status: mockFetchPaymentBehavior.status,
            captured: mockFetchPaymentBehavior.status === 'captured',
            error_code: mockFetchPaymentBehavior.errorCode ?? null,
            error_description: mockFetchPaymentBehavior.errorCode
              ? 'Mock provider decline'
              : null,
          }),
          { status: 200 }
        );
      }

      return new Response('Not Found', { status: 404 });
    };

    const razorpayProvider = new RazorpayPaymentProvider({
      keyId: TEST_KEY_ID,
      keySecret: TEST_KEY_SECRET,
      webhookSecret: TEST_WEBHOOK_SECRET,
      baseUrl: 'https://api.razorpay.com/v1',
      fetchFn: mockFetch,
    });
    const providerFactory = new PaymentProviderFactory({
      [PAYMENT_PROVIDERS.RAZORPAY]: razorpayProvider,
    });

    paymentService = new PaymentService(paymentRepo, providerFactory, fakeAuditService);
  });

  describe('Zod Validation Security', () => {
    it('rejects client-supplied amountPaise, currency, status, touristAccountId on payment initiation', () => {
      const spoofed = InitiatePaymentSchema.safeParse({
        amountPaise: 1,
        currency: 'USD',
        status: 'CAPTURED',
      });
      assert.equal(spoofed.success, false);
    });

    it('rejects invalid ObjectIds in route params and non-hex checkout signatures', () => {
      assert.equal(PaymentBookingIdParamSchema.safeParse({ bookingId: 'not-an-id' }).success, false);
      assert.equal(PaymentIdParamSchema.safeParse({ paymentId: 'bad' }).success, false);
      assert.equal(
        VerifyRazorpayPaymentSchema.safeParse({
          razorpay_order_id: 'order_ABC1234',
          razorpay_payment_id: 'pay_XYZ1234',
          razorpay_signature: 'not-a-sha256-hex',
        }).success,
        false
      );
    });
  });

  describe('Payment Initiation', () => {
    it('initiates payment from immutable server quote and exposes only public checkout keyId', async () => {
      const { response, isReplay } = await paymentService.initiatePayment(
        tourist1Id,
        bookingId,
        'pay-init-key-0001',
        { notes: { channel: 'web' } }
      );

      assert.equal(isReplay, false);
      assert.equal(response.payment.status, PAYMENT_TRANSACTION_STATUSES.PENDING);
      assert.equal(response.payment.amountPaise, 900000);
      assert.equal(response.payment.currency, 'INR');
      assert.equal(response.checkout.keyId, TEST_KEY_ID);
      assert.equal(response.checkout.orderId, 'order_test_0001');
      assert.equal(response.bookingPaymentStatus, PAYMENT_STATUSES.PENDING);
      assert.equal(JSON.stringify(response).includes(TEST_KEY_SECRET), false);
      assert.equal(JSON.stringify(response).includes(TEST_WEBHOOK_SECRET), false);
      assert.equal(auditLogs.some((l) => l.action === 'PAYMENT_INITIATED'), true);
    });

    it('conceals another tourist booking with 404 NotFoundError (BOLA/IDOR)', async () => {
      await assert.rejects(
        () => paymentService.initiatePayment(tourist2Id, bookingId, 'pay-bola-0001'),
        (err: unknown) => err instanceof NotFoundError
      );
    });

    it('blocks non-tourist and suspended accounts with 403 ForbiddenError', async () => {
      await assert.rejects(
        () => paymentService.initiatePayment(businessAccountId, bookingId, 'pay-biz-0001'),
        (err: unknown) => err instanceof ForbiddenError
      );
      await assert.rejects(
        () => paymentService.initiatePayment(suspendedTouristId, bookingId, 'pay-susp-0001'),
        (err: unknown) => err instanceof ForbiddenError
      );
    });

    it('rejects initiation when inventory hold is expired or released', async () => {
      const hold = holdsStore.get(holdId)!;
      hold.status = HOLD_STATUSES.EXPIRED;
      await assert.rejects(
        () => paymentService.initiatePayment(tourist1Id, bookingId, 'pay-exp-0001'),
        (err: unknown) => err instanceof ConflictError && err.code === 'HOLD_NOT_ACTIVE'
      );
    });

    it('reuses active PENDING order on retry without duplicate Razorpay orders & detects key conflict', async () => {
      const first = await paymentService.initiatePayment(tourist1Id, bookingId, 'pay-idem-0001');
      const replaySameKey = await paymentService.initiatePayment(
        tourist1Id,
        bookingId,
        'pay-idem-0001'
      );
      const replayNoKey = await paymentService.initiatePayment(tourist1Id, bookingId, undefined);

      assert.equal(first.isReplay, false);
      assert.equal(replaySameKey.isReplay, true);
      assert.equal(replayNoKey.isReplay, true);
      assert.equal(orderCounter, 1);
      assert.equal(replaySameKey.response.checkout.orderId, first.response.checkout.orderId);
      assert.equal(replayNoKey.response.checkout.orderId, first.response.checkout.orderId);

      await assert.rejects(
        () =>
          paymentService.initiatePayment(tourist1Id, bookingId, 'pay-idem-0001', {
            notes: { changed: 'yes' },
          }),
        (err: unknown) => err instanceof ConflictError && err.code === 'IDEMPOTENCY_KEY_CONFLICT'
      );
    });

    it('records FAILED state on provider order creation error and allows clean retry', async () => {
      mockOrderResponseBehavior = 'FAIL_502';
      await assert.rejects(
        () => paymentService.initiatePayment(tourist1Id, bookingId, 'pay-retry-0001'),
        (err: any) => err.code === 'PAYMENT_PROVIDER_ORDER_FAILED'
      );
      assert.equal(auditLogs.some((l) => l.action === 'PAYMENT_PROVIDER_ORDER_FAILED'), true);

      mockOrderResponseBehavior = 'SUCCESS';
      const retry = await paymentService.initiatePayment(tourist1Id, bookingId, 'pay-retry-0001');
      assert.equal(retry.isReplay, false);
      assert.equal(retry.response.payment.status, PAYMENT_TRANSACTION_STATUSES.PENDING);
    });
  });

  describe('Checkout Payment Verification & Booking Confirmation', () => {
    it('verifies HMAC + authoritative provider fetch and confirms booking atomically', async () => {
      const { response } = await paymentService.initiatePayment(tourist1Id, bookingId, undefined);
      const orderId = response.checkout.orderId;
      const providerPaymentId = 'pay_sandbox_0001';
      const signature = signCheckout(orderId, providerPaymentId);

      const verified = await paymentService.verifyPayment(tourist1Id, {
        razorpay_order_id: orderId,
        razorpay_payment_id: providerPaymentId,
        razorpay_signature: signature,
      });

      assert.equal(verified.confirmed, true);
      assert.equal(verified.requiresManualReconciliation, false);
      assert.equal(verified.payment.status, PAYMENT_TRANSACTION_STATUSES.CAPTURED);
      assert.equal(verified.bookingStatus, BOOKING_STATUSES.CONFIRMED);
      assert.equal(verified.bookingPaymentStatus, PAYMENT_STATUSES.PAID);
      assert.equal(verified.holdStatus, HOLD_STATUSES.CONSUMED);
      assert.equal(auditLogs.some((l) => l.action === 'PAYMENT_CAPTURED'), true);
      assert.equal(auditLogs.some((l) => l.action === 'BOOKING_CONFIRMED'), true);
    });

    it('rejects tampered checkout signatures with 401 INVALID_PAYMENT_SIGNATURE', async () => {
      const { response } = await paymentService.initiatePayment(tourist1Id, bookingId, undefined);
      const tamperedSig = signCheckout(response.checkout.orderId, 'pay_tampered_001', 'wrong_secret');

      await assert.rejects(
        () =>
          paymentService.verifyPayment(tourist1Id, {
            razorpay_order_id: response.checkout.orderId,
            razorpay_payment_id: 'pay_tampered_001',
            razorpay_signature: tamperedSig,
          }),
        (err: unknown) => err instanceof UnauthorizedError && err.code === 'INVALID_PAYMENT_SIGNATURE'
      );
      assert.equal(bookingsStore.get(bookingId)!.status, BOOKING_STATUSES.AWAITING_PAYMENT);
      assert.equal(holdsStore.get(holdId)!.status, HOLD_STATUSES.ACTIVE);
    });

    it('rejects provider fetch amount mismatch without confirming booking', async () => {
      const { response } = await paymentService.initiatePayment(tourist1Id, bookingId, undefined);
      const orderId = response.checkout.orderId;
      const providerPaymentId = 'pay_mismatch_001';
      mockFetchPaymentBehavior = { status: 'captured', amountPaise: 100 };

      await assert.rejects(
        () =>
          paymentService.verifyPayment(tourist1Id, {
            razorpay_order_id: orderId,
            razorpay_payment_id: providerPaymentId,
            razorpay_signature: signCheckout(orderId, providerPaymentId),
          }),
        (err: any) => err.code === 'PAYMENT_MISMATCH'
      );
      assert.equal(bookingsStore.get(bookingId)!.status, BOOKING_STATUSES.AWAITING_PAYMENT);
    });

    it('does not confirm booking when provider status is only authorized', async () => {
      const { response } = await paymentService.initiatePayment(tourist1Id, bookingId, undefined);
      const orderId = response.checkout.orderId;
      const providerPaymentId = 'pay_auth_only_001';
      mockFetchPaymentBehavior = { status: 'authorized' };

      await assert.rejects(
        () =>
          paymentService.verifyPayment(tourist1Id, {
            razorpay_order_id: orderId,
            razorpay_payment_id: providerPaymentId,
            razorpay_signature: signCheckout(orderId, providerPaymentId),
          }),
        (err: unknown) => err instanceof ConflictError && err.code === 'PAYMENT_NOT_CAPTURED'
      );
      assert.equal(
        paymentsStore.get(response.payment.id)!.status,
        PAYMENT_TRANSACTION_STATUSES.AUTHORIZED
      );
      assert.equal(bookingsStore.get(bookingId)!.status, BOOKING_STATUSES.AWAITING_PAYMENT);
    });
  });

  describe('Webhook Security, Raw Body Verification & Monotonic Transitions', () => {
    it('verifies exact raw UTF-8 body over HTTP route (POST /api/v1/webhooks/razorpay) and rejects re-serialized body', async () => {
      const originalControllerService = (paymentController as any).service;
      (paymentController as any).service = paymentService;

      const originalWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
      const app = createApp();
      const server = http.createServer(app);
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

      try {
        const address = server.address() as { port: number };
        const baseUrl = `http://127.0.0.1:${address.port}`;

        const { response } = await paymentService.initiatePayment(tourist1Id, bookingId, undefined);
        const orderId = response.checkout.orderId;

        // Deliberate custom formatting/whitespace that JSON.parse + JSON.stringify would alter
        const rawJsonString = `{\n  "event":  "${RAZORPAY_WEBHOOK_EVENTS.PAYMENT_CAPTURED}",\n  "payload": { "payment": { "entity": { "id": "pay_http_raw_001", "order_id": "${orderId}", "amount": 900000, "currency": "INR", "status": "captured", "captured": true } } }\n}`;
        const rawBytes = Buffer.from(rawJsonString, 'utf8');
        const validSignature = signWebhook(rawBytes);

        // 1. Tampered whitespace (simulating re-serialized JSON) with original signature MUST FAIL
        const reserializedBytes = Buffer.from(JSON.stringify(JSON.parse(rawJsonString)), 'utf8');
        const tamperedRes = await fetch(`${baseUrl}/api/v1/webhooks/razorpay`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Razorpay-Signature': validSignature,
            'x-razorpay-event-id': 'evt_raw_tampered_001',
          },
          body: reserializedBytes,
        });
        assert.equal(tamperedRes.status, 401);

        // 2. Exact unparsed raw wire bytes with valid signature MUST SUCCEED
        const validRes = await fetch(`${baseUrl}/api/v1/webhooks/razorpay`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Razorpay-Signature': validSignature,
            'x-razorpay-event-id': 'evt_raw_valid_001',
          },
          body: rawBytes,
        });
        assert.equal(validRes.status, 200);
        const json = (await validRes.json()) as any;
        assert.equal(json.data.processed, true);
        assert.equal(bookingsStore.get(bookingId)!.status, BOOKING_STATUSES.CONFIRMED);
        assert.equal(holdsStore.get(holdId)!.status, HOLD_STATUSES.CONSUMED);
      } finally {
        (paymentController as any).service = originalControllerService;
        if (originalWebhookSecret !== undefined) {
          process.env.RAZORPAY_WEBHOOK_SECRET = originalWebhookSecret;
        }
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });

    it('handles duplicate events idempotently, blocks out-of-order downgrades, and ignores unknown payments safely', async () => {
      const { response } = await paymentService.initiatePayment(tourist1Id, bookingId, undefined);
      const orderId = response.checkout.orderId;

      const buildWebhook = (event: string, payId: string, extra: Record<string, unknown> = {}) =>
        Buffer.from(
          JSON.stringify({
            event,
            payload: {
              payment: {
                entity: {
                  id: payId,
                  order_id: orderId,
                  amount: 900000,
                  currency: 'INR',
                  ...extra,
                },
              },
            },
          }),
          'utf8'
        );

      // Process capture
      const captureRaw = buildWebhook(RAZORPAY_WEBHOOK_EVENTS.PAYMENT_CAPTURED, 'pay_mono_001');
      const cap1 = await paymentService.processRazorpayWebhook(
        captureRaw,
        signWebhook(captureRaw),
        'evt_cap_001'
      );
      assert.equal(cap1.processed, true);
      assert.equal(cap1.duplicate, false);

      // Duplicate event ID replay
      const capDup = await paymentService.processRazorpayWebhook(
        captureRaw,
        signWebhook(captureRaw),
        'evt_cap_001'
      );
      assert.equal(capDup.duplicate, true);
      assert.equal(capDup.processed, false);

      // Out-of-order FAILED event after CAPTURED must NOT downgrade payment
      const failRaw = buildWebhook(RAZORPAY_WEBHOOK_EVENTS.PAYMENT_FAILED, 'pay_mono_001', {
        error_code: 'BAD_REQUEST_ERROR',
      });
      const failRes = await paymentService.processRazorpayWebhook(
        failRaw,
        signWebhook(failRaw),
        'evt_fail_late_001'
      );
      assert.equal(failRes.ignored, true);
      assert.equal(failRes.reasonCode, 'STALE_FAILED_AFTER_CAPTURE');
      assert.equal(
        paymentsStore.get(response.payment.id)!.status,
        PAYMENT_TRANSACTION_STATUSES.CAPTURED
      );
      assert.equal(bookingsStore.get(bookingId)!.status, BOOKING_STATUSES.CONFIRMED);

      // Unknown payment event safely acknowledged & ignored
      const unknownRaw = Buffer.from(
        JSON.stringify({
          event: RAZORPAY_WEBHOOK_EVENTS.PAYMENT_CAPTURED,
          payload: {
            payment: {
              entity: {
                id: 'pay_unknown_999',
                order_id: 'order_unknown_999',
                amount: 900000,
                currency: 'INR',
              },
            },
          },
        }),
        'utf8'
      );
      const unknownRes = await paymentService.processRazorpayWebhook(
        unknownRaw,
        signWebhook(unknownRaw),
        'evt_unknown_001'
      );
      assert.equal(unknownRes.ignored, true);
      assert.equal(unknownRes.reasonCode, 'UNKNOWN_PAYMENT');

      // Missing x-razorpay-event-id rejects with ValidationError
      await assert.rejects(
        () =>
          paymentService.processRazorpayWebhook(
            captureRaw,
            signWebhook(captureRaw),
            undefined
          ),
        (err: unknown) => err instanceof ValidationError
      );
    });
  });

  describe('Critical Late-Payment Hold-Expired Reconciliation', () => {
    it('flags late payment for manual reconciliation without confirming booking or consuming expired hold', async () => {
      const { response } = await paymentService.initiatePayment(tourist1Id, bookingId, undefined);
      const orderId = response.checkout.orderId;

      // Simulate 15-minute hold expiring before payment completes
      const hold = holdsStore.get(holdId)!;
      hold.expiresAt = new Date(Date.now() - 60_000);
      hold.status = HOLD_STATUSES.EXPIRED;
      const booking = bookingsStore.get(bookingId)!;
      booking.status = BOOKING_STATUSES.EXPIRED;

      const raw = Buffer.from(
        JSON.stringify({
          event: RAZORPAY_WEBHOOK_EVENTS.PAYMENT_CAPTURED,
          payload: {
            payment: {
              entity: {
                id: 'pay_late_001',
                order_id: orderId,
                amount: 900000,
                currency: 'INR',
              },
            },
          },
        }),
        'utf8'
      );

      const whRes = await paymentService.processRazorpayWebhook(
        raw,
        signWebhook(raw),
        'evt_late_cap_001'
      );

      assert.equal(whRes.processed, true);
      assert.equal(whRes.reasonCode, 'LATE_PAYMENT_HOLD_EXPIRED');

      const finalPayment = paymentsStore.get(response.payment.id)!;
      const finalBooking = bookingsStore.get(bookingId)!;
      const finalHold = holdsStore.get(holdId)!;

      assert.equal(finalPayment.status, PAYMENT_TRANSACTION_STATUSES.CAPTURED);
      assert.equal(
        finalPayment.reconciliationState,
        PAYMENT_RECONCILIATION_STATES.LATE_PAYMENT_HOLD_EXPIRED
      );
      assert.equal(finalPayment.requiresManualReconciliation, true);
      assert.equal(finalBooking.status, BOOKING_STATUSES.EXPIRED);
      assert.equal(finalBooking.paymentStatus, PAYMENT_STATUSES.RECONCILIATION_REQUIRED);
      assert.equal(finalHold.status, HOLD_STATUSES.EXPIRED);
      assert.equal(
        auditLogs.some((l) => l.action === 'PAYMENT_LATE_RECONCILIATION_REQUIRED'),
        true
      );
    });
  });

  describe('Tourist Read APIs & BOLA Concealment', () => {
    it('allows owning tourist to read payment and booking payment while concealing foreign records with 404', async () => {
      const { response } = await paymentService.initiatePayment(tourist1Id, bookingId, undefined);

      const ownPayment = await paymentService.getOwnPayment(tourist1Id, response.payment.id);
      assert.equal(ownPayment.id, response.payment.id);

      const byBooking = await paymentService.getPaymentByBookingForTourist(tourist1Id, bookingId);
      assert.equal(byBooking.payment.id, response.payment.id);
      assert.equal(byBooking.bookingPaymentStatus, PAYMENT_STATUSES.PENDING);

      await assert.rejects(
        () => paymentService.getOwnPayment(tourist2Id, response.payment.id),
        (err: unknown) => err instanceof NotFoundError
      );
      await assert.rejects(
        () => paymentService.getPaymentByBookingForTourist(tourist2Id, bookingId),
        (err: unknown) => err instanceof NotFoundError
      );
    });
  });
});
