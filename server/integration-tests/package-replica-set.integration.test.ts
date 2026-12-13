/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  AGENCY_CATEGORIES,
  BUSINESS_TYPES,
  DESTINATION_PUBLICATION_STATUSES,
  DESTINATION_VERIFICATION_STATUSES,
  PACKAGE_CATEGORIES,
  PACKAGE_PRICING_UNITS,
  PACKAGE_STATUSES,
  VERIFICATION_STATUSES,
} from '@keram/constants';
import { AccountModel } from '../src/modules/auth/account.model.js';
import { BusinessProfileModel } from '../src/modules/users/business-profile.model.js';
import { AgencyModel } from '../src/modules/agencies/agency.model.js';
import { DestinationModel } from '../src/modules/destinations/destination.model.js';
import { MediaModel } from '../src/modules/media/media.model.js';
import { AuditLogModel } from '../src/modules/audit/audit-log.model.js';
import { AuditLogService } from '../src/modules/audit/audit-log.service.js';
import { TravelPackageModel } from '../src/modules/packages/package.model.js';
import { PackageRepository } from '../src/modules/packages/package.repository.js';
import { PackageService } from '../src/modules/packages/package.service.js';
import { ConflictError } from '../src/shared/errors/index.js';
import type { IAgencyDocument } from '../src/modules/agencies/agency.types.js';

const REPLICA_URI = process.env.MONGO_REPLICA_TEST_URL;

describe('Day 20: Travel Packages MongoDB Replica-Set ACID & Index Explain Suite', () => {
  let repository: PackageRepository;
  let service: PackageService;
  let agencyOwnerAccountId: Types.ObjectId;
  let adminAccountId: Types.ObjectId;
  let agencyDoc: IAgencyDocument;
  let munnarDestId: Types.ObjectId;
  let coverMediaId: Types.ObjectId;

  const buildPayload = () => ({
    title: 'Periyar Bamboo Rafting & Tea Trails',
    shortDescription: 'Responsible eco-tour inside Periyar Tiger Reserve buffer and Munnar.',
    description:
      'Guided 2-day eco-tourism package led by local tribal guides in Thekkady and Munnar.',
    packageCategory: PACKAGE_CATEGORIES.WILDLIFE,
    tags: ['thekkady', 'wildlife', 'eco'],
    destinationIds: [munnarDestId.toString()],
    startLocation: 'Thekkady',
    endLocation: 'Munnar',
    itinerary: [
      {
        dayNumber: 1,
        title: 'Thekkady Bamboo Trail',
        description: 'Morning bamboo rafting and spice garden walk.',
        activities: ['Bamboo rafting', 'Spice plantation tour'],
        destinationId: munnarDestId.toString(),
      },
      {
        dayNumber: 2,
        title: 'Tea Highlands Departure',
        description: 'Early morning mist ridge walk and return.',
        activities: ['Nature walk'],
      },
    ],
    durationDays: 2,
    durationNights: 1,
    inclusions: ['Certified forest entry passes', '1 night eco lodge'],
    exclusions: ['Personal gear'],
    cancellationPolicy: '100% refund up to 5 days prior to trip start.',
    currency: 'INR' as const,
    basePrice: 9800,
    pricingUnit: PACKAGE_PRICING_UNITS.PER_PERSON,
    coverMediaId: coverMediaId.toString(),
    galleryMediaIds: [],
  });

  before(async () => {
    if (!REPLICA_URI) {
      throw new Error(
        'MONGO_REPLICA_TEST_URL is required to execute Day 20 MongoDB replica-set tests'
      );
    }

    await mongoose.connect(REPLICA_URI, {
      dbName: 'keram_day20_replica_test',
      serverSelectionTimeoutMS: 5000,
    });
    await Promise.all([
      AccountModel.createIndexes(),
      BusinessProfileModel.createIndexes(),
      AgencyModel.createIndexes(),
      DestinationModel.createIndexes(),
      MediaModel.createIndexes(),
      TravelPackageModel.createIndexes(),
      AuditLogModel.createIndexes(),
    ]);

    repository = new PackageRepository();
    service = new PackageService(repository, new AuditLogService());
  });

  after(async () => {
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([
      AccountModel.deleteMany({}),
      BusinessProfileModel.deleteMany({}),
      AgencyModel.deleteMany({}),
      DestinationModel.deleteMany({}),
      MediaModel.deleteMany({}),
      TravelPackageModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
    ]);

    agencyOwnerAccountId = new Types.ObjectId();
    adminAccountId = new Types.ObjectId();

    await AccountModel.create([
      {
        _id: agencyOwnerAccountId,
        email: 'pkg_rs_agency@keram.in',
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyReplicaHashAgency',
        accountType: ACCOUNT_TYPES.BUSINESS,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
      {
        _id: adminAccountId,
        email: 'pkg_rs_admin@keram.gov.in',
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyReplicaHashAdmin',
        accountType: ACCOUNT_TYPES.ADMIN,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    ]);

    const bp = await BusinessProfileModel.create({
      accountId: agencyOwnerAccountId,
      businessName: 'Periyar Eco Adventures',
      businessType: BUSINESS_TYPES.TRAVEL_AGENCY,
      contactNumber: '+919847011223',
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });

    agencyDoc = await AgencyModel.create({
      accountId: agencyOwnerAccountId,
      businessProfileId: bp._id,
      agencyName: 'Periyar Eco Adventures',
      registrationNumber: 'KL-DOT-PKG-RS-01',
      businessCategory: AGENCY_CATEGORIES.ECO_TOURISM,
      description: 'Authorized wildlife and eco package tour operator.',
      contactEmail: 'ops@periyareco.in',
      contactPhone: '+919847011223',
      address: 'Kumily Main Road',
      district: 'Idukki',
      state: 'Kerala',
      pincode: '685509',
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });

    const dest = await DestinationModel.create({
      name: 'Periyar Lake',
      slug: 'periyar-lake',
      description: 'Scenic wildlife reservoir surrounded by lush cardamom hills.',
      shortDescription: 'Wildlife lake in Periyar Reserve.',
      location: { type: 'Point', coordinates: [77.1752, 9.4622] },
      address: 'Thekkady, Kumily',
      district: 'Idukki',
      verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
      publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
      createdBy: adminAccountId,
      verifiedBy: adminAccountId,
      publishedAt: new Date(),
    });
    munnarDestId = dest._id as Types.ObjectId;

    const media = await MediaModel.create({
      uploaderId: agencyOwnerAccountId,
      entityType: 'TRAVEL_PACKAGE',
      entityId: agencyDoc._id,
      storageProvider: 'TEST_STORAGE',
      storageKey: 'packages/periyar-cover.jpg',
      url: 'https://cdn.keram.in/packages/periyar-cover.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 340000,
    });
    coverMediaId = media._id as Types.ObjectId;
  });

  it('1. should commit TravelPackage + AuditLog atomically and roll back completely if AuditLog fails', async () => {
    const failingAudit = new AuditLogService();
    failingAudit.createLog = async () => {
      throw new Error('Simulated audit log failure in replica set transaction');
    };
    const failingService = new PackageService(repository, failingAudit);

    await assert.rejects(
      failingService.createPackage(agencyOwnerAccountId.toString(), agencyDoc, buildPayload()),
      /Simulated audit log failure/
    );

    const remaining = await TravelPackageModel.countDocuments({}).exec();
    assert.equal(remaining, 0, 'Aborted transaction must leave zero orphan TravelPackage docs');

    const created = await service.createPackage(
      agencyOwnerAccountId.toString(),
      agencyDoc,
      buildPayload()
    );
    assert.equal(created.status, PACKAGE_STATUSES.DRAFT);
    assert.equal(await TravelPackageModel.countDocuments({}).exec(), 1);
    assert.equal(await AuditLogModel.countDocuments({ targetId: created.id }).exec(), 1);
  });

  it('2. should resolve concurrent admin review attempts atomically via replica-set conditional update', async () => {
    const pkg = await service.createPackage(
      agencyOwnerAccountId.toString(),
      agencyDoc,
      buildPayload()
    );
    await service.submitPackageForReview(agencyOwnerAccountId.toString(), agencyDoc, pkg.id);

    const [r1, r2] = await Promise.allSettled([
      service.adminReviewPackage(adminAccountId.toString(), pkg.id, { action: 'APPROVE' }),
      service.adminReviewPackage(adminAccountId.toString(), pkg.id, {
        action: 'REJECT',
        reason: 'Simultaneous moderator rejection',
      }),
    ]);

    const wins = [r1, r2].filter((r) => r.status === 'fulfilled');
    const losses = [r1, r2].filter((r) => r.status === 'rejected');
    assert.equal(wins.length, 1);
    assert.equal(losses.length, 1);
    assert.ok((losses[0] as PromiseRejectedResult).reason instanceof ConflictError);
  });

  it('3. should enforce public aggregation rules (account suspension hides published package) and utilize ESR IXSCAN indexes', async () => {
    const pkg = await service.createPackage(
      agencyOwnerAccountId.toString(),
      agencyDoc,
      buildPayload()
    );
    await service.submitPackageForReview(agencyOwnerAccountId.toString(), agencyDoc, pkg.id);
    await service.adminReviewPackage(adminAccountId.toString(), pkg.id, { action: 'APPROVE' });

    const publicBefore = await service.listPublicPackages({
      district: 'Idukki',
      packageCategory: PACKAGE_CATEGORIES.WILDLIFE,
      sortBy: 'newest',
    });
    assert.equal(publicBefore.items.length, 1);
    assert.equal(publicBefore.items[0].agency.agencyName, 'Periyar Eco Adventures');

    // Verify MongoDB uses IXSCAN (not COLLSCAN) for public category/district/price queries
    const explainResult = await repository.explainPublicQuery({
      district: 'Idukki',
      sortBy: 'newest',
    });
    const explainJson = JSON.stringify(explainResult);
    assert.equal(explainJson.includes('IXSCAN'), true, 'Expected IXSCAN on travelPackages query');
    assert.equal(explainJson.includes('COLLSCAN'), false, 'Query must avoid collection scan');

    // Suspending owning business account immediately hides package from public discovery
    await AccountModel.findByIdAndUpdate(agencyOwnerAccountId, {
      $set: { status: ACCOUNT_STATUSES.SUSPENDED },
    }).exec();

    const publicAfterSuspend = await service.listPublicPackages({ district: 'Idukki' });
    assert.equal(publicAfterSuspend.items.length, 0);
  });
});
