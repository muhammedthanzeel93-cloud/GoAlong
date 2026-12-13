/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  BUSINESS_TYPES,
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
  ROOM_CATEGORIES,
  ROOM_FACILITIES,
  ROOM_PRICING_UNITS,
  ROOM_SIZE_UNITS,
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
import { RoomRepository } from '../src/modules/rooms/room.repository.js';
import { InventoryRepository } from '../src/modules/rooms/inventory.repository.js';
import { RoomService } from '../src/modules/rooms/room.service.js';
import { InventoryService } from '../src/modules/rooms/inventory.service.js';
import {
  addDaysToIsoDate,
  getTodayInIST,
  parseUtcDateOnly,
} from '../src/modules/rooms/room-date.util.js';
import { ConflictError } from '../src/shared/errors/index.js';
import type { IBusinessProfileDocument } from '../src/modules/users/business-profile.model.js';

const REPLICA_URI = process.env.MONGO_REPLICA_TEST_URL;

describe('Day 22: Room Types & Inventory MongoDB Replica-Set ACID & Explain Suite', () => {
  let roomRepo: RoomRepository;
  let invRepo: InventoryRepository;
  let roomService: RoomService;
  let invService: InventoryService;

  let ownerAccountId: Types.ObjectId;
  let businessProfileDoc: IBusinessProfileDocument;
  let publishedPropertyId: Types.ObjectId;
  let coverMediaId: Types.ObjectId;

  const buildRoomPayload = () => ({
    name: 'Heritage Waterfront Pavilion',
    description:
      'Authentic Kerala waterfront pavilion crafted in teakwood with veranda facing Vembanad Lake.',
    roomCategory: ROOM_CATEGORIES.SUITE,
    maxAdults: 2,
    maxChildren: 2,
    maxOccupancy: 4,
    bedConfiguration: '1 King Bed + 2 Twin Daybeds',
    bedCount: 3,
    roomSize: 650,
    roomSizeUnit: ROOM_SIZE_UNITS.SQ_FT,
    facilities: [ROOM_FACILITIES.WIFI, ROOM_FACILITIES.AIR_CONDITIONING, ROOM_FACILITIES.MINIBAR],
    basePricePaise: 950000, // INR 9,500.00
    currency: 'INR' as const,
    pricingUnit: ROOM_PRICING_UNITS.PER_NIGHT,
    coverMediaId: coverMediaId.toString(),
    galleryMediaIds: [],
  });

  before(async () => {
    if (!REPLICA_URI) {
      throw new Error(
        'MONGO_REPLICA_TEST_URL is required to execute Day 22 MongoDB replica-set tests'
      );
    }

    await mongoose.connect(REPLICA_URI, {
      dbName: 'keram_day22_replica_test',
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
    ]);

    roomRepo = new RoomRepository();
    invRepo = new InventoryRepository(roomRepo);
    const audit = new AuditLogService();
    roomService = new RoomService(roomRepo, audit);
    invService = new InventoryService(invRepo, audit);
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
    ]);

    ownerAccountId = new Types.ObjectId();
    await AccountModel.create({
      _id: ownerAccountId,
      email: 'room.owner.rs@example.com',
      passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyReplicaHashRoomOwner',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });

    businessProfileDoc = await BusinessProfileModel.create({
      accountId: ownerAccountId,
      businessName: 'Vembanad Luxury Pavilion Resort',
      businessType: BUSINESS_TYPES.RESORT,
      contactNumber: '+919847099887',
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });

    coverMediaId = new Types.ObjectId();
    await MediaModel.create({
      _id: coverMediaId,
      uploaderId: ownerAccountId,
      entityType: 'ROOM_TYPE',
      storageProvider: 'TEST_STORAGE',
      entityId: businessProfileDoc._id,
      storageKey: 'rooms/test-rs-cover.jpg',
      url: 'https://cdn.keram.example.com/rooms/rs-pavilion.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 180000,
    });

    const prop = await PropertyModel.create({
      businessProfileId: businessProfileDoc._id,
      accountId: ownerAccountId,
      createdBy: ownerAccountId,
      updatedBy: ownerAccountId,
      name: 'Vembanad Luxury Pavilion Resort',
      slug: 'vembanad-luxury-pavilion-resort',
      propertyType: PROPERTY_TYPES.RESORT,
      shortDescription: 'Lakefront boutique resort overlooking Vembanad Lake.',
      description:
        'Full-service Kerala heritage backwater resort with 12 waterfront suites and Ayurvedic spa.',
      address: 'Kumarakom Jetty Road, Ward 3',
      district: 'Kottayam',
      city: 'Kumarakom',
      state: 'Kerala',
      postalCode: '686563',
      location: { type: 'Point', coordinates: [76.4301, 9.6175] },
      contactPhone: '+919847099887',
      contactEmail: 'reservations@vembanad.example.com',
      coverMediaId,
      status: PROPERTY_STATUSES.PUBLISHED,
      publishedAt: new Date(),
    });
    publishedPropertyId = prop._id;
  });

  it('1. should roll back entire multi-day maintenance block if any date violates availableUnits >= units', async () => {
    const room = await roomService.createRoomType(
      ownerAccountId.toString(),
      businessProfileDoc,
      publishedPropertyId.toString(),
      buildRoomPayload()
    );

    const today = getTodayInIST();
    const day1 = addDaysToIsoDate(today, 1);
    const day2 = addDaysToIsoDate(today, 2);

    // Day 1 has 5 available units, Day 2 only has 1 available unit
    await invService.upsertDateRangeInventory(
      ownerAccountId.toString(),
      businessProfileDoc,
      room.id,
      { startDate: day1, endDate: day1, totalUnits: 5 }
    );
    await invService.upsertDateRangeInventory(
      ownerAccountId.toString(),
      businessProfileDoc,
      room.id,
      { startDate: day2, endDate: day2, totalUnits: 1 }
    );

    // Attempting to block 3 units across [day1, day2] must fail on day2 and abort day1 atomically
    await assert.rejects(
      () =>
        invService.blockDates(ownerAccountId.toString(), businessProfileDoc, room.id, {
          startDate: day1,
          endDate: day2,
          units: 3,
          blockType: 'MAINTENANCE',
          reason: 'Plumbing upgrade across wing',
        }),
      ConflictError
    );

    const day1Doc = await RoomInventoryModel.findOne({
      roomTypeId: new Types.ObjectId(room.id),
      date: parseUtcDateOnly(day1),
    }).exec();
    assert.equal(day1Doc?.availableUnits, 5);
    assert.equal(day1Doc?.maintenanceUnits, 0);

    const blockAuditCount = await AuditLogModel.countDocuments({
      action: 'ROOM_MAINTENANCE_BLOCKED',
    });
    assert.equal(blockAuditCount, 0);
  });

  it('2. should resolve concurrent maintenance blocks atomically without producing negative inventory', async () => {
    const room = await roomService.createRoomType(
      ownerAccountId.toString(),
      businessProfileDoc,
      publishedPropertyId.toString(),
      buildRoomPayload()
    );

    const day1 = addDaysToIsoDate(getTodayInIST(), 3);
    await invService.upsertDateRangeInventory(
      ownerAccountId.toString(),
      businessProfileDoc,
      room.id,
      { startDate: day1, endDate: day1, totalUnits: 3 }
    );

    // Two simultaneous 2-unit blocks when only 3 units available: strictly 1 succeeds, 1 ConflictError
    const outcomes = await Promise.allSettled([
      invService.blockDates(ownerAccountId.toString(), businessProfileDoc, room.id, {
        startDate: day1,
        endDate: day1,
        units: 2,
        blockType: 'MAINTENANCE',
        reason: 'Concurrent block A',
      }),
      invService.blockDates(ownerAccountId.toString(), businessProfileDoc, room.id, {
        startDate: day1,
        endDate: day1,
        units: 2,
        blockType: 'MAINTENANCE',
        reason: 'Concurrent block B',
      }),
    ]);

    const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
    const rejected = outcomes.filter((o) => o.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.ok((rejected[0] as PromiseRejectedResult).reason instanceof ConflictError);

    const finalDoc = await RoomInventoryModel.findOne({
      roomTypeId: new Types.ObjectId(room.id),
      date: parseUtcDateOnly(day1),
    }).exec();
    assert.equal(finalDoc?.availableUnits, 1);
    assert.equal(finalDoc?.maintenanceUnits, 2);
    assert.ok(
      (finalDoc?.availableUnits ?? 0) +
        (finalDoc?.blockedUnits ?? 0) +
        (finalDoc?.maintenanceUnits ?? 0) <=
        (finalDoc?.totalUnits ?? 0)
    );
  });

  it('3. should verify IXSCAN (zero COLLSCAN / zero SORT) via explain() and hide availability when owner suspended', async () => {
    const room = await roomService.createRoomType(
      ownerAccountId.toString(),
      businessProfileDoc,
      publishedPropertyId.toString(),
      buildRoomPayload()
    );

    const today = getTodayInIST();
    const d1 = addDaysToIsoDate(today, 1);
    const d7 = addDaysToIsoDate(today, 7);

    await invService.upsertDateRangeInventory(
      ownerAccountId.toString(),
      businessProfileDoc,
      room.id,
      { startDate: d1, endDate: d7, totalUnits: 8, blockedUnits: 2, maintenanceUnits: 1 }
    );

    const roomExplain = await invRepo.explainInventoryRangeQuery(
      room.id,
      parseUtcDateOnly(d1),
      parseUtcDateOnly(d7)
    );
    const roomExplainJson = JSON.stringify(roomExplain);
    assert.match(roomExplainJson, /"stage":"IXSCAN"/);
    assert.match(roomExplainJson, /idx_inventory_room_date_unique/);
    assert.doesNotMatch(roomExplainJson, /"stage":"COLLSCAN"/);
    assert.doesNotMatch(roomExplainJson, /"stage":"SORT"/);

    const propExplain = await invRepo.explainPropertyInventoryAvailabilityQuery(
      publishedPropertyId.toString(),
      parseUtcDateOnly(d1),
      parseUtcDateOnly(d7)
    );
    const propExplainJson = JSON.stringify(propExplain);
    assert.match(propExplainJson, /"stage":"IXSCAN"/);
    assert.match(propExplainJson, /idx_inventory_property_date/);
    assert.doesNotMatch(propExplainJson, /"stage":"COLLSCAN"/);

    // Public availability returns safe 7-day breakdown with availableUnits = 5
    const avail = await invService.getPublicPropertyAvailability(publishedPropertyId.toString(), {
      startDate: d1,
      endDate: d7,
    });
    assert.equal(avail.rooms.length, 1);
    assert.equal(avail.rooms[0].dates.length, 7);
    assert.equal(avail.rooms[0].dates[0].availableUnits, 5);
    assert.equal((avail.rooms[0].dates[0] as any).totalUnits, undefined);

    // Suspending owner account immediately hides public availability
    await AccountModel.updateOne(
      { _id: ownerAccountId },
      { $set: { status: ACCOUNT_STATUSES.SUSPENDED } }
    );
    await assert.rejects(
      () =>
        invService.getPublicPropertyAvailability(publishedPropertyId.toString(), {
          startDate: d1,
          endDate: d7,
        }),
      /Property not found/
    );
  });
});
