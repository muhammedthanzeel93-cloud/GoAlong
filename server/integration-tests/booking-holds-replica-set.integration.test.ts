/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  BOOKING_STATUSES,
  BUSINESS_TYPES,
  HOLD_STATUSES,
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
  ROOM_CATEGORIES,
  ROOM_PRICING_UNITS,
  ROOM_SIZE_UNITS,
  ROOM_TYPE_STATUSES,
  VERIFICATION_STATUSES,
} from '@keram/constants';
import { AccountModel } from '../src/modules/auth/account.model.js';
import { BusinessProfileModel } from '../src/modules/users/business-profile.model.js';
import { MediaModel } from '../src/modules/media/media.model.js';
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
import { HoldExpiryService } from '../src/modules/bookings/hold-expiry.service.js';
import {
  addDaysToIsoDate,
  getTodayInIST,
  parseUtcDateOnly,
} from '../src/modules/rooms/room-date.util.js';
import { ConflictError } from '../src/shared/errors/index.js';

const REPLICA_URI = process.env.MONGO_REPLICA_TEST_URL;

describe('Day 23: Booking Holds MongoDB Replica-Set Concurrency, Expiry & Explain Suite', () => {
  let bookingRepo: BookingRepository;
  let bookingService: BookingService;
  let expiryService: HoldExpiryService;

  let businessOwnerId: Types.ObjectId;
  let businessProfileId: Types.ObjectId;
  let tourist1Id: Types.ObjectId;
  let tourist2Id: Types.ObjectId;
  let tourist3Id: Types.ObjectId;
  let propertyId: Types.ObjectId;
  let roomTypeId: Types.ObjectId;

  const today = getTodayInIST();
  const d1 = addDaysToIsoDate(today, 2);
  const d2 = addDaysToIsoDate(today, 3);
  const d3 = addDaysToIsoDate(today, 4);

  const buildPayload = (overrides: Record<string, unknown> = {}) => ({
    propertyId: propertyId.toString(),
    roomTypeId: roomTypeId.toString(),
    checkInDate: d1,
    checkOutDate: d3, // 2 nights: d1, d2
    numberOfRooms: 1,
    adults: 2,
    children: 0,
    guestDetails: {
      primaryGuestName: 'Lakshmi Nair',
      contactEmail: 'lakshmi.nair@example.com',
      contactPhone: '+919847022222',
    },
    ...overrides,
  });

  before(async () => {
    if (!REPLICA_URI) {
      throw new Error(
        'MONGO_REPLICA_TEST_URL is required to execute Day 23 MongoDB replica-set tests'
      );
    }

    await mongoose.connect(REPLICA_URI, {
      dbName: 'keram_day23_replica_test',
      serverSelectionTimeoutMS: 5000,
    });
    await Promise.all([
      AccountModel.createIndexes(),
      BusinessProfileModel.createIndexes(),
      MediaModel.createIndexes(),
      AuditLogModel.createIndexes(),
      PropertyModel.createIndexes(),
      RoomTypeModel.createIndexes(),
      RoomInventoryModel.createIndexes(),
      BookingModel.createIndexes(),
      InventoryHoldModel.createIndexes(),
      BookingIdempotencyModel.createIndexes(),
    ]);

    bookingRepo = new BookingRepository();
    const audit = new AuditLogService();
    bookingService = new BookingService(bookingRepo, audit, 900);
    expiryService = new HoldExpiryService(bookingRepo, audit);
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  });

  beforeEach(async () => {
    await Promise.all([
      AccountModel.deleteMany({}),
      BusinessProfileModel.deleteMany({}),
      MediaModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
      PropertyModel.deleteMany({}),
      RoomTypeModel.deleteMany({}),
      RoomInventoryModel.deleteMany({}),
      BookingModel.deleteMany({}),
      InventoryHoldModel.deleteMany({}),
      BookingIdempotencyModel.deleteMany({}),
    ]);

    businessOwnerId = new Types.ObjectId();
    tourist1Id = new Types.ObjectId();
    tourist2Id = new Types.ObjectId();
    tourist3Id = new Types.ObjectId();

    await AccountModel.create([
      {
        _id: businessOwnerId,
        email: 'owner.rs.d23@example.com',
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyHashD23Owner',
        accountType: ACCOUNT_TYPES.BUSINESS,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
      {
        _id: tourist1Id,
        email: 'tourist1.rs.d23@example.com',
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyHashD23T1',
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
      {
        _id: tourist2Id,
        email: 'tourist2.rs.d23@example.com',
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyHashD23T2',
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
      {
        _id: tourist3Id,
        email: 'tourist3.rs.d23@example.com',
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyHashD23T3',
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    ]);

    const bp = await BusinessProfileModel.create({
      accountId: businessOwnerId,
      businessName: 'Alleppey Houseboat & Resort',
      businessType: BUSINESS_TYPES.RESORT,
      contactNumber: '+919847022220',
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });
    businessProfileId = bp._id;

    const coverId = new Types.ObjectId();
    await MediaModel.create({
      _id: coverId,
      uploaderId: businessOwnerId,
      entityType: 'PROPERTY',
      entityId: businessProfileId,
      storageProvider: 'TEST_STORAGE',
      storageKey: 'properties/d23-cover.jpg',
      url: 'https://cdn.keram.example.com/properties/d23-cover.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 150000,
    });

    const prop = await PropertyModel.create({
      businessProfileId,
      accountId: businessOwnerId,
      createdBy: businessOwnerId,
      updatedBy: businessOwnerId,
      name: 'Alleppey Backwater Pavilion',
      slug: 'alleppey-backwater-pavilion',
      propertyType: PROPERTY_TYPES.RESORT,
      shortDescription: 'Backwater heritage suites on Punnamada Lake.',
      description: 'Premium eco-certified waterfront suites with kayak tours and traditional meals.',
      address: 'Punnamada Finishing Point',
      district: 'Alappuzha',
      city: 'Alappuzha',
      state: 'Kerala',
      postalCode: '688006',
      location: { type: 'Point', coordinates: [76.3519, 9.5007] },
      contactPhone: '+919847022220',
      contactEmail: 'stay@alleppeypavilion.example.com',
      coverMediaId: coverId,
      status: PROPERTY_STATUSES.PUBLISHED,
      publishedAt: new Date(),
    });
    propertyId = prop._id;

    const room = await RoomTypeModel.create({
      propertyId,
      businessProfileId,
      accountId: businessOwnerId,
      createdBy: businessOwnerId,
      updatedBy: businessOwnerId,
      name: 'Lagoon Pool Suite',
      slug: 'lagoon-pool-suite',
      description: 'Lakefront private suite with plunge pool and king bed.',
      roomCategory: ROOM_CATEGORIES.SUITE,
      maxAdults: 2,
      maxChildren: 2,
      maxOccupancy: 4,
      bedConfiguration: '1 King Bed',
      bedCount: 1,
      roomSize: 520,
      roomSizeUnit: ROOM_SIZE_UNITS.SQ_FT,
      basePricePaise: 750000,
      currency: 'INR',
      pricingUnit: ROOM_PRICING_UNITS.PER_NIGHT,
      status: ROOM_TYPE_STATUSES.ACTIVE,
    });
    roomTypeId = room._id;
  });

  it('1. 3 tourists racing concurrently for the final available room: strictly 1 succeeds, inventory never negative', async () => {
    await RoomInventoryModel.create([
      {
        propertyId,
        roomTypeId,
        businessProfileId,
        date: parseUtcDateOnly(d1),
        totalUnits: 1,
        availableUnits: 1,
        blockedUnits: 0,
        maintenanceUnits: 0,
      },
      {
        propertyId,
        roomTypeId,
        businessProfileId,
        date: parseUtcDateOnly(d2),
        totalUnits: 1,
        availableUnits: 1,
        blockedUnits: 0,
        maintenanceUnits: 0,
      },
    ]);

    const outcomes = await Promise.allSettled([
      bookingService.createHold(tourist1Id.toString(), 'race-last-room-t1', buildPayload()),
      bookingService.createHold(tourist2Id.toString(), 'race-last-room-t2', buildPayload()),
      bookingService.createHold(tourist3Id.toString(), 'race-last-room-t3', buildPayload()),
    ]);

    const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
    const rejected = outcomes.filter((o) => o.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 2);

    // Every rejected call must fail cleanly with ConflictError (INSUFFICIENT_INVENTORY or WriteConflict rolled back cleanly)
    for (const rej of rejected) {
      const reason = (rej as PromiseRejectedResult).reason;
      assert.ok(reason instanceof ConflictError || reason?.code === 112 || reason?.errorLabels?.includes('TransientTransactionError'));
    }

    const invDocs = await RoomInventoryModel.find({ roomTypeId }).sort({ date: 1 }).exec();
    assert.equal(invDocs[0].availableUnits, 0);
    assert.equal(invDocs[1].availableUnits, 0);

    const activeHoldCount = await InventoryHoldModel.countDocuments({
      roomTypeId,
      status: HOLD_STATUSES.ACTIVE,
    });
    assert.equal(activeHoldCount, 1);
    assert.equal(await BookingModel.countDocuments({ roomTypeId }), 1);
  });

  it('2. Multi-night mid-stay inventory shortage rolls back day1 completely inside replica-set transaction', async () => {
    await RoomInventoryModel.create([
      {
        propertyId,
        roomTypeId,
        businessProfileId,
        date: parseUtcDateOnly(d1),
        totalUnits: 4,
        availableUnits: 4,
        blockedUnits: 0,
        maintenanceUnits: 0,
      },
      {
        propertyId,
        roomTypeId,
        businessProfileId,
        date: parseUtcDateOnly(d2),
        totalUnits: 4,
        availableUnits: 0, // sold out on night 2
        blockedUnits: 4,
        maintenanceUnits: 0,
      },
    ]);

    await assert.rejects(
      () =>
        bookingService.createHold(tourist1Id.toString(), 'rollback-mid-stay-001', buildPayload()),
      (err: any) => err instanceof ConflictError && err.code === 'INSUFFICIENT_INVENTORY'
    );

    const day1Inv = await RoomInventoryModel.findOne({
      roomTypeId,
      date: parseUtcDateOnly(d1),
    }).exec();
    assert.equal(day1Inv?.availableUnits, 4);
    assert.equal(await BookingModel.countDocuments({}), 0);
    assert.equal(await InventoryHoldModel.countDocuments({}), 0);
  });

  it('3. Concurrent identical Idempotency-Key requests create 1 hold and decrement inventory once; mismatched payload gets IDEMPOTENCY_KEY_CONFLICT', async () => {
    await RoomInventoryModel.create([
      {
        propertyId,
        roomTypeId,
        businessProfileId,
        date: parseUtcDateOnly(d1),
        totalUnits: 5,
        availableUnits: 5,
        blockedUnits: 0,
        maintenanceUnits: 0,
      },
      {
        propertyId,
        roomTypeId,
        businessProfileId,
        date: parseUtcDateOnly(d2),
        totalUnits: 5,
        availableUnits: 5,
        blockedUnits: 0,
        maintenanceUnits: 0,
      },
    ]);

    const sharedKey = 'concurrent-idem-key-001';
    const [r1, r2, r3] = await Promise.all([
      bookingService.createHold(tourist1Id.toString(), sharedKey, buildPayload()),
      bookingService.createHold(tourist1Id.toString(), sharedKey, buildPayload()),
      bookingService.createHold(tourist1Id.toString(), sharedKey, buildPayload()),
    ]);

    assert.equal(r1.response.hold.id, r2.response.hold.id);
    assert.equal(r2.response.hold.id, r3.response.hold.id);

    const day1Inv = await RoomInventoryModel.findOne({
      roomTypeId,
      date: parseUtcDateOnly(d1),
    }).exec();
    assert.equal(day1Inv?.availableUnits, 4);
    assert.equal(await InventoryHoldModel.countDocuments({}), 1);

    await assert.rejects(
      () =>
        bookingService.createHold(
          tourist1Id.toString(),
          sharedKey,
          buildPayload({ numberOfRooms: 2 })
        ),
      (err: any) => err instanceof ConflictError && err.code === 'IDEMPOTENCY_KEY_CONFLICT'
    );
  });

  it('4. Concurrent HoldExpiryService workers restore expired holds once and use IXSCAN expiry index (explain verified)', async () => {
    await RoomInventoryModel.create([
      {
        propertyId,
        roomTypeId,
        businessProfileId,
        date: parseUtcDateOnly(d1),
        totalUnits: 5,
        availableUnits: 5,
        blockedUnits: 0,
        maintenanceUnits: 0,
      },
      {
        propertyId,
        roomTypeId,
        businessProfileId,
        date: parseUtcDateOnly(d2),
        totalUnits: 5,
        availableUnits: 5,
        blockedUnits: 0,
        maintenanceUnits: 0,
      },
    ]);

    const { response } = await bookingService.createHold(
      tourist1Id.toString(),
      'expiry-worker-race-001',
      buildPayload({ numberOfRooms: 3, adults: 4, children: 0 })
    );

    const day1During = await RoomInventoryModel.findOne({
      roomTypeId,
      date: parseUtcDateOnly(d1),
    }).exec();
    assert.equal(day1During?.availableUnits, 2);

    const futureNow = new Date(Date.now() + 30 * 60 * 1000);

    // Explain query plan check for expiry worker batch scan
    const expiryExplain = await bookingRepo.explainExpiryScanQuery(futureNow);
    const expiryJson = JSON.stringify(expiryExplain);
    assert.match(expiryJson, /"stage":"IXSCAN"/);
    assert.match(expiryJson, /idx_holds_expiry_scan/);
    assert.doesNotMatch(expiryJson, /"stage":"COLLSCAN"/);

    // Run 3 concurrent expiry worker batches simultaneously
    const results = await Promise.all([
      expiryService.processExpiredHoldsBatch({ batchSize: 10, now: futureNow }),
      expiryService.processExpiredHoldsBatch({ batchSize: 10, now: futureNow }),
      expiryService.processExpiredHoldsBatch({ batchSize: 10, now: futureNow }),
    ]);

    const totalExpired = results.reduce((sum, r) => sum + r.expiredCount, 0);
    assert.equal(totalExpired, 1);

    const day1After = await RoomInventoryModel.findOne({
      roomTypeId,
      date: parseUtcDateOnly(d1),
    }).exec();
    const day2After = await RoomInventoryModel.findOne({
      roomTypeId,
      date: parseUtcDateOnly(d2),
    }).exec();
    assert.equal(day1After?.availableUnits, 5);
    assert.equal(day2After?.availableUnits, 5);

    const hold = await InventoryHoldModel.findById(response.hold.id).exec();
    const booking = await BookingModel.findById(response.booking.id).exec();
    assert.equal(hold?.status, HOLD_STATUSES.EXPIRED);
    assert.equal(booking?.status, BOOKING_STATUSES.EXPIRED);
  });
});
