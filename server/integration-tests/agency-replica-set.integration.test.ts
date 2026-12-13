/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  AGENCY_CATEGORIES,
  AGENCY_DOCUMENT_MIME_TYPES,
  AGENCY_DOCUMENT_TYPES,
  BUSINESS_TYPES,
  VERIFICATION_STATUSES,
} from '@keram/constants';
import { AccountModel } from '../src/modules/auth/account.model.js';
import { BusinessProfileModel } from '../src/modules/users/business-profile.model.js';
import { AuditLogModel } from '../src/modules/audit/audit-log.model.js';
import { AuditLogService } from '../src/modules/audit/audit-log.service.js';
import {
  AgencyModel,
  AgencyDocumentModel,
} from '../src/modules/agencies/agency.model.js';
import { AgencyRepository } from '../src/modules/agencies/agency.repository.js';
import { AgencyService } from '../src/modules/agencies/agency.service.js';
import { ConflictError } from '../src/shared/errors/index.js';

const REPLICA_URI = process.env.MONGO_REPLICA_TEST_URL;

describe('Day 19: Agency MongoDB Replica-Set ACID Transaction Integration Suite', () => {
  let service: AgencyService;
  let repository: AgencyRepository;
  let businessAccountId: Types.ObjectId;
  let businessProfileId: Types.ObjectId;
  let adminAccountId: Types.ObjectId;

  before(async () => {
    if (!REPLICA_URI) {
      throw new Error(
        'MONGO_REPLICA_TEST_URL is required to execute real MongoDB replica-set transaction integration tests'
      );
    }

    await mongoose.connect(REPLICA_URI, {
      dbName: 'keram_day19_replica_test',
      serverSelectionTimeoutMS: 5000,
    });

    await Promise.all([
      AccountModel.createIndexes(),
      BusinessProfileModel.createIndexes(),
      AgencyModel.createIndexes(),
      AgencyDocumentModel.createIndexes(),
      AuditLogModel.createIndexes(),
    ]);

    repository = new AgencyRepository();
    service = new AgencyService(repository, new AuditLogService());
  });

  after(async () => {
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([
      AccountModel.deleteMany({}),
      BusinessProfileModel.deleteMany({}),
      AgencyModel.deleteMany({}),
      AgencyDocumentModel.deleteMany({}),
      AuditLogModel.deleteMany({}),
    ]);

    businessAccountId = new Types.ObjectId();
    adminAccountId = new Types.ObjectId();

    await AccountModel.create([
      {
        _id: businessAccountId,
        email: 'replica_agency@keram.in',
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyReplicaTestHash123',
        accountType: ACCOUNT_TYPES.BUSINESS,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
      {
        _id: adminAccountId,
        email: 'replica_admin@keram.gov.in',
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyReplicaTestHash456',
        accountType: ACCOUNT_TYPES.ADMIN,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    ]);

    const profile = await BusinessProfileModel.create({
      accountId: businessAccountId,
      businessName: 'Kerala Heritage Voyages',
      businessType: BUSINESS_TYPES.TRAVEL_AGENCY,
      contactNumber: '+919847055667',
      verificationStatus: VERIFICATION_STATUSES.PENDING,
    });
    businessProfileId = profile._id as Types.ObjectId;
  });

  it('1. should commit Agency + AuditLog atomically and enforce unique constraints inside real replica set', async () => {
    const created = await service.registerAgency(businessAccountId.toString(), {
      agencyName: 'Kerala Heritage Voyages',
      registrationNumber: 'KL-DOT-RS-001',
      businessCategory: AGENCY_CATEGORIES.INBOUND,
      description: 'Inbound eco heritage travel agency serving Kochi and Kumarakom.',
      contactEmail: 'hello@keralavoyages.in',
      contactPhone: '+919847055667',
      address: 'Princess Street, Fort Kochi',
      district: 'Ernakulam',
      pincode: '682001',
    });

    const dbAgency = await AgencyModel.findById(created.id).exec();
    const dbAudit = await AuditLogModel.findOne({ targetId: created.id }).exec();
    assert.ok(dbAgency);
    assert.ok(dbAudit);
    assert.equal(dbAudit?.action, 'AGENCY_REGISTERED');

    await assert.rejects(
      service.registerAgency(businessAccountId.toString(), {
        agencyName: 'Duplicate Attempt',
        registrationNumber: 'KL-DOT-RS-002',
        businessCategory: AGENCY_CATEGORIES.INBOUND,
        description: 'Duplicate registration attempt should fail cleanly.',
        contactEmail: 'dup@keralavoyages.in',
        contactPhone: '+919847055667',
        address: 'Fort Kochi',
        district: 'Ernakulam',
        pincode: '682001',
      }),
      ConflictError
    );
  });

  it('2. should atomically abort entire transaction if AuditLog write fails mid-transaction', async () => {
    const failingAuditService = new AuditLogService();
    failingAuditService.createLog = async () => {
      throw new Error('Simulated mid-transaction audit persistence failure');
    };
    const faultyService = new AgencyService(repository, failingAuditService);

    await assert.rejects(
      faultyService.registerAgency(businessAccountId.toString(), {
        agencyName: 'Rollback Agency',
        registrationNumber: 'KL-DOT-RS-ABORT',
        businessCategory: AGENCY_CATEGORIES.DOMESTIC,
        description: 'Should be rolled back completely when transaction aborts.',
        contactEmail: 'abort@keralavoyages.in',
        contactPhone: '+919847055667',
        address: 'Marine Drive',
        district: 'Ernakulam',
        pincode: '682031',
      }),
      /Simulated mid-transaction audit persistence failure/
    );

    const remainingAgency = await AgencyModel.findOne({
      accountId: businessAccountId,
    }).exec();
    assert.equal(remainingAgency, null, 'Rolled back agency must NOT remain persisted');
  });

  it('3. should atomically synchronize Agency, BusinessProfile, and AuditLog during admin verification and resolve concurrent review race safely', async () => {
    const created = await service.registerAgency(businessAccountId.toString(), {
      agencyName: 'Concurrent Review Agency',
      registrationNumber: 'KL-DOT-RS-RACE',
      businessCategory: AGENCY_CATEGORIES.ECO_TOURISM,
      description: 'Testing conditional atomic updates across replica set transaction.',
      contactEmail: 'race@keralavoyages.in',
      contactPhone: '+919847055667',
      address: 'Kovalam Beach Road',
      district: 'Thiruvananthapuram',
      pincode: '695527',
    });

    await service.uploadAgencyDocument(businessAccountId.toString(), {
      documentType: AGENCY_DOCUMENT_TYPES.BUSINESS_REGISTRATION_CERTIFICATE,
      fileName: 'cert.pdf',
      mimeType: AGENCY_DOCUMENT_MIME_TYPES.PDF,
      fileSizeBytes: 12000,
      fileSignatureHex: '255044462d312e34',
    });

    const [r1, r2] = await Promise.allSettled([
      service.adminReviewAgency(adminAccountId.toString(), created.id, {
        status: VERIFICATION_STATUSES.VERIFIED,
        notes: 'Approved by Admin 1',
      }),
      service.adminReviewAgency(adminAccountId.toString(), created.id, {
        status: VERIFICATION_STATUSES.REJECTED,
        rejectionReason: 'Concurrent reject by Admin 2',
      }),
    ]);

    const wins = [r1, r2].filter((r) => r.status === 'fulfilled');
    const losses = [r1, r2].filter((r) => r.status === 'rejected');
    assert.equal(wins.length, 1);
    assert.equal(losses.length, 1);

    const winnerStatus = (wins[0] as PromiseFulfilledResult<any>).value.verificationStatus;
    const syncedProfile = await BusinessProfileModel.findById(businessProfileId).exec();
    const dbAgency = await AgencyModel.findById(created.id).exec();
    assert.equal(dbAgency?.verificationStatus, winnerStatus);
    assert.equal(syncedProfile?.verificationStatus, winnerStatus);
  });
});
