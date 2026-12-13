/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Types, type ClientSession } from 'mongoose';
import type { Request, Response } from 'express';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  ADMIN_LEVELS,
  ADMIN_PERMISSIONS,
  AGENCY_CATEGORIES,
  AGENCY_DOCUMENT_MIME_TYPES,
  AGENCY_DOCUMENT_TYPES,
  AGENCY_DOCUMENT_UPLOAD_STATUSES,
  BUSINESS_TYPES,
  MAX_AGENCY_DOCUMENT_SIZE_BYTES,
  VERIFICATION_STATUSES,
} from '@keram/constants';
import { AgencyModel, AgencyDocumentModel } from '../src/modules/agencies/agency.model.js';
import { AgencyRepository } from '../src/modules/agencies/agency.repository.js';
import { AgencyService } from '../src/modules/agencies/agency.service.js';
import {
  AdminListAgenciesQuerySchema,
  AdminReviewAgencySchema,
  AgencyIdParamSchema,
  CreateAgencySchema,
  DocumentIdParamSchema,
  UpdateAgencySchema,
  UploadAgencyDocumentSchema,
} from '../src/modules/agencies/agency.validation.js';
import { AuditLogRepository } from '../src/modules/audit/audit-log.repository.js';
import { AuditLogService } from '../src/modules/audit/audit-log.service.js';
import { createAuthMiddleware } from '../src/middlewares/auth.middleware.js';
import {
  createRequirePermission,
  createRequireVerifiedBusiness,
  requireAccountType,
  requireActiveAccount,
} from '../src/middlewares/authorization.middleware.js';
import { validateBody } from '../src/middlewares/validate.middleware.js';
import {
  runInReplicaSetTransaction,
  TransactionUnavailableError,
} from '../src/shared/utils/transaction.util.js';
import { generateAccessToken } from '../src/shared/utils/jwt.util.js';
import { TestStorageAdapter } from '../src/shared/storage/test-storage.adapter.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  UnprocessableEntityError,
  ValidationError,
} from '../src/shared/errors/index.js';
import { AuthRepository } from '../src/modules/auth/auth.repository.js';
import type { CreateAuditLogDTO, IAuditLogDocument } from '../src/modules/audit/audit-log.types.js';
import type {
  IAgencyDocument,
  IAgencyVerificationDocument,
} from '../src/modules/agencies/agency.types.js';

const PDF_SIGNATURE_HEX = '255044462d312e340a'; // %PDF-1.4\n
const PNG_SIGNATURE_HEX = '89504e470d0a1a0a0000000d49484452';
const JPEG_SIGNATURE_HEX = 'ffd8ffe000104a464946';
const WEBP_SIGNATURE_HEX = '524946462400000057454250'; // RIFF....WEBP
const EXE_SIGNATURE_HEX = '4d5a900003000000'; // MZ (PE executable)

function cloneData<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return new Date(value.getTime()) as unknown as T;
  if (value instanceof Types.ObjectId) return new Types.ObjectId(value.toString()) as unknown as T;
  if (Array.isArray(value)) return value.map((item) => cloneData(item)) as unknown as T;
  const copy: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    copy[k] = cloneData(v);
  }
  return copy as T;
}

describe('Day 19: Business Accounts, Agency Registration & Verification Test Suite', () => {
  let accounts: Map<string, any>;
  let businessProfiles: Map<string, any>;
  let adminProfiles: Map<string, any>;
  let agencies: Map<string, any>;
  let agencyDocs: Map<string, any>;
  let mediaAssets: Map<string, any>;
  let auditLogs: any[];

  const travelBusinessAccountId = new Types.ObjectId().toString();
  const travelBusinessAccount2Id = new Types.ObjectId().toString();
  const hotelBusinessAccountId = new Types.ObjectId().toString();
  const suspendedBusinessAccountId = new Types.ObjectId().toString();
  const touristAccountId = new Types.ObjectId().toString();
  const verifyAdminId = new Types.ObjectId().toString();
  const readOnlyAdminId = new Types.ObjectId().toString();
  const auditOnlyAdminId = new Types.ObjectId().toString();

  class MockAuthRepo extends AuthRepository {
    public override async findAccountById(id: string | Types.ObjectId) {
      return accounts.get(id.toString()) || null;
    }
  }

  class MockAuditLogRepository extends AuditLogRepository {
    public override async createLog(
      dto: CreateAuditLogDTO,
      _session?: ClientSession
    ): Promise<IAuditLogDocument> {
      const log = {
        _id: new Types.ObjectId(),
        adminAccountId: new Types.ObjectId(dto.adminAccountId.toString()),
        targetAccountId: new Types.ObjectId(dto.targetAccountId.toString()),
        targetEntity: dto.targetEntity,
        targetId: dto.targetId ? new Types.ObjectId(dto.targetId.toString()) : undefined,
        action: dto.action,
        reason: dto.reason,
        metadata: dto.metadata || {},
        createdAt: new Date(),
      };
      auditLogs.push(log);
      return log as unknown as IAuditLogDocument;
    }
  }

  class MockAgencyRepository extends AgencyRepository {
    public override async runTransaction<T>(
      operation: (session: ClientSession) => Promise<T>
    ): Promise<T> {
      // Snapshot state to accurately simulate ACID rollback if operation throws
      const agenciesSnap = new Map(
        Array.from(agencies.entries()).map(([k, v]) => [k, cloneData(v)])
      );
      const profilesSnap = new Map(
        Array.from(businessProfiles.entries()).map(([k, v]) => [k, cloneData(v)])
      );
      const docsSnap = new Map(
        Array.from(agencyDocs.entries()).map(([k, v]) => [k, cloneData(v)])
      );
      const auditLen = auditLogs.length;

      const fakeSession = {
        id: 'mock-rs-session',
        inTransaction: () => true,
      } as unknown as ClientSession;

      try {
        return await operation(fakeSession);
      } catch (err) {
        agencies = agenciesSnap;
        businessProfiles = profilesSnap;
        agencyDocs = docsSnap;
        auditLogs.length = auditLen;
        throw err;
      }
    }

    public override async findBusinessProfileByAccountId(accountId: string) {
      for (const p of businessProfiles.values()) {
        if (p.accountId.toString() === accountId.toString()) return p;
      }
      return null;
    }

    public override async findBusinessProfileById(id: string | Types.ObjectId) {
      return businessProfiles.get(id.toString()) || null;
    }

    public override async findLogoMediaById(mediaId: string) {
      return mediaAssets.get(mediaId.toString()) || null;
    }

    public override async findAgencyByAccountId(accountId: string) {
      for (const a of agencies.values()) {
        if (a.accountId.toString() === accountId.toString()) return cloneData(a);
      }
      return null;
    }

    public override async findAgencyById(agencyId: string) {
      const a = agencies.get(agencyId.toString());
      return a ? cloneData(a) : null;
    }

    public override async findAgencyByRegistrationNumber(
      regNo: string,
      excludeAgencyId?: string
    ) {
      const normalized = regNo.trim().toUpperCase();
      for (const a of agencies.values()) {
        if (
          a.registrationNumber === normalized &&
          (!excludeAgencyId || a._id.toString() !== excludeAgencyId.toString())
        ) {
          return a;
        }
      }
      return null;
    }

    public override async createAgency(
      data: Partial<IAgencyDocument>,
      _session: ClientSession
    ): Promise<IAgencyDocument> {
      for (const a of agencies.values()) {
        if (a.accountId.toString() === data.accountId?.toString()) {
          const err = new Error('E11000 duplicate key accountId') as any;
          err.code = 11000;
          err.keyPattern = { accountId: 1 };
          throw err;
        }
        if (a.registrationNumber === data.registrationNumber) {
          const err = new Error('E11000 duplicate key registrationNumber') as any;
          err.code = 11000;
          err.keyPattern = { registrationNumber: 1 };
          throw err;
        }
      }
      const now = new Date();
      const doc = {
        _id: new Types.ObjectId(),
        ...data,
        documentsCount: data.documentsCount ?? 0,
        createdAt: now,
        updatedAt: now,
      };
      agencies.set(doc._id.toString(), doc);
      return doc as unknown as IAgencyDocument;
    }

    public override async updateAgencyByAccount(
      agencyId: string,
      accountId: string,
      updates: Partial<IAgencyDocument>,
      _session: ClientSession
    ): Promise<IAgencyDocument | null> {
      const existing = agencies.get(agencyId.toString());
      if (!existing || existing.accountId.toString() !== accountId.toString()) return null;
      if (updates.registrationNumber) {
        for (const a of agencies.values()) {
          if (
            a._id.toString() !== agencyId &&
            a.registrationNumber === updates.registrationNumber
          ) {
            const err = new Error('E11000 duplicate registrationNumber') as any;
            err.code = 11000;
            throw err;
          }
        }
      }
      Object.assign(existing, updates, { updatedAt: new Date() });
      return existing as unknown as IAgencyDocument;
    }

    public override async conditionalUpdateVerification(
      agencyId: string,
      expectedCurrentStatus: any,
      updates: any,
      _session: ClientSession
    ): Promise<IAgencyDocument | null> {
      const existing = agencies.get(agencyId.toString());
      if (!existing || existing.verificationStatus !== expectedCurrentStatus) {
        return null;
      }
      Object.assign(existing, updates, { updatedAt: new Date() });
      return existing as unknown as IAgencyDocument;
    }

    public override async syncBusinessProfileVerification(
      businessProfileId: string | Types.ObjectId,
      updates: any,
      _session: ClientSession
    ) {
      const profile = businessProfiles.get(businessProfileId.toString());
      if (!profile) return null;
      profile.verificationStatus = updates.verificationStatus;
      profile.verifiedAt =
        updates.verificationStatus === VERIFICATION_STATUSES.VERIFIED
          ? updates.verifiedAt
          : null;
      profile.reviewedAt = updates.reviewedAt;
      profile.reviewedBy = updates.reviewedBy;
      profile.rejectionReason = updates.rejectionReason;
      profile.updatedAt = new Date();
      return profile;
    }

    public override async createAgencyDocument(
      data: Partial<IAgencyVerificationDocument>,
      _session: ClientSession
    ): Promise<IAgencyVerificationDocument> {
      const now = new Date();
      const doc = {
        _id: new Types.ObjectId(),
        ...data,
        createdAt: now,
        updatedAt: now,
      };
      agencyDocs.set(doc._id.toString(), doc);
      return doc as unknown as IAgencyVerificationDocument;
    }

    public override async findDocumentsByAgencyId(agencyId: string) {
      return Array.from(agencyDocs.values())
        .filter((d) => d.agencyId.toString() === agencyId.toString())
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }

    public override async findDocumentByIdAndAccount(documentId: string, accountId: string) {
      const d = agencyDocs.get(documentId.toString());
      if (!d || d.accountId.toString() !== accountId.toString()) return null;
      return d;
    }

    public override async deleteDocumentByIdAndAccount(
      documentId: string,
      accountId: string,
      _session: ClientSession
    ) {
      const d = agencyDocs.get(documentId.toString());
      if (!d || d.accountId.toString() !== accountId.toString()) return null;
      agencyDocs.delete(documentId.toString());
      return d;
    }

    public override async adjustDocumentsCount(
      agencyId: string | Types.ObjectId,
      delta: 1 | -1,
      _session: ClientSession
    ) {
      const ag = agencies.get(agencyId.toString());
      if (!ag) return;
      if (delta > 0) ag.documentsCount = (ag.documentsCount || 0) + 1;
      else if ((ag.documentsCount || 0) > 0) ag.documentsCount -= 1;
    }

    public override async listAgencies(
      filter: any,
      sort: Record<string, 1 | -1>,
      skip: number,
      limit: number
    ) {
      let items = Array.from(agencies.values());
      if (filter.verificationStatus) {
        items = items.filter((a) => a.verificationStatus === filter.verificationStatus);
      }
      if (filter.district) {
        items = items.filter((a) => a.district === filter.district);
      }
      if (filter.businessCategory) {
        items = items.filter((a) => a.businessCategory === filter.businessCategory);
      }
      if (filter.$or) {
        items = items.filter((a) =>
          filter.$or.some((cond: any) => {
            if (cond.agencyName?.$regex) {
              return new RegExp(cond.agencyName.$regex, 'i').test(a.agencyName);
            }
            if (cond.registrationNumber?.$regex) {
              return new RegExp(cond.registrationNumber.$regex, 'i').test(a.registrationNumber);
            }
            return false;
          })
        );
      }
      const sortKey = Object.keys(sort)[0] || 'createdAt';
      const sortDir = sort[sortKey] || -1;
      items.sort((a, b) => {
        const va = a[sortKey];
        const vb = b[sortKey];
        if (va instanceof Date && vb instanceof Date) {
          return sortDir === 1 ? va.getTime() - vb.getTime() : vb.getTime() - va.getTime();
        }
        return sortDir === 1
          ? String(va).localeCompare(String(vb))
          : String(vb).localeCompare(String(va));
      });
      return items.slice(skip, skip + limit);
    }

    public override async countAgencies(filter: any) {
      const all = await this.listAgencies(filter, { createdAt: -1 }, 0, 10000);
      return all.length;
    }
  }

  let repo: MockAgencyRepository;
  let auditService: AuditLogService;
  let agencyService: AgencyService;
  let authMiddleware: ReturnType<typeof createAuthMiddleware>;
  let verifiedBusinessMiddleware: ReturnType<typeof createRequireVerifiedBusiness>;

  const validAgencyPayload = {
    agencyName: 'Backwater Odyssey Kerala',
    registrationNumber: 'KL-DOT-2026-8841',
    businessCategory: AGENCY_CATEGORIES.ECO_TOURISM,
    description: 'Certified Responsible Tourism operator organizing guided tours across Alappuzha and Kumarakom.',
    contactEmail: 'ops@backwaterodyssey.in',
    contactPhone: '+919847011223',
    website: 'https://backwaterodyssey.in',
    address: 'Jetty Road, Finishing Point',
    district: 'Alappuzha' as const,
    state: 'Kerala',
    pincode: '688013',
  };

  const permissionMiddleware = (permission: any) =>
    createRequirePermission(permission, async (accountId) => {
      return adminProfiles.get(accountId.toString()) || null;
    });

  beforeEach(() => {
    accounts = new Map();
    businessProfiles = new Map();
    adminProfiles = new Map();
    agencies = new Map();
    agencyDocs = new Map();
    mediaAssets = new Map();
    auditLogs = [];

    accounts.set(travelBusinessAccountId, {
      _id: new Types.ObjectId(travelBusinessAccountId),
      email: 'agency1@keram.in',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    const bp1Id = new Types.ObjectId().toString();
    businessProfiles.set(bp1Id, {
      _id: new Types.ObjectId(bp1Id),
      accountId: new Types.ObjectId(travelBusinessAccountId),
      businessName: 'Backwater Odyssey',
      businessType: BUSINESS_TYPES.TRAVEL_AGENCY,
      contactNumber: '+919847011223',
      verificationStatus: VERIFICATION_STATUSES.PENDING,
    });

    accounts.set(travelBusinessAccount2Id, {
      _id: new Types.ObjectId(travelBusinessAccount2Id),
      email: 'agency2@keram.in',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    const bp2Id = new Types.ObjectId().toString();
    businessProfiles.set(bp2Id, {
      _id: new Types.ObjectId(bp2Id),
      accountId: new Types.ObjectId(travelBusinessAccount2Id),
      businessName: 'Malabar Expeditions',
      businessType: BUSINESS_TYPES.TRAVEL_AGENCY,
      contactNumber: '+919847099887',
      verificationStatus: VERIFICATION_STATUSES.PENDING,
    });

    accounts.set(hotelBusinessAccountId, {
      _id: new Types.ObjectId(hotelBusinessAccountId),
      email: 'hotel1@keram.in',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    const bpHotelId = new Types.ObjectId().toString();
    businessProfiles.set(bpHotelId, {
      _id: new Types.ObjectId(bpHotelId),
      accountId: new Types.ObjectId(hotelBusinessAccountId),
      businessName: 'Munnar Hill Resort',
      businessType: BUSINESS_TYPES.HOTEL,
      contactNumber: '+919847044556',
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });

    accounts.set(suspendedBusinessAccountId, {
      _id: new Types.ObjectId(suspendedBusinessAccountId),
      email: 'suspended@keram.in',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.SUSPENDED,
    });

    accounts.set(touristAccountId, {
      _id: new Types.ObjectId(touristAccountId),
      email: 'tourist@keram.in',
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.ACTIVE,
    });

    accounts.set(verifyAdminId, {
      _id: new Types.ObjectId(verifyAdminId),
      email: 'verifier@keram.gov.in',
      accountType: ACCOUNT_TYPES.ADMIN,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    adminProfiles.set(verifyAdminId, {
      _id: new Types.ObjectId(),
      accountId: new Types.ObjectId(verifyAdminId),
      displayName: 'District Verifier',
      adminLevel: ADMIN_LEVELS.DISTRICT_ADMIN,
      permissions: [ADMIN_PERMISSIONS.VIEW_AGENCIES, ADMIN_PERMISSIONS.VERIFY_AGENCIES],
    });

    accounts.set(readOnlyAdminId, {
      _id: new Types.ObjectId(readOnlyAdminId),
      email: 'viewer@keram.gov.in',
      accountType: ACCOUNT_TYPES.ADMIN,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    adminProfiles.set(readOnlyAdminId, {
      _id: new Types.ObjectId(),
      accountId: new Types.ObjectId(readOnlyAdminId),
      displayName: 'Read-Only Auditor',
      adminLevel: ADMIN_LEVELS.SUPPORT_ADMIN,
      permissions: [ADMIN_PERMISSIONS.VIEW_AGENCIES],
    });

    accounts.set(auditOnlyAdminId, {
      _id: new Types.ObjectId(auditOnlyAdminId),
      email: 'other_admin@keram.gov.in',
      accountType: ACCOUNT_TYPES.ADMIN,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    adminProfiles.set(auditOnlyAdminId, {
      _id: new Types.ObjectId(),
      accountId: new Types.ObjectId(auditOnlyAdminId),
      displayName: 'Audit Admin',
      adminLevel: ADMIN_LEVELS.SUPPORT_ADMIN,
      permissions: [ADMIN_PERMISSIONS.VIEW_AUDIT_LOGS],
    });

    repo = new MockAgencyRepository();
    auditService = new AuditLogService(new MockAuditLogRepository());
    agencyService = new AgencyService(repo, auditService);
    authMiddleware = createAuthMiddleware(new MockAuthRepo());
    verifiedBusinessMiddleware = createRequireVerifiedBusiness(async (accId) =>
      repo.findBusinessProfileByAccountId(accId)
    );
  });

  // --- SECTION A: Business Agency Registration ---

  it('1. should allow eligible TRAVEL_AGENCY business to register an agency with PENDING status and audit log', async () => {
    const created = await agencyService.registerAgency(travelBusinessAccountId, validAgencyPayload);

    assert.equal(created.accountId, travelBusinessAccountId);
    assert.equal(created.agencyName, validAgencyPayload.agencyName);
    assert.equal(created.registrationNumber, 'KL-DOT-2026-8841');
    assert.equal(created.verificationStatus, VERIFICATION_STATUSES.PENDING);
    assert.equal(created.verifiedAt, null);
    assert.equal(created.reviewedBy, null);
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'AGENCY_REGISTERED');
    assert.equal(auditLogs[0].targetEntity, 'AGENCY');
  });

  it('2. should prevent duplicate agency registration for the same business account (409 Conflict)', async () => {
    await agencyService.registerAgency(travelBusinessAccountId, validAgencyPayload);

    await assert.rejects(
      agencyService.registerAgency(travelBusinessAccountId, {
        ...validAgencyPayload,
        registrationNumber: 'KL-DOT-2026-9999',
      }),
      ConflictError
    );
  });

  it('3. should prevent duplicate official registration number across different agencies (409 Conflict)', async () => {
    await agencyService.registerAgency(travelBusinessAccountId, validAgencyPayload);

    await assert.rejects(
      agencyService.registerAgency(travelBusinessAccount2Id, {
        ...validAgencyPayload,
        agencyName: 'Copycat Tours',
        registrationNumber: 'kl-dot-2026-8841', // case-insensitive normalized collision
      }),
      ConflictError
    );
  });

  it('4. should reject non-TRAVEL_AGENCY business account (e.g. HOTEL) from agency registration with 403 Forbidden', async () => {
    await assert.rejects(
      agencyService.registerAgency(hotelBusinessAccountId, validAgencyPayload),
      ForbiddenError
    );
  });

  it('5. should reject unauthenticated request to agency endpoints with 401 Unauthorized', async () => {
    const req = { headers: {} } as Request;
    let caught: unknown;
    await authMiddleware(req, {} as Response, (err) => {
      caught = err;
    });
    assert.ok(caught instanceof UnauthorizedError);
  });

  it('6. should reject suspended business account via authenticate & requireActiveAccount with 403 Forbidden', async () => {
    const token = generateAccessToken({
      accountId: suspendedBusinessAccountId,
      accountType: ACCOUNT_TYPES.BUSINESS,
    });

    const req = { headers: { authorization: `Bearer ${token}` } } as Request;
    let errAuth: unknown;
    await authMiddleware(req, {} as Response, (err) => {
      errAuth = err;
    });
    assert.ok(errAuth instanceof ForbiddenError);

    let errActive: unknown;
    const reqSuspended = {
      user: {
        id: suspendedBusinessAccountId,
        email: 'suspended@keram.in',
        accountType: ACCOUNT_TYPES.BUSINESS,
        status: ACCOUNT_STATUSES.SUSPENDED,
      },
    } as Request;
    requireActiveAccount(reqSuspended, {} as Response, (err) => {
      errActive = err;
    });
    assert.ok(errActive instanceof ForbiddenError);
  });

  it('7. should reject invalid fields, accountId spoofing, and verificationStatus injection via Zod .strict()', () => {
    const spoofedAccount = CreateAgencySchema.safeParse({
      ...validAgencyPayload,
      accountId: new Types.ObjectId().toString(),
    });
    assert.equal(spoofedAccount.success, false);

    const spoofedStatus = CreateAgencySchema.safeParse({
      ...validAgencyPayload,
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });
    assert.equal(spoofedStatus.success, false);

    const badDistrict = CreateAgencySchema.safeParse({
      ...validAgencyPayload,
      district: 'Mumbai',
    });
    assert.equal(badDistrict.success, false);

    let middlewareErr: unknown;
    validateBody(CreateAgencySchema)(
      { body: { ...validAgencyPayload, accountId: travelBusinessAccount2Id } } as Request,
      {} as Response,
      (err) => {
        middlewareErr = err;
      }
    );
    assert.ok(middlewareErr instanceof ValidationError);
  });

  // --- SECTION B: Profile Security ---

  it('8. should allow business owner to read and update its own agency profile', async () => {
    await agencyService.registerAgency(travelBusinessAccountId, validAgencyPayload);
    const own = await agencyService.getOwnAgency(travelBusinessAccountId);
    assert.equal(own.agency.agencyName, validAgencyPayload.agencyName);

    const updated = await agencyService.updateOwnAgency(travelBusinessAccountId, {
      agencyName: 'Backwater Odyssey Luxury Eco Tours',
      pincode: '688001',
    });
    assert.equal(updated.agencyName, 'Backwater Odyssey Luxury Eco Tours');
    assert.equal(updated.pincode, '688001');
    assert.equal(updated.verificationStatus, VERIFICATION_STATUSES.PENDING);
    assert.equal(auditLogs.some((l) => l.action === 'AGENCY_UPDATED'), true);
  });

  it('9. should block business from accessing or modifying another business agency', async () => {
    await agencyService.registerAgency(travelBusinessAccountId, validAgencyPayload);

    // Business 2 has no agency of its own -> NotFoundError; never resolves Business 1's agency
    await assert.rejects(agencyService.getOwnAgency(travelBusinessAccount2Id), NotFoundError);
    await assert.rejects(
      agencyService.updateOwnAgency(travelBusinessAccount2Id, { agencyName: 'Hijacked Name' }),
      NotFoundError
    );

    const b1Agency = await agencyService.getOwnAgency(travelBusinessAccountId);
    assert.equal(b1Agency.agency.agencyName, validAgencyPayload.agencyName);
  });

  it('10. should prevent business from modifying verificationStatus or accountId during update', async () => {
    const parseRes = UpdateAgencySchema.safeParse({
      agencyName: 'Updated Name',
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });
    assert.equal(parseRes.success, false);

    await agencyService.registerAgency(travelBusinessAccountId, validAgencyPayload);
    // Even if runtime object tries to sneak protected properties past schema, service strips them
    const updated = await agencyService.updateOwnAgency(travelBusinessAccountId, {
      agencyName: 'Updated Safe Name',
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
      accountId: travelBusinessAccount2Id,
    } as any);

    assert.equal(updated.verificationStatus, VERIFICATION_STATUSES.PENDING);
    assert.equal(updated.accountId, travelBusinessAccountId);
  });

  it('11. should enforce AgencySchema unique indexes and reject Tourist accounts with 403 Forbidden', () => {
    const indexes = AgencyModel.schema.indexes();
    const accountIdx = indexes.find(([fields]) => fields.accountId === 1);
    const regNoIdx = indexes.find(([fields]) => fields.registrationNumber === 1);
    assert.equal(accountIdx?.[1]?.unique, true);
    assert.equal(regNoIdx?.[1]?.unique, true);

    let err: unknown;
    requireAccountType(ACCOUNT_TYPES.BUSINESS)(
      {
        user: {
          id: touristAccountId,
          email: 'tourist@keram.in',
          accountType: ACCOUNT_TYPES.TOURIST,
          status: ACCOUNT_STATUSES.ACTIVE,
        },
      } as Request,
      {} as Response,
      (e) => {
        err = e;
      }
    );
    assert.ok(err instanceof ForbiddenError);
  });

  // --- SECTION C: Document Security ---

  it('12. should register valid document metadata with real magic bytes and NOT pretend upload completed without storage adapter', async () => {
    await agencyService.registerAgency(travelBusinessAccountId, validAgencyPayload);

    const doc = await agencyService.uploadAgencyDocument(travelBusinessAccountId, {
      documentType: AGENCY_DOCUMENT_TYPES.BUSINESS_REGISTRATION_CERTIFICATE,
      fileName: 'kerala_registration_cert.pdf',
      mimeType: AGENCY_DOCUMENT_MIME_TYPES.PDF,
      fileSizeBytes: 245760,
      fileSignatureHex: PDF_SIGNATURE_HEX,
    });

    assert.equal(doc.documentType, AGENCY_DOCUMENT_TYPES.BUSINESS_REGISTRATION_CERTIFICATE);
    assert.equal(doc.mimeType, AGENCY_DOCUMENT_MIME_TYPES.PDF);
    assert.equal(doc.uploadStatus, AGENCY_DOCUMENT_UPLOAD_STATUSES.METADATA_REGISTERED);
    assert.equal((doc as any).storageKey, undefined);
    assert.equal((doc as any).storageProvider, undefined);

    // Must NOT auto-verify agency upon document submission
    const own = await agencyService.getOwnAgency(travelBusinessAccountId);
    assert.equal(own.agency.verificationStatus, VERIFICATION_STATUSES.PENDING);
    assert.equal(own.agency.documentsCount, 1);
    assert.equal(own.documents.length, 1);
  });

  it('13. should reject invalid MIME types (e.g. text/html, image/svg+xml) and external URLs via Zod', () => {
    const svgCheck = UploadAgencyDocumentSchema.safeParse({
      documentType: AGENCY_DOCUMENT_TYPES.OTHER_SUPPORTING_DOCUMENT,
      fileName: 'malicious.svg',
      mimeType: 'image/svg+xml',
      fileSizeBytes: 1024,
      fileHeaderBase64: Buffer.from('<svg></svg>').toString('base64'),
    });
    assert.equal(svgCheck.success, false);

    const externalUrlCheck = UploadAgencyDocumentSchema.safeParse({
      documentType: AGENCY_DOCUMENT_TYPES.GST_CERTIFICATE,
      fileName: 'gst.pdf',
      mimeType: AGENCY_DOCUMENT_MIME_TYPES.PDF,
      fileSizeBytes: 2048,
      fileSignatureHex: PDF_SIGNATURE_HEX,
      url: 'https://evil-attacker.com/fake.pdf',
    });
    assert.equal(externalUrlCheck.success, false);

    const storageKeyTamper = UploadAgencyDocumentSchema.safeParse({
      documentType: AGENCY_DOCUMENT_TYPES.GST_CERTIFICATE,
      fileName: 'gst.pdf',
      mimeType: AGENCY_DOCUMENT_MIME_TYPES.PDF,
      fileSizeBytes: 2048,
      fileSignatureHex: PDF_SIGNATURE_HEX,
      storageKey: 'private/agencies/other/hacked.pdf',
    });
    assert.equal(storageKeyTamper.success, false);
  });

  it('14. should reject oversized documents exceeding 5MB limit', async () => {
    await agencyService.registerAgency(travelBusinessAccountId, validAgencyPayload);

    const zodRes = UploadAgencyDocumentSchema.safeParse({
      documentType: AGENCY_DOCUMENT_TYPES.TOURISM_DEPARTMENT_REGISTRATION,
      fileName: 'huge_scan.pdf',
      mimeType: AGENCY_DOCUMENT_MIME_TYPES.PDF,
      fileSizeBytes: MAX_AGENCY_DOCUMENT_SIZE_BYTES + 1,
      fileSignatureHex: PDF_SIGNATURE_HEX,
    });
    assert.equal(zodRes.success, false);

    await assert.rejects(
      agencyService.uploadAgencyDocument(travelBusinessAccountId, {
        documentType: AGENCY_DOCUMENT_TYPES.TOURISM_DEPARTMENT_REGISTRATION,
        fileName: 'huge_scan.pdf',
        mimeType: AGENCY_DOCUMENT_MIME_TYPES.PDF,
        fileSizeBytes: MAX_AGENCY_DOCUMENT_SIZE_BYTES + 100,
        fileSignatureHex: PDF_SIGNATURE_HEX,
      }),
      ValidationError
    );
  });

  it('15. should validate actual file signatures and reject MIME spoofing (e.g. EXE or PNG claimed as PDF)', async () => {
    await agencyService.registerAgency(travelBusinessAccountId, validAgencyPayload);

    // Claiming PDF while sending EXE magic bytes (MZ)
    await assert.rejects(
      agencyService.uploadAgencyDocument(travelBusinessAccountId, {
        documentType: AGENCY_DOCUMENT_TYPES.BUSINESS_REGISTRATION_CERTIFICATE,
        fileName: 'malware.pdf',
        mimeType: AGENCY_DOCUMENT_MIME_TYPES.PDF,
        fileSizeBytes: 4096,
        fileSignatureHex: EXE_SIGNATURE_HEX,
      }),
      ValidationError
    );

    // Claiming PDF while sending PNG magic bytes
    await assert.rejects(
      agencyService.uploadAgencyDocument(travelBusinessAccountId, {
        documentType: AGENCY_DOCUMENT_TYPES.GST_CERTIFICATE,
        fileName: 'image_as_pdf.pdf',
        mimeType: AGENCY_DOCUMENT_MIME_TYPES.PDF,
        fileSizeBytes: 4096,
        fileSignatureHex: PNG_SIGNATURE_HEX,
      }),
      ValidationError
    );

    // Verify valid JPEG, PNG, WebP headers succeed
    const pngDoc = await agencyService.uploadAgencyDocument(travelBusinessAccountId, {
      documentType: AGENCY_DOCUMENT_TYPES.GST_CERTIFICATE,
      fileName: 'gst.png',
      mimeType: AGENCY_DOCUMENT_MIME_TYPES.PNG,
      fileSizeBytes: 1024,
      fileSignatureHex: PNG_SIGNATURE_HEX,
    });
    const jpgDoc = await agencyService.uploadAgencyDocument(travelBusinessAccountId, {
      documentType: AGENCY_DOCUMENT_TYPES.OTHER_SUPPORTING_DOCUMENT,
      fileName: 'license.jpg',
      mimeType: AGENCY_DOCUMENT_MIME_TYPES.JPEG,
      fileSizeBytes: 1024,
      fileSignatureHex: JPEG_SIGNATURE_HEX,
    });
    const webpDoc = await agencyService.uploadAgencyDocument(travelBusinessAccountId, {
      documentType: AGENCY_DOCUMENT_TYPES.TOURISM_DEPARTMENT_REGISTRATION,
      fileName: 'cert.webp',
      mimeType: AGENCY_DOCUMENT_MIME_TYPES.WEBP,
      fileSizeBytes: 1024,
      fileSignatureHex: WEBP_SIGNATURE_HEX,
    });
    assert.ok(pngDoc.id && jpgDoc.id && webpDoc.id);
  });

  it('16. should block unauthorized document access & deletion by another business (BOLA protection)', async () => {
    await agencyService.registerAgency(travelBusinessAccountId, validAgencyPayload);
    await agencyService.registerAgency(travelBusinessAccount2Id, {
      ...validAgencyPayload,
      agencyName: 'Second Agency',
      registrationNumber: 'KL-DOT-2026-2222',
    });

    const doc = await agencyService.uploadAgencyDocument(travelBusinessAccountId, {
      documentType: AGENCY_DOCUMENT_TYPES.BUSINESS_REGISTRATION_CERTIFICATE,
      fileName: 'secret_cert.pdf',
      mimeType: AGENCY_DOCUMENT_MIME_TYPES.PDF,
      fileSizeBytes: 8000,
      fileSignatureHex: PDF_SIGNATURE_HEX,
    });

    // Another business attempting to delete owner's document gets 404 NotFound (conceals existence)
    await assert.rejects(
      agencyService.deleteAgencyDocument(travelBusinessAccount2Id, doc.id),
      NotFoundError
    );
    assert.equal(agencyDocs.has(doc.id), true);

    // Owner can delete it cleanly
    const delRes = await agencyService.deleteAgencyDocument(travelBusinessAccountId, doc.id);
    assert.equal(delRes.deletedDocumentId, doc.id);
    assert.equal(agencyDocs.has(doc.id), false);
    assert.equal(auditLogs.some((l) => l.action === 'AGENCY_DOCUMENT_DELETED'), true);
  });

  it('17. should guarantee storageKey NEVER appears in any API response, Mongoose JSON, or AuditLog metadata', async () => {
    const adapter = new TestStorageAdapter();
    const configuredService = new AgencyService(repo, auditService, {
      isConfigured: true,
      providerName: 'TEST_STORAGE',
      provider: adapter,
    });

    await configuredService.registerAgency(travelBusinessAccountId, validAgencyPayload);
    const pdfPayload = Buffer.from('%PDF-1.4\n%Mock binary certificate\n%%EOF');

    const doc = await configuredService.uploadAgencyDocument(travelBusinessAccountId, {
      documentType: AGENCY_DOCUMENT_TYPES.BUSINESS_REGISTRATION_CERTIFICATE,
      fileName: 'cert.pdf',
      mimeType: AGENCY_DOCUMENT_MIME_TYPES.PDF,
      fileSizeBytes: pdfPayload.length,
      fileContentBase64: pdfPayload.toString('base64'),
    });

    assert.equal(doc.uploadStatus, AGENCY_DOCUMENT_UPLOAD_STATUSES.STORED);
    assert.equal('storageKey' in doc, false);
    assert.equal('storageProvider' in doc, false);

    // Check Mongoose toJSON transform directly on AgencyDocumentModel
    const dbRecord = agencyDocs.get(doc.id);
    assert.ok(dbRecord.storageKey.startsWith('private/agencies/'));
    const mongooseDoc = new AgencyDocumentModel({
      agencyId: dbRecord.agencyId,
      accountId: dbRecord.accountId,
      documentType: dbRecord.documentType,
      fileName: dbRecord.fileName,
      mimeType: dbRecord.mimeType,
      fileSizeBytes: dbRecord.fileSizeBytes,
      storageKey: dbRecord.storageKey,
      storageProvider: 'NONE',
    });
    const jsonDoc = mongooseDoc.toJSON() as Record<string, unknown>;
    assert.equal(jsonDoc.storageKey, undefined);
    assert.equal(jsonDoc.storageProvider, undefined);

    // Check own agency GET & admin agency inspection GET & audit log
    const ownView = await configuredService.getOwnAgency(travelBusinessAccountId);
    const serializedOwn = JSON.stringify(ownView);
    assert.equal(serializedOwn.includes(dbRecord.storageKey), false);

    const adminView = await configuredService.adminGetAgencyDetails(ownView.agency.id);
    const serializedAdmin = JSON.stringify(adminView);
    assert.equal(serializedAdmin.includes(dbRecord.storageKey), false);

    const serializedAudit = JSON.stringify(auditLogs);
    assert.equal(serializedAudit.includes(dbRecord.storageKey), false);
    assert.equal(serializedAudit.includes(pdfPayload.toString('base64')), false);
  });

  // --- SECTION D: Admin Verification & Concurrency ---

  it('18. should allow admin with VIEW_AGENCIES permission to list agencies and filter cleanly', async () => {
    const a1 = await agencyService.registerAgency(travelBusinessAccountId, validAgencyPayload);
    await agencyService.registerAgency(travelBusinessAccount2Id, {
      ...validAgencyPayload,
      agencyName: 'Wayanad Canopy Trails',
      registrationNumber: 'KL-DOT-2026-5510',
      district: 'Wayanad',
      businessCategory: AGENCY_CATEGORIES.LOCAL_EXPERIENCE,
    });

    const listAll = await agencyService.adminListAgencies({});
    assert.equal(listAll.agencies.length, 2);
    assert.equal(listAll.pagination.total, 2);

    const filteredDistrict = await agencyService.adminListAgencies({ district: 'Wayanad' });
    assert.equal(filteredDistrict.agencies.length, 1);
    assert.equal(filteredDistrict.agencies[0].agencyName, 'Wayanad Canopy Trails');

    const details = await agencyService.adminGetAgencyDetails(a1.id);
    assert.equal(details.agency.id, a1.id);
    assert.equal(details.businessProfile?.businessType, BUSINESS_TYPES.TRAVEL_AGENCY);
  });

  it('19. should enforce VIEW_AGENCIES and VERIFY_AGENCIES RBAC permissions (403 Forbidden for unauthorized admin)', async () => {
    let errView: unknown;
    await permissionMiddleware(ADMIN_PERMISSIONS.VIEW_AGENCIES)(
      {
        user: {
          id: auditOnlyAdminId,
          email: 'other_admin@keram.gov.in',
          accountType: ACCOUNT_TYPES.ADMIN,
          status: ACCOUNT_STATUSES.ACTIVE,
        },
      } as Request,
      {} as Response,
      (err) => {
        errView = err;
      }
    );
    assert.ok(errView instanceof ForbiddenError);

    let errVerify: unknown;
    await permissionMiddleware(ADMIN_PERMISSIONS.VERIFY_AGENCIES)(
      {
        user: {
          id: readOnlyAdminId,
          email: 'viewer@keram.gov.in',
          accountType: ACCOUNT_TYPES.ADMIN,
          status: ACCOUNT_STATUSES.ACTIVE,
        },
      } as Request,
      {} as Response,
      (err) => {
        errVerify = err;
      }
    );
    assert.ok(errVerify instanceof ForbiddenError);
  });

  it('20. should allow authorized admin to start review (UNDER_REVIEW) and approve (VERIFIED), syncing BusinessProfile and AuditLog', async () => {
    const created = await agencyService.registerAgency(travelBusinessAccountId, validAgencyPayload);

    const underReview = await agencyService.adminReviewAgency(verifyAdminId, created.id, {
      status: VERIFICATION_STATUSES.UNDER_REVIEW,
      notes: 'Checking tourism board license',
    });
    assert.equal(underReview.verificationStatus, VERIFICATION_STATUSES.UNDER_REVIEW);
    assert.equal(underReview.reviewedBy, verifyAdminId);
    assert.ok(underReview.reviewedAt);

    let bp = await repo.findBusinessProfileByAccountId(travelBusinessAccountId);
    assert.equal(bp?.verificationStatus, VERIFICATION_STATUSES.UNDER_REVIEW);

    const verified = await agencyService.adminReviewAgency(verifyAdminId, created.id, {
      status: VERIFICATION_STATUSES.VERIFIED,
      notes: 'All Kerala DOT and GST registrations verified',
    });
    assert.equal(verified.verificationStatus, VERIFICATION_STATUSES.VERIFIED);
    assert.ok(verified.verifiedAt);
    assert.equal(verified.rejectionReason, null);

    bp = await repo.findBusinessProfileByAccountId(travelBusinessAccountId);
    assert.equal(bp?.verificationStatus, VERIFICATION_STATUSES.VERIFIED);
    assert.ok(bp?.verifiedAt);

    const actions = auditLogs.map((l) => l.action);
    assert.ok(actions.includes('AGENCY_VERIFICATION_STARTED'));
    assert.ok(actions.includes('AGENCY_VERIFIED'));
  });

  it('21. should reject agency with required reason and reject review without reason', async () => {
    const missingReason = AdminReviewAgencySchema.safeParse({
      status: VERIFICATION_STATUSES.REJECTED,
    });
    assert.equal(missingReason.success, false);

    const tooShortReason = AdminReviewAgencySchema.safeParse({
      status: VERIFICATION_STATUSES.REJECTED,
      rejectionReason: 'bad',
    });
    assert.equal(tooShortReason.success, false);

    const created = await agencyService.registerAgency(travelBusinessAccountId, validAgencyPayload);
    const rejected = await agencyService.adminReviewAgency(verifyAdminId, created.id, {
      status: VERIFICATION_STATUSES.REJECTED,
      rejectionReason: 'Submitted Tourism Department certificate is expired',
    });

    assert.equal(rejected.verificationStatus, VERIFICATION_STATUSES.REJECTED);
    assert.equal(
      rejected.rejectionReason,
      'Submitted Tourism Department certificate is expired'
    );
    const bp = await repo.findBusinessProfileByAccountId(travelBusinessAccountId);
    assert.equal(bp?.verificationStatus, VERIFICATION_STATUSES.REJECTED);
    assert.equal(auditLogs.some((l) => l.action === 'AGENCY_REJECTED'), true);
  });

  it('22. should reject invalid verification state transitions cleanly', async () => {
    const created = await agencyService.registerAgency(travelBusinessAccountId, validAgencyPayload);

    // Same status transition -> 409 ConflictError
    await assert.rejects(
      agencyService.adminReviewAgency(verifyAdminId, created.id, {
        status: VERIFICATION_STATUSES.PENDING,
      }),
      ConflictError
    );

    // Reject agency, then try jumping directly REJECTED -> VERIFIED without reopening to UNDER_REVIEW
    await agencyService.adminReviewAgency(verifyAdminId, created.id, {
      status: VERIFICATION_STATUSES.REJECTED,
      rejectionReason: 'Incomplete GST details',
    });
    await assert.rejects(
      agencyService.adminReviewAgency(verifyAdminId, created.id, {
        status: VERIFICATION_STATUSES.VERIFIED,
      }),
      UnprocessableEntityError
    );

    // Reopen UNDER_REVIEW -> VERIFIED succeeds, then terminal VERIFIED cannot transition back to REJECTED or PENDING
    await agencyService.adminReviewAgency(verifyAdminId, created.id, {
      status: VERIFICATION_STATUSES.UNDER_REVIEW,
    });
    await agencyService.adminReviewAgency(verifyAdminId, created.id, {
      status: VERIFICATION_STATUSES.VERIFIED,
    });
    await assert.rejects(
      agencyService.adminReviewAgency(verifyAdminId, created.id, {
        status: VERIFICATION_STATUSES.PENDING,
      }),
      UnprocessableEntityError
    );
    await assert.rejects(
      agencyService.adminReviewAgency(verifyAdminId, created.id, {
        status: VERIFICATION_STATUSES.REJECTED,
        rejectionReason: 'Invalid attempt',
      }),
      UnprocessableEntityError
    );
  });

  it('23. should detect concurrent admin review attempts via conditional update and throw 409 Conflict', async () => {
    const created = await agencyService.registerAgency(travelBusinessAccountId, validAgencyPayload);

    // Delay conditionalUpdateVerification slightly to force two parallel reviews to read PENDING first
    const origFindById = repo.findAgencyById.bind(repo);
    let readBarrierCount = 0;
    let releaseReads!: () => void;
    const bothReadPromise = new Promise<void>((resolve) => {
      releaseReads = resolve;
    });

    repo.findAgencyById = async (agencyId: string) => {
      const ag = await origFindById(agencyId);
      readBarrierCount += 1;
      if (readBarrierCount === 2) {
        releaseReads();
      }
      await bothReadPromise;
      return ag;
    };

    const [res1, res2] = await Promise.allSettled([
      agencyService.adminReviewAgency(verifyAdminId, created.id, {
        status: VERIFICATION_STATUSES.VERIFIED,
        notes: 'Admin 1 approves',
      }),
      agencyService.adminReviewAgency(verifyAdminId, created.id, {
        status: VERIFICATION_STATUSES.REJECTED,
        rejectionReason: 'Admin 2 attempts simultaneous reject',
      }),
    ]);

    const fulfilled = [res1, res2].filter((r) => r.status === 'fulfilled');
    const rejected = [res1, res2].filter((r) => r.status === 'rejected');

    assert.equal(fulfilled.length, 1, 'Exactly one concurrent review must win');
    assert.equal(rejected.length, 1, 'Losing concurrent review must fail');
    assert.ok(
      (rejected[0] as PromiseRejectedResult).reason instanceof ConflictError,
      'Concurrent conflict must throw 409 ConflictError'
    );
  });

  it('24. should fail closed in runInReplicaSetTransaction when transactions are unavailable (no compensating fallback)', async () => {
    let executedOperation = false;

    const standaloneSessionMock = async () =>
      ({
        withTransaction: async () => {
          const err = new Error(
            'Transaction numbers are only allowed on a replica set member or mongos'
          ) as any;
          err.code = 20;
          throw err;
        },
        endSession: async () => {},
      }) as unknown as ClientSession;

    await assert.rejects(
      runInReplicaSetTransaction(
        async () => {
          executedOperation = true;
          return 'should-not-run';
        },
        {
          startSession: standaloneSessionMock,
          isProduction: true,
        }
      ),
      TransactionUnavailableError
    );

    assert.equal(executedOperation, false);
  });

  // --- SECTION E: Business Authorization Middleware Integration ---

  it('25. should block PENDING, UNDER_REVIEW, and REJECTED businesses from restricted operations via requireVerifiedBusiness, and permit VERIFIED', async () => {
    const created = await agencyService.registerAgency(travelBusinessAccountId, validAgencyPayload);

    const runVerifiedGuard = async (): Promise<unknown> => {
      const req = {
        user: {
          id: travelBusinessAccountId,
          email: 'agency1@keram.in',
          accountType: ACCOUNT_TYPES.BUSINESS,
          status: ACCOUNT_STATUSES.ACTIVE,
        },
      } as Request;
      let errCaught: unknown;
      await verifiedBusinessMiddleware(req, {} as Response, (err) => {
        errCaught = err;
      });
      return errCaught;
    };

    // 1. PENDING -> Blocked (403)
    assert.ok((await runVerifiedGuard()) instanceof ForbiddenError);

    // 2. UNDER_REVIEW -> Blocked (403)
    await agencyService.adminReviewAgency(verifyAdminId, created.id, {
      status: VERIFICATION_STATUSES.UNDER_REVIEW,
    });
    assert.ok((await runVerifiedGuard()) instanceof ForbiddenError);

    // 3. REJECTED -> Blocked (403)
    await agencyService.adminReviewAgency(verifyAdminId, created.id, {
      status: VERIFICATION_STATUSES.REJECTED,
      rejectionReason: 'Document blurrier than allowed',
    });
    assert.ok((await runVerifiedGuard()) instanceof ForbiddenError);

    // 4. Reopen -> VERIFIED -> Permitted
    await agencyService.adminReviewAgency(verifyAdminId, created.id, {
      status: VERIFICATION_STATUSES.UNDER_REVIEW,
    });
    await agencyService.adminReviewAgency(verifyAdminId, created.id, {
      status: VERIFICATION_STATUSES.VERIFIED,
    });
    assert.equal(await runVerifiedGuard(), undefined);
  });

  it('26. should validate route parameters & admin query schemas strictly', () => {
    assert.equal(
      AgencyIdParamSchema.safeParse({ agencyId: new Types.ObjectId().toString() }).success,
      true
    );
    assert.equal(AgencyIdParamSchema.safeParse({ agencyId: 'not-an-objectid' }).success, false);

    assert.equal(
      DocumentIdParamSchema.safeParse({ documentId: new Types.ObjectId().toString() }).success,
      true
    );
    assert.equal(DocumentIdParamSchema.safeParse({ documentId: 'invalid' }).success, false);

    const q = AdminListAgenciesQuerySchema.safeParse({
      page: '2',
      limit: '10',
      verificationStatus: VERIFICATION_STATUSES.PENDING,
      district: 'Idukki',
    });
    assert.equal(q.success, true);

    const qBad = AdminListAgenciesQuerySchema.safeParse({
      unknownFilter: 'exploit',
    });
    assert.equal(qBad.success, false);
  });
});
