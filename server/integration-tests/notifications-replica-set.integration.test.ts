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
  DEVICE_PLATFORMS,
  HOLD_STATUSES,
  NOTIFICATION_DELIVERY_STATUSES,
  NOTIFICATION_TYPES,
  OUTBOX_EVENT_STATUSES,
  PAYMENT_PROVIDERS,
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
import { DeviceTokenModel } from '../src/modules/notifications/device-token.model.js';
import { NotificationModel } from '../src/modules/notifications/notification.model.js';
import { NotificationOutboxModel } from '../src/modules/notifications/notification-outbox.model.js';
import { NotificationPreferenceModel } from '../src/modules/notifications/notification-preference.model.js';
import { NotificationRepository } from '../src/modules/notifications/notification.repository.js';
import { NotificationService } from '../src/modules/notifications/notification.service.js';
import { NotificationDeliveryWorker } from '../src/modules/notifications/notification-delivery.worker.js';
import { FirebaseNotificationProvider } from '../src/modules/notifications/providers/firebase.provider.js';
import {
  addDaysToIsoDate,
  getTodayInIST,
  parseUtcDateOnly,
} from '../src/modules/rooms/room-date.util.js';

const REPLICA_URI = process.env.MONGO_REPLICA_TEST_URL;
const TEST_KEY_ID = 'rzp_test_rs26_key_123';
const TEST_KEY_SECRET = 'rzp_test_rs26_secret_456';
const TEST_WEBHOOK_SECRET = 'rzp_test_rs26_webhook_789';

function signWebhook(rawBody: Buffer | string): string {
  return crypto
    .createHmac('sha256', TEST_WEBHOOK_SECRET)
    .update(rawBody)
    .digest('hex');
}

describe('Day 26: Notification Outbox MongoDB Replica-Set ACID, Worker & Explain Suite', () => {
  let bookingService: BookingService;
  let notificationRepo: NotificationRepository;
  let notificationService: NotificationService;
  let deliveryWorker: NotificationDeliveryWorker;
  let paymentService: PaymentService;

  let touristId: Types.ObjectId;
  let propertyId: Types.ObjectId;
  let roomTypeId: Types.ObjectId;
  let orderCounter = 0;

  let invalidTokenMode = false;

  const today = getTodayInIST();
  const d1 = addDaysToIsoDate(today, 4);
  const d2 = addDaysToIsoDate(today, 5);
  const d3 = addDaysToIsoDate(today, 6);

  before(async () => {
    if (!REPLICA_URI) {
      throw new Error(
        'MONGO_REPLICA_TEST_URL is required to execute Day 26 MongoDB replica-set tests'
      );
    }

    await mongoose.connect(REPLICA_URI, {
      dbName: 'keram_day26_replica_test',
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
      DeviceTokenModel.createIndexes(),
      NotificationModel.createIndexes(),
      NotificationOutboxModel.createIndexes(),
      NotificationPreferenceModel.createIndexes(),
      AuditLogModel.createIndexes(),
    ]);

    bookingService = new BookingService(new BookingRepository());
    notificationRepo = new NotificationRepository();

    const firebaseProvider = new FirebaseNotificationProvider({
      messagingClient: {
        sendEachForMulticast: async (msg) => {
          if (invalidTokenMode) {
            return {
              successCount: 0,
              failureCount: msg.tokens.length,
              responses: msg.tokens.map(() => ({
                success: false,
                error: { code: 'messaging/registration-token-not-registered' },
              })),
            };
          }
          return {
            successCount: msg.tokens.length,
            failureCount: 0,
            responses: msg.tokens.map(() => ({ success: true })),
          };
        },
      },
    });

    deliveryWorker = new NotificationDeliveryWorker(notificationRepo, firebaseProvider);
    notificationService = new NotificationService(
      notificationRepo,
      new AuditLogService(),
      deliveryWorker,
      { disableAutoDispatch: true }
    );

    const mockFetch: typeof fetch = async (url, init) => {
      const urlStr = typeof url === 'string' ? url : url.toString();
      if (urlStr.endsWith('/orders') && init?.method === 'POST') {
        const parsed = JSON.parse(init.body as string);
        orderCounter += 1;
        return new Response(
          JSON.stringify({
            id: `order_rs26_${String(orderCounter).padStart(4, '0')}`,
            amount: parsed.amount,
            currency: parsed.currency,
            status: 'created',
            receipt: parsed.receipt,
          }),
          { status: 200 }
        );
      }
      return new Response('Not found', { status: 404 });
    };

    const factory = new PaymentProviderFactory({
      [PAYMENT_PROVIDERS.RAZORPAY]: new RazorpayPaymentProvider({
        keyId: TEST_KEY_ID,
        keySecret: TEST_KEY_SECRET,
        webhookSecret: TEST_WEBHOOK_SECRET,
        baseUrl: 'https://api.razorpay.com/v1',
        fetchFn: mockFetch,
      }),
    });

    paymentService = new PaymentService(
      new PaymentRepository(),
      factory,
      new AuditLogService(),
      notificationService
    );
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
      DeviceTokenModel.deleteMany({}),
      NotificationModel.deleteMany({}),
      NotificationOutboxModel.deleteMany({}),
      NotificationPreferenceModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
    ]);
    orderCounter = 0;
    invalidTokenMode = false;

    const bizAcc = await AccountModel.create({
      email: 'rs26-hotel@example.com',
      passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$test$test',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
      emailVerifiedAt: new Date(),
    });

    const touristAcc = await AccountModel.create({
      email: 'rs26-tourist@example.com',
      passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$test$test',
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.ACTIVE,
      emailVerifiedAt: new Date(),
    });
    touristId = touristAcc._id;

    const bizProfile = await BusinessProfileModel.create({
      accountId: bizAcc._id,
      businessName: 'Varkala Cliff Resort',
      businessType: BUSINESS_TYPES.RESORT,
      contactNumber: '+919847033344',
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });

    const property = await PropertyModel.create({
      businessProfileId: bizProfile._id,
      accountId: bizAcc._id,
      createdBy: bizAcc._id,
      updatedBy: bizAcc._id,
      name: 'Varkala Ocean Cliff Sanctuary',
      slug: `varkala-ocean-cliff-${Date.now()}`,
      propertyType: PROPERTY_TYPES.RESORT,
      shortDescription: 'Coastal retreat overlooking Varkala cliff',
      description: 'Eco resort overlooking the Arabian Sea.',
      address: 'North Cliff, Varkala',
      district: 'Thiruvananthapuram',
      city: 'Varkala',
      state: 'Kerala',
      postalCode: '695141',
      location: { type: 'Point', coordinates: [76.7064, 8.7379] },
      contactPhone: '+919847033344',
      contactEmail: 'stay@varkalacliff.example.com',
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
      name: 'Cliffside Sea Room',
      slug: 'cliffside-sea-room',
      description: 'Spacious cliffside ocean view suite overlooking the Arabian Sea.',
      roomCategory: ROOM_CATEGORIES.DELUXE,
      maxAdults: 2,
      maxChildren: 1,
      maxOccupancy: 3,
      bedConfiguration: '1 Queen Bed',
      bedCount: 1,
      roomSize: 450,
      roomSizeUnit: ROOM_SIZE_UNITS.SQ_FT,
      basePricePaise: 650000,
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

  it('atomically writes NotificationOutbox inside booking confirmation tx, prevents duplicate webhooks, and verifies IXSCAN', async () => {
    await notificationService.registerDevice(touristId.toString(), {
      deviceToken: 'fcm_rs26_tourist_token_1234567890',
      platform: DEVICE_PLATFORMS.ANDROID,
      deviceId: 'pixel-9',
    });

    const { response: holdRes } = await bookingService.createHold(
      touristId.toString(),
      `rs26-hold-${Date.now()}`,
      {
        propertyId: propertyId.toString(),
        roomTypeId: roomTypeId.toString(),
        checkInDate: d1,
        checkOutDate: d3,
        numberOfRooms: 1,
        adults: 2,
        children: 0,
        guestDetails: {
          primaryGuestName: 'Ananya Pillai',
          contactEmail: 'ananya@example.com',
          contactPhone: '+919847055566',
        },
      }
    );

    const { response: initRes } = await paymentService.initiatePayment(
      touristId.toString(),
      holdRes.booking.id,
      'rs26-pay-001'
    );

    const rawWebhook = Buffer.from(
      JSON.stringify({
        event: RAZORPAY_WEBHOOK_EVENTS.PAYMENT_CAPTURED,
        payload: {
          payment: {
            entity: {
              id: 'pay_rs26_001',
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

    // Process webhook + duplicate delivery
    await paymentService.processRazorpayWebhook(
      rawWebhook,
      signWebhook(rawWebhook),
      'evt_rs26_001'
    );
    await paymentService.processRazorpayWebhook(
      rawWebhook,
      signWebhook(rawWebhook),
      'evt_rs26_001'
    );

    const outboxRows = await NotificationOutboxModel.find({
      recipientAccountId: touristId,
    }).lean();
    assert.equal(outboxRows.length, 2); // PAYMENT_CAPTURED + BOOKING_CONFIRMED

    // Concurrent worker race must deliver cleanly without duplicating notifications
    const [b1, b2] = await Promise.all([
      deliveryWorker.processBatch({ batchSize: 10 }),
      deliveryWorker.processBatch({ batchSize: 10 }),
    ]);
    assert.equal(
      b1.sentCount + b2.sentCount,
      2,
      `Unexpected batch counts: b1=${JSON.stringify(b1)}, b2=${JSON.stringify(b2)}, outbox=${JSON.stringify(outboxRows)}`
    );

    const inboxRows = await NotificationModel.find({ recipientAccountId: touristId }).lean();
    assert.equal(inboxRows.length, 2);
    assert.equal(
      inboxRows.every((n) => n.deliveryStatus === NOTIFICATION_DELIVERY_STATUSES.SENT),
      true
    );
    assert.equal(
      inboxRows.some((n) => n.notificationType === NOTIFICATION_TYPES.BOOKING_CONFIRMED),
      true
    );

    // Explain verifies IXSCAN (zero COLLSCAN) on recipient chronological listing
    const explained = (await NotificationModel.find({ recipientAccountId: touristId })
      .sort({ createdAt: -1 })
      .limit(20)
      .explain('executionStats')) as Record<string, any>;
    const winningPlanStr = JSON.stringify(explained.queryPlanner?.winningPlan ?? {});
    assert.equal(winningPlanStr.includes('IXSCAN'), true);
    assert.equal(winningPlanStr.includes('COLLSCAN'), false);

    // Also verify invalid token cleanup against real MongoDB
    invalidTokenMode = true;
    await notificationService.enqueueOutboxEvent({
      dedupKey: 'rs26_invalid_token_prune',
      recipientAccountId: touristId,
      notificationType: NOTIFICATION_TYPES.PAYMENT_FAILED,
      category: NOTIFICATION_CATEGORIES_SAFE.PAYMENT,
      title: 'Payment Failed',
      body: 'Payment attempt failed',
      relatedResourceType: 'BOOKING',
      relatedResourceId: holdRes.booking.id,
      bookingId: holdRes.booking.id,
    });
    const pruneBatch = await deliveryWorker.processBatch({ batchSize: 5 });
    assert.equal(pruneBatch.deactivatedTokenCount, 1);
    const activeDevices = await DeviceTokenModel.find({
      accountId: touristId,
      isActive: true,
    }).lean();
    assert.equal(activeDevices.length, 0);

    const completedOutbox = await NotificationOutboxModel.countDocuments({
      status: OUTBOX_EVENT_STATUSES.COMPLETED,
    });
    assert.ok(completedOutbox >= 2);

    const confirmedBooking = await BookingModel.findById(holdRes.booking.id).lean();
    assert.equal(confirmedBooking!.status, BOOKING_STATUSES.CONFIRMED);
    assert.equal((await InventoryHoldModel.findById(holdRes.hold.id).lean())!.status, HOLD_STATUSES.CONSUMED);
  });
});

const NOTIFICATION_CATEGORIES_SAFE = {
  PAYMENT: 'PAYMENT',
} as const;
