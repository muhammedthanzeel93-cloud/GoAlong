/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import mongoose, { Types } from 'mongoose';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  BOOKING_STATUSES,
  BUSINESS_TYPES,
  HOLD_STATUSES,
  PAYMENT_PROVIDERS,
  PAYMENT_RECONCILIATION_STATES,
  PAYMENT_STATUSES,
  PAYMENT_TRANSACTION_STATUSES,
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
  RAZORPAY_WEBHOOK_EVENTS,
  ROOM_CATEGORIES,
  ROOM_PRICING_UNITS,
  ROOM_SIZE_UNITS,
  ROOM_TYPE_STATUSES,
  VERIFICATION_STATUSES,
} from '@keram/constants';
import { AccountModel } from '../src/modules/auth/account.model.js';
import { BusinessProfileModel } from '../src/modules/users/business-profile.model.js';
import { AuditLogModel } from '../src/modules/audit/audit-log.model.js';
import { AuditLogService } from '../src/modules/audit/audit-log.service.js';
import { PropertyModel } from '../src/modules/properties/property.model.js';
import { RoomTypeModel } from '../src/modules/rooms/room-type.model.js';
import { RoomInventoryModel } from '../src/modules/rooms/inventory.model.js';
import { BookingModel } from '../src/modules/bookings/booking.model.js';
import { InventoryHoldModel } from '../src/modules/bookings/inventory-hold.model.js';
import { BookingIdempotencyModel } from '../src/modules/bookings/booking-idempotency.model.js';
import { BookingRepository } from '../src/modules/bookings/booking.repository.js';
import { BookingService } from '../src/modules/bookings/booking.service.js';
import { PaymentModel } from '../src/modules/payments/payment.model.js';
import { PaymentWebhookEventModel } from '../src/modules/payments/payment-webhook-event.model.js';
import { PaymentIdempotencyModel } from '../src/modules/payments/payment-idempotency.model.js';
import { PaymentRepository } from '../src/modules/payments/payment.repository.js';
import { PaymentService } from '../src/modules/payments/payment.service.js';
import { RazorpayPaymentProvider } from '../src/modules/payments/providers/razorpay.provider.js';
import { PaymentProviderFactory } from '../src/modules/payments/providers/payment-provider.factory.js';
import {
  addDaysToIsoDate,
  getTodayInIST,
  parseUtcDateOnly,
} from '../src/modules/rooms/room-date.util.js';

const REPLICA_URI = process.env.MONGO_REPLICA_TEST_URL;
const TEST_KEY_ID = 'rzp_test_rs_key_123';
const TEST_KEY_SECRET = 'rzp_test_rs_secret_456';
const TEST_WEBHOOK_SECRET = 'rzp_test_rs_webhook_789';

function signCheckout(orderId: string, paymentId: string): string {
  return crypto
    .createHmac('sha256', TEST_KEY_SECRET)
    .update(`${orderId}|${paymentId}`, 'utf8')
    .digest('hex');
}

function signWebhook(rawBody: Buffer | string): string {
  return crypto
    .createHmac('sha256', TEST_WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');
}

describe('Day 24: Payments & Booking Confirmation MongoDB Replica-Set ACID Suite', () => {
  let bookingService: BookingService;
  let paymentRepo: PaymentRepository;
  let paymentService: PaymentService;

  let touristId: Types.ObjectId;
  let propertyId: Types.ObjectId;
  let roomTypeId: Types.ObjectId;
  let orderCounter = 0;

  const today = getTodayInIST();
  const d1 = addDaysToIsoDate(today, 3);
  const d2 = addDaysToIsoDate(today, 4);
  const d3 = addDaysToIsoDate(today, 5);

  before(async () => {
    if (!REPLICA_URI) {
      throw new Error(
        'MONGO_REPLICA_TEST_URL is required to execute Day 24 MongoDB replica-set tests'
      );
    }

    await mongoose.connect(REPLICA_URI, {
      dbName: 'keram_day24_replica_test',
      serverSelectionTimeoutMS: 5000,
    });

    await Promise.all([
      AccountModel.createIndexes(),
      BusinessProfileModel.createIndexes(),
      PropertyModel.createIndexes(),
      RoomTypeModel.createIndexes(),
      RoomInventoryModel.createIndexes(),
      BookingModel.createIndexes(),
      InventoryHoldModel.createIndexes(),
      BookingIdempotencyModel.createIndexes(),
      PaymentModel.createIndexes(),
      PaymentWebhookEventModel.createIndexes(),
      PaymentIdempotencyModel.createIndexes(),
      AuditLogModel.createIndexes(),
    ]);

    bookingService = new BookingService(new BookingRepository());
    paymentRepo = new PaymentRepository();

    const mockFetch: typeof fetch = async (url, init) => {
      const urlStr = typeof url === 'string' ? url : url.toString();
      if (urlStr.endsWith('/orders') && init?.method === 'POST') {
        const parsed = JSON.parse(init.body as string);
        orderCounter += 1;
        return new Response(
          JSON.stringify({
            id: `order_rs_${String(orderCounter).padStart(4, '0')}`,
            amount: parsed.amount,
            currency: parsed.currency,
            status: 'created',
            receipt: parsed.receipt,
          }),
          { status: 200 }
        );
      }

      if (urlStr.includes('/payments/')) {
        const payId = decodeURIComponent(urlStr.split('/payments/')[1]);
        const latestPayment = await PaymentModel.findOne().sort({ createdAt: -1 }).lean();
        return new Response(
          JSON.stringify({
            id: payId,
            order_id: latestPayment?.providerOrderId ?? 'order_unknown',
            amount: latestPayment?.amountPaise ?? 0,
            currency: 'INR',
            status: 'captured',
            captured: true,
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
    const factory = new PaymentProviderFactory({
      [PAYMENT_PROVIDERS.RAZORPAY]: razorpayProvider,
    });

    paymentService = new PaymentService(paymentRepo, factory, new AuditLogService());
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([
      AccountModel.deleteMany({}),
      BusinessProfileModel.deleteMany({}),
      PropertyModel.deleteMany({}),
      RoomTypeModel.deleteMany({}),
      RoomInventoryModel.deleteMany({}),
      BookingModel.deleteMany({}),
      InventoryHoldModel.deleteMany({}),
      BookingIdempotencyModel.deleteMany({}),
      PaymentModel.deleteMany({}),
      PaymentWebhookEventModel.deleteMany({}),
      PaymentIdempotencyModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
    ]);
    orderCounter = 0;

    const bizAcc = await AccountModel.create({
      email: 'rs-hotel@example.com',
      passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$test$test',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
      emailVerifiedAt: new Date(),
    });

    const touristAcc = await AccountModel.create({
      email: 'rs-tourist@example.com',
      passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$test$test',
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.ACTIVE,
      emailVerifiedAt: new Date(),
    });
    touristId = touristAcc._id;

    const bizProfile = await BusinessProfileModel.create({
      accountId: bizAcc._id,
      businessName: 'Kumarakom Lagoon Sanctuary',
      businessType: BUSINESS_TYPES.RESORT,
      contactNumber: '+919847011122',
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });

    const property = await PropertyModel.create({
      businessProfileId: bizProfile._id,
      accountId: bizAcc._id,
      createdBy: bizAcc._id,
      updatedBy: bizAcc._id,
      name: 'Kumarakom Lagoon Resort',
      slug: `kumarakom-lagoon-${Date.now()}`,
      propertyType: PROPERTY_TYPES.RESORT,
      shortDescription: 'Backwater sanctuary in Kottayam',
      description: 'Peaceful lakefront resort overlooking Vembanad Lake.',
      address: 'Kumarakom South',
      district: 'Kottayam',
      city: 'Kumarakom',
      state: 'Kerala',
      postalCode: '686563',
      location: { type: 'Point', coordinates: [76.4301, 9.6175] },
      contactPhone: '+919847011122',
      contactEmail: 'stay@kumarakomlagoon.example.com',
      coverMediaId: new Types.ObjectId(),
      status: PROPERTY_STATUSES.PUBLISHED,
      publishedAt: new Date(),
    });
    propertyId = property._id;

    const roomType = await RoomTypeModel.create({
      propertyId: property._id,
      businessProfileId: bizProfile._id,
      accountId: bizAcc._id,
      createdBy: bizAcc._id,
      updatedBy: bizAcc._id,
      name: 'Lagoon Pool Villa',
      slug: 'lagoon-pool-villa',
      description: 'Private villa overlooking backwaters',
      roomCategory: ROOM_CATEGORIES.VILLA,
      maxAdults: 3,
      maxChildren: 1,
      maxOccupancy: 4,
      bedConfiguration: '1 King Bed',
      bedCount: 1,
      roomSize: 650,
      roomSizeUnit: ROOM_SIZE_UNITS.SQ_FT,
      basePricePaise: 1200000,
      currency: 'INR',
      pricingUnit: ROOM_PRICING_UNITS.PER_NIGHT,
      status: ROOM_TYPE_STATUSES.ACTIVE,
    });
    roomTypeId = roomType._id;

    await RoomInventoryModel.insertMany([
      {
        propertyId,
        roomTypeId,
        businessProfileId: bizProfile._id,
        date: parseUtcDateOnly(d1),
        totalUnits: 2,
        availableUnits: 2,
        blockedUnits: 0,
        maintenanceUnits: 0,
      },
      {
        propertyId,
        roomTypeId,
        businessProfileId: bizProfile._id,
        date: parseUtcDateOnly(d2),
        totalUnits: 2,
        availableUnits: 2,
        blockedUnits: 0,
        maintenanceUnits: 0,
      },
    ]);
  });

  async function createTestHold() {
    const { response } = await bookingService.createHold(
      touristId.toString(),
      `rs-hold-${Date.now()}-${Math.random()}`,
      {
        propertyId: propertyId.toString(),
        roomTypeId: roomTypeId.toString(),
        checkInDate: d1,
        checkOutDate: d3,
        numberOfRooms: 1,
        adults: 2,
        children: 0,
        guestDetails: {
          primaryGuestName: 'Meera Krishnan',
          contactEmail: 'meera@example.com',
          contactPhone: '+919847099988',
        },
      }
    );
    return response;
  }

  it('atomically transitions Payment -> CAPTURED, Hold -> CONSUMED, Booking -> CONFIRMED inside a real MongoDB transaction', async () => {
    const holdRes = await createTestHold();
    const { response: initRes } = await paymentService.initiatePayment(
      touristId.toString(),
      holdRes.booking.id,
      'rs-pay-init-001'
    );

    const providerPaymentId = 'pay_rs_atomic_001';
    const verified = await paymentService.verifyPayment(touristId.toString(), {
      razorpay_order_id: initRes.checkout.orderId,
      razorpay_payment_id: providerPaymentId,
      razorpay_signature: signCheckout(initRes.checkout.orderId, providerPaymentId),
    });

    assert.equal(verified.confirmed, true);
    assert.equal(verified.payment.status, PAYMENT_TRANSACTION_STATUSES.CAPTURED);
    assert.equal(verified.bookingStatus, BOOKING_STATUSES.CONFIRMED);
    assert.equal(verified.bookingPaymentStatus, PAYMENT_STATUSES.PAID);
    assert.equal(verified.holdStatus, HOLD_STATUSES.CONSUMED);

    const invRows = await RoomInventoryModel.find({ roomTypeId }).lean();
    assert.equal(invRows.every((r) => r.availableUnits === 1), true);
  });

  it('rolls back Payment, Hold, and Booking completely when an audit error occurs inside the confirmation transaction', async () => {
    const holdRes = await createTestHold();
    const { response: initRes } = await paymentService.initiatePayment(
      touristId.toString(),
      holdRes.booking.id,
      'rs-pay-rollback-001'
    );

    const failingAudit = {
      createLog: async () => {
        throw new Error('Simulated audit log failure inside replica-set tx');
      },
    } as unknown as AuditLogService;

    const factory = new PaymentProviderFactory({
      [PAYMENT_PROVIDERS.RAZORPAY]: new RazorpayPaymentProvider({
        keyId: TEST_KEY_ID,
        keySecret: TEST_KEY_SECRET,
        webhookSecret: TEST_WEBHOOK_SECRET,
      }),
    });
    const rollbackService = new PaymentService(paymentRepo, factory, failingAudit);

    await assert.rejects(() =>
      rollbackService.confirmCapturedPaymentAndConsumeHold(
        initRes.payment.id,
        'pay_rs_rollback_001',
        'CHECKOUT_VERIFY'
      )
    );

    const paymentAfter = await PaymentModel.findById(initRes.payment.id).lean();
    const bookingAfter = await BookingModel.findById(holdRes.booking.id).lean();
    const holdAfter = await InventoryHoldModel.findById(holdRes.hold.id).lean();

    assert.equal(paymentAfter!.status, PAYMENT_TRANSACTION_STATUSES.PENDING);
    assert.equal(bookingAfter!.status, BOOKING_STATUSES.AWAITING_PAYMENT);
    assert.equal(holdAfter!.status, HOLD_STATUSES.ACTIVE);
  });

  it('handles concurrent verifyPayment + payment.captured webhook safely confirming booking exactly once', async () => {
    const holdRes = await createTestHold();
    const { response: initRes } = await paymentService.initiatePayment(
      touristId.toString(),
      holdRes.booking.id,
      'rs-pay-race-001'
    );

    const orderId = initRes.checkout.orderId;
    const providerPaymentId = 'pay_rs_race_001';
    const rawWebhook = Buffer.from(
      JSON.stringify({
        event: RAZORPAY_WEBHOOK_EVENTS.PAYMENT_CAPTURED,
        payload: {
          payment: {
            entity: {
              id: providerPaymentId,
              order_id: orderId,
              amount: initRes.payment.amountPaise,
              currency: 'INR',
              status: 'captured',
            },
          },
        },
      }),
      'utf8'
    );

    const settled = await Promise.allSettled([
      paymentService.verifyPayment(touristId.toString(), {
        razorpay_order_id: orderId,
        razorpay_payment_id: providerPaymentId,
        razorpay_signature: signCheckout(orderId, providerPaymentId),
      }),
      paymentService.processRazorpayWebhook(
        rawWebhook,
        signWebhook(rawWebhook),
        'evt_rs_race_001'
      ),
    ]);

    // Because of replica-set WriteConflict or idempotent capture, at least one commits cleanly
    // and re-invoking the loser (e.g. webhook retry) confirms idempotency cleanly:
    const fulfilledCount = settled.filter((r) => r.status === 'fulfilled').length;
    assert.ok(fulfilledCount >= 1);

    const finalPayment = await PaymentModel.findById(initRes.payment.id).lean();
    const finalBooking = await BookingModel.findById(holdRes.booking.id).lean();
    const finalHold = await InventoryHoldModel.findById(holdRes.hold.id).lean();
    const confirmedAudits = await AuditLogModel.countDocuments({
      action: 'BOOKING_CONFIRMED',
      targetId: new Types.ObjectId(holdRes.booking.id),
    });

    assert.equal(finalPayment!.status, PAYMENT_TRANSACTION_STATUSES.CAPTURED);
    assert.equal(finalBooking!.status, BOOKING_STATUSES.CONFIRMED);
    assert.equal(finalHold!.status, HOLD_STATUSES.CONSUMED);
    assert.equal(confirmedAudits, 1);
  });

  it('prevents overbooking when payment arrives after hold expiresAt in real MongoDB', async () => {
    const holdRes = await createTestHold();
    const { response: initRes } = await paymentService.initiatePayment(
      touristId.toString(),
      holdRes.booking.id,
      'rs-pay-late-001'
    );

    // Move hold expiry into the past directly (even before expiry worker runs!)
    await InventoryHoldModel.updateOne(
      { _id: new Types.ObjectId(holdRes.hold.id) },
      { $set: { expiresAt: new Date(Date.now() - 30_000) } }
    );

    const providerPaymentId = 'pay_rs_late_001';
    const rawWebhook = Buffer.from(
      JSON.stringify({
        event: RAZORPAY_WEBHOOK_EVENTS.PAYMENT_CAPTURED,
        payload: {
          payment: {
            entity: {
              id: providerPaymentId,
              order_id: initRes.checkout.orderId,
              amount: initRes.payment.amountPaise,
              currency: 'INR',
              status: 'captured',
            },
          },
        },
      }),
      'utf8'
    );

    const whResult = await paymentService.processRazorpayWebhook(
      rawWebhook,
      signWebhook(rawWebhook),
      'evt_rs_late_001'
    );

    assert.equal(whResult.processed, true);
    assert.equal(whResult.reasonCode, 'LATE_PAYMENT_HOLD_EXPIRED');

    const finalPayment = await PaymentModel.findById(initRes.payment.id).lean();
    const finalBooking = await BookingModel.findById(holdRes.booking.id).lean();
    const finalHold = await InventoryHoldModel.findById(holdRes.hold.id).lean();

    assert.equal(finalPayment!.status, PAYMENT_TRANSACTION_STATUSES.CAPTURED);
    assert.equal(
      finalPayment!.reconciliationState,
      PAYMENT_RECONCILIATION_STATES.LATE_PAYMENT_HOLD_EXPIRED
    );
    assert.equal(finalPayment!.requiresManualReconciliation, true);
    assert.equal(finalBooking!.status, BOOKING_STATUSES.EXPIRED);
    assert.equal(finalBooking!.paymentStatus, PAYMENT_STATUSES.RECONCILIATION_REQUIRED);
    assert.notEqual(finalHold!.status, HOLD_STATUSES.CONSUMED);
  });
});
