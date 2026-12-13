/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  BUSINESS_TYPES,
  PROPERTY_FACILITIES,
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
  VERIFICATION_STATUSES,
} from '@keram/constants';
import { AccountModel } from '../src/modules/auth/account.model.js';
import { BusinessProfileModel } from '../src/modules/users/business-profile.model.js';
import { MediaModel } from '../src/modules/media/media.model.js';
import { AuditLogModel } from '../src/modules/audit/audit-log.model.js';
import { AuditLogService } from '../src/modules/audit/audit-log.service.js';
import { PropertyModel } from '../src/modules/properties/property.model.js';
import { PropertyRepository } from '../src/modules/properties/property.repository.js';
import { PropertyService } from '../src/modules/properties/property.service.js';
import { ConflictError } from '../src/shared/errors/index.js';
import type { IBusinessProfileDocument } from '../src/modules/users/business-profile.model.js';

const REPLICA_URI = process.env.MONGO_REPLICA_TEST_URL;

describe('Day 21: Properties MongoDB Replica-Set ACID & GeoJSON Explain Suite', () => {
  let repository: PropertyRepository;
  let service: PropertyService;
  let hotelOwnerAccountId: Types.ObjectId;
  let adminAccountId: Types.ObjectId;
  let businessProfileDoc: IBusinessProfileDocument;
  let coverMediaId: Types.ObjectId;

  const buildPayload = (overrides: Record<string, unknown> = {}) => ({
    name: 'Kumarakom Lakefront Heritage Villa',
    propertyType: PROPERTY_TYPES.VILLA,
    shortDescription: 'Traditional waterfront Kerala villa on Vembanad Lake.',
    description:
      'Authentic nalukettu architecture restored with sustainable woodwork right along Vembanad backwaters.',
    address: 'Kumarakom North Post, Vembanad Shore',
    district: 'Kottayam' as const,
    city: 'Kumarakom',
    state: 'Kerala',
    postalCode: '686563',
    location: {
      type: 'Point' as const,
      coordinates: [76.4301, 9.6175] as [number, number],
    },
    contactPhone: '+919847054321',
    contactEmail: 'stay@kumarakomvilla.example.com',
    website: 'https://kumarakomvilla.example.com',
    facilities: [PROPERTY_FACILITIES.WIFI, PROPERTY_FACILITIES.LAKE_VIEW],
    coverMediaId: coverMediaId.toString(),
    galleryMediaIds: [],
    ...overrides,
  });

  before(async () => {
    if (!REPLICA_URI) {
      throw new Error(
        'MONGO_REPLICA_TEST_URL is required to execute Day 21 MongoDB replica-set tests'
      );
    }

    await mongoose.connect(REPLICA_URI, {
      dbName: 'keram_day21_replica_test',
      serverSelectionTimeoutMS: 5000,
    });
    await Promise.all([
      AccountModel.createIndexes(),
      BusinessProfileModel.createIndexes(),
      MediaModel.createIndexes(),
      AuditLogModel.createIndexes(),
      PropertyModel.createIndexes(),
    ]);

    repository = new PropertyRepository();
    service = new PropertyService(repository, new AuditLogService());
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
    ]);

    hotelOwnerAccountId = new Types.ObjectId();
    adminAccountId = new Types.ObjectId();

    await AccountModel.create([
      {
        _id: hotelOwnerAccountId,
        email: 'hotel.owner.rs@example.com',
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyReplicaHashPropOwner',
        accountType: ACCOUNT_TYPES.BUSINESS,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
      {
        _id: adminAccountId,
        email: 'admin.rs@keram.gov.in',
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyReplicaHashPropAdmin',
        accountType: ACCOUNT_TYPES.ADMIN,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    ]);

    businessProfileDoc = await BusinessProfileModel.create({
      accountId: hotelOwnerAccountId,
      businessName: 'Kumarakom Heritage Hospitality',
      businessType: BUSINESS_TYPES.RESORT,
      contactNumber: '+919847054321',
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });

    coverMediaId = new Types.ObjectId();
    await MediaModel.create({
      _id: coverMediaId,
      uploaderId: hotelOwnerAccountId,
      entityType: 'PROPERTY',
      entityId: businessProfileDoc._id,
      storageProvider: 'TEST_STORAGE',
      storageKey: 'properties/test-cover-rs.jpg',
      url: 'https://cdn.keram.example.com/properties/rs-cover.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 120000,
    });
  });

  it('1. should commit Property + AuditLog atomically and roll back completely if AuditLog fails', async () => {
    const failingAuditService = {
      createLog: async () => {
        throw new Error('Simulated audit store failure inside replica-set transaction');
      },
    } as unknown as AuditLogService;

    const rollbackService = new PropertyService(repository, failingAuditService);

    await assert.rejects(
      () =>
        rollbackService.createProperty(
          hotelOwnerAccountId.toString(),
          businessProfileDoc,
          buildPayload()
        ),
      /Simulated audit store failure/i
    );

    // Entire Property document must roll back cleanly
    const propCount = await PropertyModel.countDocuments({});
    const auditCount = await AuditLogModel.countDocuments({});
    assert.equal(propCount, 0);
    assert.equal(auditCount, 0);
  });

  it('2. should resolve concurrent admin review attempts atomically via replica-set conditional update', async () => {
    const created = await service.createProperty(
      hotelOwnerAccountId.toString(),
      businessProfileDoc,
      buildPayload()
    );
    await service.submitPropertyForReview(
      hotelOwnerAccountId.toString(),
      businessProfileDoc,
      created.id
    );

    const outcomes = await Promise.allSettled([
      service.adminReviewProperty(adminAccountId.toString(), created.id, {
        action: 'APPROVE',
      }),
      service.adminReviewProperty(adminAccountId.toString(), created.id, {
        action: 'REJECT',
        reason: 'Concurrent moderation conflict simulation',
      }),
    ]);

    const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
    const rejected = outcomes.filter((o) => o.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.ok((rejected[0] as PromiseRejectedResult).reason instanceof ConflictError);

    const persisted = await PropertyModel.findById(created.id).exec();
    assert.ok(
      persisted?.status === PROPERTY_STATUSES.PUBLISHED ||
        persisted?.status === PROPERTY_STATUSES.REJECTED
    );
  });

  it('3. should execute $geoNear backed by 2dsphere index (explain GEO_NEAR_2DSPHERE) and hide suspended/unverified accounts', async () => {
    const kumarakomProp = await service.createProperty(
      hotelOwnerAccountId.toString(),
      businessProfileDoc,
      buildPayload()
    );
    await service.submitPropertyForReview(
      hotelOwnerAccountId.toString(),
      businessProfileDoc,
      kumarakomProp.id
    );
    await service.adminReviewProperty(adminAccountId.toString(), kumarakomProp.id, {
      action: 'APPROVE',
    });

    // Nearby DRAFT property should be excluded by $geoNear filter
    await service.createProperty(
      hotelOwnerAccountId.toString(),
      businessProfileDoc,
      buildPayload({ name: 'Draft Unsubmitted Cottage', location: { type: 'Point', coordinates: [76.431, 9.618] } })
    );

    // Distant published property (> 100 km away in Trivandrum) excluded by radius
    const farProp = await service.createProperty(
      hotelOwnerAccountId.toString(),
      businessProfileDoc,
      buildPayload({
        name: 'Varkala Cliff Boutique Hotel',
        district: 'Thiruvananthapuram',
        city: 'Varkala',
        postalCode: '695141',
        location: { type: 'Point', coordinates: [76.7066, 8.7379] },
      })
    );
    await service.submitPropertyForReview(
      hotelOwnerAccountId.toString(),
      businessProfileDoc,
      farProp.id
    );
    await service.adminReviewProperty(adminAccountId.toString(), farProp.id, {
      action: 'APPROVE',
    });

    // Explain verification on real MongoDB 2dsphere index
    const explainResult = await repository.explainNearbyQuery({
      latitude: 9.6175,
      longitude: 76.4301,
      radius: 25,
      page: 1,
      limit: 20,
    });
    const explainJson = JSON.stringify(explainResult);
    assert.match(explainJson, /GEO_NEAR_2DSPHERE/);
    assert.doesNotMatch(explainJson, /"stage":"COLLSCAN"/);

    // Active verified owner sees kumarakomProp within 25 km
    const activeNearby = await service.findNearbyPublicProperties({
      latitude: 9.618,
      longitude: 76.4305,
      radius: 25,
      page: 1,
      limit: 20,
    });
    assert.equal(activeNearby.items.length, 1);
    assert.equal(activeNearby.items[0].id, kumarakomProp.id);

    // Suspending business account immediately removes published property from nearby results
    await AccountModel.updateOne(
      { _id: hotelOwnerAccountId },
      { $set: { status: ACCOUNT_STATUSES.SUSPENDED } }
    );
    const suspendedNearby = await service.findNearbyPublicProperties({
      latitude: 9.618,
      longitude: 76.4305,
      radius: 25,
      page: 1,
      limit: 20,
    });
    assert.equal(suspendedNearby.items.length, 0);
  });
});
