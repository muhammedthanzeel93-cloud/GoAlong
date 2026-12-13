/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  ACCOUNT_TYPES,
  ACCOUNT_STATUSES,
  ADMIN_LEVELS,
  ADMIN_PERMISSIONS,
  VERIFICATION_STATUSES,
} from '@keram/constants';
import { AdminRepository } from '../src/modules/admin/admin.repository.js';
import { AdminService } from '../src/modules/admin/admin.service.js';
import { AuditLogRepository } from '../src/modules/audit/audit-log.repository.js';
import { AuditLogService } from '../src/modules/audit/audit-log.service.js';
import {
  AdminListUsersQuerySchema,
  SuspendUserSchema,
  ReactivateUserSchema,
} from '../src/modules/admin/admin.validation.js';
import { UserIdParamSchema } from '../src/modules/users/follow.validation.js';
import {
  createRequirePermission,
  requireAccountType,
  requireActiveAccount,
} from '../src/middlewares/authorization.middleware.js';
import {
  ForbiddenError,
  NotFoundError,
  ConflictError,
  ValidationError,
  UnprocessableEntityError,
  UnauthorizedError,
} from '../src/shared/errors/index.js';
import type { IAccountDocument } from '../src/modules/auth/account.model.js';
import type { IAdminProfileDocument } from '../src/modules/users/admin-profile.model.js';
import type { CreateAuditLogDTO, IAuditLogDocument } from '../src/modules/audit/audit-log.types.js';

describe('Day 17: Admin Dashboard Overview & User Management Test Suite', () => {
  let storedAccounts: any[];
  let storedTouristProfiles: any[];
  let storedBusinessProfiles: any[];
  let storedAdminProfiles: any[];
  let storedSessions: any[];
  let storedAuditLogs: any[];

  class MockAuditLogRepository extends AuditLogRepository {
    public override async createLog(dto: CreateAuditLogDTO): Promise<IAuditLogDocument> {
      const doc: any = {
        _id: new mongoose.Types.ObjectId(),
        adminAccountId: new mongoose.Types.ObjectId(dto.adminAccountId.toString()),
        targetAccountId: new mongoose.Types.ObjectId(dto.targetAccountId.toString()),
        action: dto.action,
        reason: dto.reason,
        metadata: dto.metadata || {},
        createdAt: new Date(),
      };
      storedAuditLogs.push(doc);
      return doc as IAuditLogDocument;
    }

    public override async findLogsByTarget(
      targetAccountId: string,
      limit = 50
    ): Promise<IAuditLogDocument[]> {
      return storedAuditLogs
        .filter((l) => l.targetAccountId.toString() === targetAccountId)
        .slice(0, limit);
    }
  }

  class MockAdminRepository extends AdminRepository {
    public override async getDashboardCounts() {
      const totalUsers = storedAccounts.length;
      const touristsCount = storedAccounts.filter((a) => a.accountType === ACCOUNT_TYPES.TOURIST).length;
      const businessesCount = storedAccounts.filter((a) => a.accountType === ACCOUNT_TYPES.BUSINESS).length;
      const adminsCount = storedAccounts.filter((a) => a.accountType === ACCOUNT_TYPES.ADMIN).length;
      const activeUsersCount = storedAccounts.filter((a) => a.status === ACCOUNT_STATUSES.ACTIVE).length;
      const suspendedUsersCount = storedAccounts.filter((a) => a.status === ACCOUNT_STATUSES.SUSPENDED).length;

      return {
        users: {
          total: totalUsers,
          tourists: touristsCount,
          businesses: businessesCount,
          admins: adminsCount,
          active: activeUsersCount,
          suspended: suspendedUsersCount,
        },
        destinations: {
          total: 10,
          verified: 7,
          pending: 3,
          published: 6,
        },
        social: {
          totalPosts: 25,
          pendingPosts: 2,
          publishedPosts: 23,
        },
        businessVerification: {
          pending: 4,
          verified: 12,
          rejected: 1,
        },
      };
    }

    public override async findUsers(filter: any, sort: any, skip: number, limit: number): Promise<IAccountDocument[]> {
      let filtered = [...storedAccounts];

      if (filter.accountType) {
        filtered = filtered.filter((a) => a.accountType === filter.accountType);
      }
      if (filter.status) {
        filtered = filtered.filter((a) => a.status === filter.status);
      }
      if (filter.email?.$regex) {
        const regex = new RegExp(filter.email.$regex, 'i');
        filtered = filtered.filter((a) => regex.test(a.email));
      }
      if (filter.$or) {
        filtered = filtered.filter((a) => {
          return filter.$or.some((cond: any) => {
            if (cond._id && a._id.toString() === cond._id.toString()) return true;
            if (cond.email?.$regex && new RegExp(cond.email.$regex, 'i').test(a.email)) return true;
            return false;
          });
        });
      }

      // Sort
      const sortKey = Object.keys(sort)[0] || 'createdAt';
      const sortDir = sort[sortKey] || -1;
      filtered.sort((a, b) => {
        const valA = a[sortKey];
        const valB = b[sortKey];
        if (valA instanceof Date && valB instanceof Date) {
          return sortDir === 1 ? valA.getTime() - valB.getTime() : valB.getTime() - valA.getTime();
        }
        return sortDir === 1 ? String(valA).localeCompare(String(valB)) : String(valB).localeCompare(String(valA));
      });

      return filtered.slice(skip, skip + limit) as any;
    }

    public override async countUsers(filter: any): Promise<number> {
      let filtered = [...storedAccounts];
      if (filter.accountType) filtered = filtered.filter((a) => a.accountType === filter.accountType);
      if (filter.status) filtered = filtered.filter((a) => a.status === filter.status);
      if (filter.email?.$regex) {
        const regex = new RegExp(filter.email.$regex, 'i');
        filtered = filtered.filter((a) => regex.test(a.email));
      }
      if (filter.$or) {
        filtered = filtered.filter((a) => {
          return filter.$or.some((cond: any) => {
            if (cond._id && a._id.toString() === cond._id.toString()) return true;
            if (cond.email?.$regex && new RegExp(cond.email.$regex, 'i').test(a.email)) return true;
            return false;
          });
        });
      }
      return filtered.length;
    }

    public override async findUserById(userId: string): Promise<IAccountDocument | null> {
      return storedAccounts.find((a) => a._id.toString() === userId) || null;
    }

    public override async updateAccountStatus(userId: string, status: any): Promise<IAccountDocument | null> {
      const acc = storedAccounts.find((a) => a._id.toString() === userId);
      if (acc) {
        acc.status = status;
        acc.updatedAt = new Date();
      }
      return acc || null;
    }

    public override async revokeUserSessions(userId: string, reason: string): Promise<number> {
      let count = 0;
      storedSessions.forEach((s) => {
        if (s.accountId.toString() === userId && !s.revokedAt) {
          s.revokedAt = new Date();
          s.revocationReason = reason;
          count++;
        }
      });
      return count;
    }

    public override async batchFindTouristProfiles(accountIds: mongoose.Types.ObjectId[]) {
      const idStrs = new Set(accountIds.map((id) => id.toString()));
      return storedTouristProfiles.filter((p) => idStrs.has(p.accountId.toString()));
    }

    public override async batchFindBusinessProfiles(accountIds: mongoose.Types.ObjectId[]) {
      const idStrs = new Set(accountIds.map((id) => id.toString()));
      return storedBusinessProfiles.filter((p) => idStrs.has(p.accountId.toString()));
    }

    public override async batchFindAdminProfiles(accountIds: mongoose.Types.ObjectId[]) {
      const idStrs = new Set(accountIds.map((id) => id.toString()));
      return storedAdminProfiles.filter((p) => idStrs.has(p.accountId.toString()));
    }

    public override async findProfileByAccountId(accountId: string, accountType: any) {
      if (accountType === ACCOUNT_TYPES.TOURIST) {
        return storedTouristProfiles.find((p) => p.accountId.toString() === accountId) || null;
      }
      if (accountType === ACCOUNT_TYPES.BUSINESS) {
        return storedBusinessProfiles.find((p) => p.accountId.toString() === accountId) || null;
      }
      if (accountType === ACCOUNT_TYPES.ADMIN) {
        return storedAdminProfiles.find((p) => p.accountId.toString() === accountId) || null;
      }
      return null;
    }
  }

  let mockAdminRepo: MockAdminRepository;
  let mockAuditRepo: MockAuditLogRepository;
  let auditLogService: AuditLogService;
  let adminService: AdminService;
  let mockAdminProfileModel: any;

  let superAdminId: string;
  let districtAdminId: string;
  let supportAdminId: string;
  let activeTouristId: string;
  let suspendedTouristId: string;
  let businessAccountId: string;

  beforeEach(() => {
    superAdminId = new mongoose.Types.ObjectId().toString();
    districtAdminId = new mongoose.Types.ObjectId().toString();
    supportAdminId = new mongoose.Types.ObjectId().toString();
    activeTouristId = new mongoose.Types.ObjectId().toString();
    suspendedTouristId = new mongoose.Types.ObjectId().toString();
    businessAccountId = new mongoose.Types.ObjectId().toString();

    storedAccounts = [
      {
        _id: new mongoose.Types.ObjectId(superAdminId),
        email: 'super_admin@keram.gov.in',
        passwordHash: 'secret_hash_super',
        accountType: ACCOUNT_TYPES.ADMIN,
        status: ACCOUNT_STATUSES.ACTIVE,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        lastLoginAt: new Date('2026-11-16T10:00:00.000Z'),
      },
      {
        _id: new mongoose.Types.ObjectId(districtAdminId),
        email: 'district_admin@keram.gov.in',
        passwordHash: 'secret_hash_district',
        accountType: ACCOUNT_TYPES.ADMIN,
        status: ACCOUNT_STATUSES.ACTIVE,
        createdAt: new Date('2026-02-01T00:00:00.000Z'),
        lastLoginAt: new Date('2026-11-15T10:00:00.000Z'),
      },
      {
        _id: new mongoose.Types.ObjectId(supportAdminId),
        email: 'support_admin@keram.gov.in',
        passwordHash: 'secret_hash_support',
        accountType: ACCOUNT_TYPES.ADMIN,
        status: ACCOUNT_STATUSES.ACTIVE,
        createdAt: new Date('2026-03-01T00:00:00.000Z'),
        lastLoginAt: new Date('2026-11-14T10:00:00.000Z'),
      },
      {
        _id: new mongoose.Types.ObjectId(activeTouristId),
        email: 'arun@example.com',
        passwordHash: 'secret_hash_tourist1',
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.ACTIVE,
        createdAt: new Date('2026-04-01T00:00:00.000Z'),
        lastLoginAt: new Date('2026-11-13T10:00:00.000Z'),
      },
      {
        _id: new mongoose.Types.ObjectId(suspendedTouristId),
        email: 'spammer@example.com',
        passwordHash: 'secret_hash_spammer',
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.SUSPENDED,
        createdAt: new Date('2026-05-01T00:00:00.000Z'),
        lastLoginAt: new Date('2026-11-12T10:00:00.000Z'),
      },
      {
        _id: new mongoose.Types.ObjectId(businessAccountId),
        email: 'spice_resort@example.com',
        passwordHash: 'secret_hash_business',
        accountType: ACCOUNT_TYPES.BUSINESS,
        status: ACCOUNT_STATUSES.ACTIVE,
        createdAt: new Date('2026-06-01T00:00:00.000Z'),
        lastLoginAt: new Date('2026-11-11T10:00:00.000Z'),
      },
    ];

    storedTouristProfiles = [
      {
        _id: new mongoose.Types.ObjectId(),
        accountId: new mongoose.Types.ObjectId(activeTouristId),
        fullName: 'Arun Kumar',
        profileImage: 'https://cdn.example.com/arun.jpg',
      },
      {
        _id: new mongoose.Types.ObjectId(),
        accountId: new mongoose.Types.ObjectId(suspendedTouristId),
        fullName: 'Spammer Account',
        profileImage: null,
      },
    ];

    storedBusinessProfiles = [
      {
        _id: new mongoose.Types.ObjectId(),
        accountId: new mongoose.Types.ObjectId(businessAccountId),
        businessName: 'Spice Resort Wayanad',
        businessType: 'RESORT',
        verificationStatus: VERIFICATION_STATUSES.VERIFIED,
      },
    ];

    storedAdminProfiles = [
      {
        _id: new mongoose.Types.ObjectId(),
        accountId: new mongoose.Types.ObjectId(superAdminId),
        displayName: 'Director General',
        adminLevel: ADMIN_LEVELS.SUPER_ADMIN,
        permissions: Object.values(ADMIN_PERMISSIONS),
      },
      {
        _id: new mongoose.Types.ObjectId(),
        accountId: new mongoose.Types.ObjectId(districtAdminId),
        displayName: 'Idukki Collector',
        adminLevel: ADMIN_LEVELS.DISTRICT_ADMIN,
        permissions: [
          ADMIN_PERMISSIONS.VIEW_DASHBOARD,
          ADMIN_PERMISSIONS.VIEW_USERS,
          ADMIN_PERMISSIONS.SUSPEND_USERS,
        ],
      },
      {
        _id: new mongoose.Types.ObjectId(),
        accountId: new mongoose.Types.ObjectId(supportAdminId),
        displayName: 'Helpdesk Officer',
        adminLevel: ADMIN_LEVELS.SUPPORT_ADMIN,
        permissions: [
          ADMIN_PERMISSIONS.VIEW_DASHBOARD,
          ADMIN_PERMISSIONS.VIEW_USERS,
        ],
      },
    ];

    storedSessions = [
      {
        _id: new mongoose.Types.ObjectId(),
        accountId: new mongoose.Types.ObjectId(activeTouristId),
        refreshTokenHash: 'a'.repeat(64),
        revokedAt: null,
      },
      {
        _id: new mongoose.Types.ObjectId(),
        accountId: new mongoose.Types.ObjectId(activeTouristId),
        refreshTokenHash: 'b'.repeat(64),
        revokedAt: null,
      },
    ];

    storedAuditLogs = [];

    mockAdminRepo = new MockAdminRepository();
    mockAuditRepo = new MockAuditLogRepository();
    auditLogService = new AuditLogService(mockAuditRepo);

    mockAdminProfileModel = {
      findOne: (query: any) => {
        const idStr = query.accountId?.toString();
        const found = storedAdminProfiles.find((p) => p.accountId.toString() === idStr);
        return {
          exec: async () => found || null,
        };
      },
    };

    adminService = new AdminService(
      mockAdminRepo,
      auditLogService,
      mockAdminProfileModel as any
    );
  });

  // ==========================================
  // SECTION 1: DASHBOARD OVERVIEW
  // ==========================================

  it('1. should allow authorized admin to retrieve operational overview metrics', async () => {
    const data = await adminService.getDashboardOverview();

    assert.equal(data.users.total, 6);
    assert.equal(data.users.tourists, 2);
    assert.equal(data.users.businesses, 1);
    assert.equal(data.users.admins, 3);
    assert.equal(data.users.active, 5);
    assert.equal(data.users.suspended, 1);
    assert.equal(data.destinations.total, 10);
    assert.equal(data.destinations.verified, 7);
    assert.equal(data.social.totalPosts, 25);
    assert.equal(data.businessVerification.pending, 4);
  });

  it('2. should reject unauthenticated overview request with 401 via middleware', () => {
    const req: any = {};
    const res: any = {};
    let capturedErr: any = null;

    const middleware = requireAccountType(ACCOUNT_TYPES.ADMIN);
    middleware(req, res, (err) => (capturedErr = err));

    assert.ok(capturedErr instanceof UnauthorizedError);
    assert.equal(capturedErr.statusCode, 401);
  });

  it('3. should reject tourist account accessing admin dashboard with 403 Forbidden', () => {
    const req: any = {
      user: {
        id: activeTouristId,
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    };
    const res: any = {};
    let capturedErr: any = null;

    const middleware = requireAccountType(ACCOUNT_TYPES.ADMIN);
    middleware(req, res, (err) => (capturedErr = err));

    assert.ok(capturedErr instanceof ForbiddenError);
    assert.equal(capturedErr.statusCode, 403);
  });

  it('4. should reject business account accessing admin dashboard with 403 Forbidden', () => {
    const req: any = {
      user: {
        id: businessAccountId,
        accountType: ACCOUNT_TYPES.BUSINESS,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    };
    const res: any = {};
    let capturedErr: any = null;

    const middleware = requireAccountType(ACCOUNT_TYPES.ADMIN);
    middleware(req, res, (err) => (capturedErr = err));

    assert.ok(capturedErr instanceof ForbiddenError);
    assert.equal(capturedErr.statusCode, 403);
  });

  it('5. should reject admin lacking VIEW_DASHBOARD permission with 403 Forbidden', async () => {
    const req: any = {
      user: {
        id: supportAdminId,
        accountType: ACCOUNT_TYPES.ADMIN,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    };
    const res: any = {};
    let capturedErr: any = null;

    // Simulate profile without VIEW_DASHBOARD
    const adminFetcher = async () =>
      ({
        accountId: new mongoose.Types.ObjectId(supportAdminId),
        displayName: 'Limited Officer',
        adminLevel: ADMIN_LEVELS.SUPPORT_ADMIN,
        permissions: [ADMIN_PERMISSIONS.VIEW_ANALYTICS],
      } as unknown as IAdminProfileDocument);

    const middleware = createRequirePermission(ADMIN_PERMISSIONS.VIEW_DASHBOARD, adminFetcher);
    await middleware(req, res, (err) => (capturedErr = err));

    assert.ok(capturedErr instanceof ForbiddenError);
    assert.equal(capturedErr.statusCode, 403);
    assert.match(capturedErr.message, /VIEW_DASHBOARD/);
  });

  // ==========================================
  // SECTION 2: ADMIN USER DIRECTORY & DETAILS
  // ==========================================

  it('6. should list users with pagination, sorting, and batch profile resolution', async () => {
    const result = await adminService.listUsers({ page: 1, limit: 10, sortBy: 'createdAt', sortOrder: 'desc' });

    assert.equal(result.users.length, 6);
    assert.equal(result.pagination.total, 6);
    assert.equal(result.pagination.page, 1);
    assert.equal(result.pagination.totalPages, 1);

    // Verify profiles populated
    const touristUser = result.users.find((u) => u.id === activeTouristId);
    assert.ok(touristUser);
    assert.equal(touristUser.profile?.name, 'Arun Kumar');

    const businessUser = result.users.find((u) => u.id === businessAccountId);
    assert.ok(businessUser);
    assert.equal(businessUser.profile?.name, 'Spice Resort Wayanad');

    const adminUser = result.users.find((u) => u.id === superAdminId);
    assert.ok(adminUser);
    assert.equal(adminUser.profile?.name, 'Director General');
  });

  it('7. should filter users by accountType', async () => {
    const result = await adminService.listUsers({ accountType: ACCOUNT_TYPES.TOURIST });
    assert.equal(result.users.length, 2);
    result.users.forEach((u) => assert.equal(u.accountType, ACCOUNT_TYPES.TOURIST));
  });

  it('8. should filter users by status', async () => {
    const result = await adminService.listUsers({ status: ACCOUNT_STATUSES.SUSPENDED });
    assert.equal(result.users.length, 1);
    assert.equal(result.users[0]?.id, suspendedTouristId);
  });

  it('9. should search users by email substring', async () => {
    const result = await adminService.listUsers({ search: 'arun' });
    assert.equal(result.users.length, 1);
    assert.equal(result.users[0]?.email, 'arun@example.com');
  });

  it('10. should search users by exact ObjectId', async () => {
    const result = await adminService.listUsers({ search: businessAccountId });
    assert.equal(result.users.length, 1);
    assert.equal(result.users[0]?.id, businessAccountId);
  });

  it('11. should validate query filters and reject invalid query parameters via Zod', () => {
    // Valid query
    const valid = AdminListUsersQuerySchema.safeParse({ page: '2', limit: '50', sortOrder: 'asc' });
    assert.equal(valid.success, true);

    // Invalid negative page
    const invalidPage = AdminListUsersQuerySchema.safeParse({ page: '-1' });
    assert.equal(invalidPage.success, false);

    // Invalid limit exceeding 100
    const invalidLimit = AdminListUsersQuerySchema.safeParse({ limit: '500' });
    assert.equal(invalidLimit.success, false);

    // Invalid accountType
    const invalidType = AdminListUsersQuerySchema.safeParse({ accountType: 'SUPER_USER' });
    assert.equal(invalidType.success, false);
  });

  it('12. should strictly omit passwordHash and credentials in user listing', async () => {
    const result = await adminService.listUsers({});
    result.users.forEach((u) => {
      assert.equal((u as any).passwordHash, undefined);
      assert.equal((u as any).refreshTokenHash, undefined);
    });
  });

  it('13. should retrieve valid user details with associated profile', async () => {
    const details = await adminService.getUserDetails(activeTouristId);

    assert.equal(details.id, activeTouristId);
    assert.equal(details.email, 'arun@example.com');
    assert.equal(details.accountType, ACCOUNT_TYPES.TOURIST);
    assert.equal(details.status, ACCOUNT_STATUSES.ACTIVE);
    assert.ok(details.profile);
    assert.equal((details.profile as any).fullName, 'Arun Kumar');
    assert.equal((details as any).passwordHash, undefined);
  });

  it('14. should return NotFoundError (404) when retrieving non-existent user details', async () => {
    const nonExistent = new mongoose.Types.ObjectId().toString();

    await assert.rejects(
      async () => {
        await adminService.getUserDetails(nonExistent);
      },
      (err: any) => {
        assert.ok(err instanceof NotFoundError);
        assert.equal(err.message, 'User not found');
        return true;
      }
    );
  });

  it('15. should validate userId format via UserIdParamSchema', () => {
    const valid = UserIdParamSchema.safeParse({ userId: activeTouristId });
    assert.equal(valid.success, true);

    const invalid = UserIdParamSchema.safeParse({ userId: 'not-a-24-hex-id' });
    assert.equal(invalid.success, false);
  });

  // ==========================================
  // SECTION 3: SUSPENSION & PRIVILEGE SAFEGUARDS
  // ==========================================

  it('16. should allow authorized admin to suspend an active user with reason, revoking sessions and logging audit', async () => {
    const result = await adminService.suspendUser(
      districtAdminId,
      activeTouristId,
      'Violation of community guidelines: fraudulent reviews',
      { ipAddress: '103.251.167.12', userAgent: 'AdminPortal/1.0' }
    );

    assert.equal(result.status, ACCOUNT_STATUSES.SUSPENDED);

    // Verify account status updated in storage
    const stored = storedAccounts.find((a) => a._id.toString() === activeTouristId);
    assert.equal(stored.status, ACCOUNT_STATUSES.SUSPENDED);

    // Verify active sessions revoked
    const userSessions = storedSessions.filter((s) => s.accountId.toString() === activeTouristId);
    assert.equal(userSessions.length, 2);
    userSessions.forEach((s) => {
      assert.ok(s.revokedAt instanceof Date);
      assert.match(s.revocationReason, /fraudulent reviews/);
    });

    // Verify audit log created
    assert.equal(storedAuditLogs.length, 1);
    const log = storedAuditLogs[0];
    assert.equal(log.action, 'USER_SUSPENDED');
    assert.equal(log.adminAccountId.toString(), districtAdminId);
    assert.equal(log.targetAccountId.toString(), activeTouristId);
    assert.equal(log.reason, 'Violation of community guidelines: fraudulent reviews');
    assert.equal(log.metadata.previousStatus, ACCOUNT_STATUSES.ACTIVE);
    assert.equal(log.metadata.newStatus, ACCOUNT_STATUSES.SUSPENDED);
    assert.equal(log.metadata.ipAddress, '103.251.167.12');
  });

  it('17. should reject suspension with missing or too-short reason via SuspendUserSchema', () => {
    const empty = SuspendUserSchema.safeParse({ reason: '' });
    assert.equal(empty.success, false);

    const tooShort = SuspendUserSchema.safeParse({ reason: 'no' });
    assert.equal(tooShort.success, false);

    const valid = SuspendUserSchema.safeParse({ reason: 'Spamming destinations' });
    assert.equal(valid.success, true);
  });

  it('18. should reject self-suspension attempt with ValidationError (400)', async () => {
    await assert.rejects(
      async () => {
        await adminService.suspendUser(superAdminId, superAdminId, 'Attempting self suspension');
      },
      (err: any) => {
        assert.ok(err instanceof ValidationError);
        assert.equal(err.message, 'Cannot suspend your own account');
        return true;
      }
    );
  });

  it('19. should reject admin suspending higher-privilege administrator (SUPPORT_ADMIN -> DISTRICT_ADMIN)', async () => {
    await assert.rejects(
      async () => {
        await adminService.suspendUser(supportAdminId, districtAdminId, 'Rogue action by support');
      },
      (err: any) => {
        assert.ok(err instanceof ForbiddenError);
        assert.match(err.message, /equal or higher authority/i);
        return true;
      }
    );
  });

  it('20. should reject admin suspending equal-authority administrator (DISTRICT_ADMIN -> DISTRICT_ADMIN)', async () => {
    // Create another district admin
    const secondDistrictAdminId = new mongoose.Types.ObjectId().toString();
    storedAccounts.push({
      _id: new mongoose.Types.ObjectId(secondDistrictAdminId),
      email: 'wayanad_admin@keram.gov.in',
      accountType: ACCOUNT_TYPES.ADMIN,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    storedAdminProfiles.push({
      _id: new mongoose.Types.ObjectId(),
      accountId: new mongoose.Types.ObjectId(secondDistrictAdminId),
      displayName: 'Wayanad Collector',
      adminLevel: ADMIN_LEVELS.DISTRICT_ADMIN,
      permissions: [ADMIN_PERMISSIONS.SUSPEND_USERS],
    });

    await assert.rejects(
      async () => {
        await adminService.suspendUser(districtAdminId, secondDistrictAdminId, 'Cross-district conflict');
      },
      (err: any) => {
        assert.ok(err instanceof ForbiddenError);
        assert.match(err.message, /equal or higher authority/i);
        return true;
      }
    );
  });

  it('21. should allow SUPER_ADMIN to suspend lower-level administrators', async () => {
    const result = await adminService.suspendUser(
      superAdminId,
      supportAdminId,
      'Internal audit failure on support actions'
    );

    assert.equal(result.status, ACCOUNT_STATUSES.SUSPENDED);
    const log = storedAuditLogs.find((l) => l.targetAccountId.toString() === supportAdminId);
    assert.ok(log);
    assert.equal(log.action, 'USER_SUSPENDED');
  });

  it('22. should reject suspending an already suspended account with ConflictError (409)', async () => {
    await assert.rejects(
      async () => {
        await adminService.suspendUser(superAdminId, suspendedTouristId, 'Suspended again');
      },
      (err: any) => {
        assert.ok(err instanceof ConflictError);
        assert.equal(err.message, 'User account is already suspended');
        return true;
      }
    );
  });

  it('23. should reject suspended user attempting to access protected resource via requireActiveAccount', () => {
    const req: any = {
      user: {
        id: suspendedTouristId,
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.SUSPENDED,
      },
    };
    const res: any = {};
    let capturedErr: any = null;

    requireActiveAccount(req, res, (err) => (capturedErr = err));

    assert.ok(capturedErr instanceof ForbiddenError);
    assert.equal(capturedErr.statusCode, 403);
    assert.match(capturedErr.message, /suspended/);
  });

  // ==========================================
  // SECTION 4: REACTIVATION & STATE INVARIANTS
  // ==========================================

  it('24. should allow authorized admin to reactivate a suspended user and log audit', async () => {
    const result = await adminService.reactivateUser(
      districtAdminId,
      suspendedTouristId,
      'Resolved identity appeal and verified credentials'
    );

    assert.equal(result.status, ACCOUNT_STATUSES.ACTIVE);

    const stored = storedAccounts.find((a) => a._id.toString() === suspendedTouristId);
    assert.equal(stored.status, ACCOUNT_STATUSES.ACTIVE);

    const log = storedAuditLogs.find((l) => l.action === 'USER_REACTIVATED');
    assert.ok(log);
    assert.equal(log.targetAccountId.toString(), suspendedTouristId);
    assert.equal(log.metadata.previousStatus, ACCOUNT_STATUSES.SUSPENDED);
    assert.equal(log.metadata.newStatus, ACCOUNT_STATUSES.ACTIVE);
  });

  it('25. should reject reactivating an account that is already ACTIVE with UnprocessableEntityError (422)', async () => {
    await assert.rejects(
      async () => {
        await adminService.reactivateUser(superAdminId, activeTouristId, 'Already active');
      },
      (err: any) => {
        assert.ok(err instanceof UnprocessableEntityError);
        assert.equal(err.message, 'Only suspended accounts can be reactivated');
        return true;
      }
    );
  });

  it('26. should ensure previously revoked sessions are NEVER restored upon reactivation', async () => {
    // Add revoked session for suspended tourist
    const revokedSession = {
      _id: new mongoose.Types.ObjectId(),
      accountId: new mongoose.Types.ObjectId(suspendedTouristId),
      refreshTokenHash: 'c'.repeat(64),
      revokedAt: new Date('2026-11-10T00:00:00.000Z'),
      revocationReason: 'ACCOUNT_SUSPENDED: Prior ban',
    };
    storedSessions.push(revokedSession);

    await adminService.reactivateUser(districtAdminId, suspendedTouristId, 'Reinstated account');

    // Verify session remains revoked
    assert.ok(revokedSession.revokedAt instanceof Date);
    assert.equal(revokedSession.revocationReason, 'ACCOUNT_SUSPENDED: Prior ban');
  });

  it('27. should validate ReactivateUserSchema parameters', () => {
    const empty = ReactivateUserSchema.safeParse({});
    assert.equal(empty.success, true);

    const validReason = ReactivateUserSchema.safeParse({ reason: 'Reinstated by admin review' });
    assert.equal(validReason.success, true);

    const tooShort = ReactivateUserSchema.safeParse({ reason: 'a' });
    assert.equal(tooShort.success, false);
  });

  // ==========================================
  // SECTION 5: AUDIT LOG SANITIZATION & IMMUTABILITY
  // ==========================================

  it('28. should defensively sanitize metadata in AuditLogService (omits password, tokens, credentials)', async () => {
    const log = await auditLogService.createLog({
      adminAccountId: superAdminId,
      targetAccountId: activeTouristId,
      action: 'ROLE_MODIFIED',
      reason: 'Role updated',
      metadata: {
        password: 'plain_password',
        passwordHash: 'secret_hash',
        token: 'jwt_token',
        refreshToken: 'refresh_token',
        ipAddress: '127.0.0.1',
      },
    });

    assert.equal(log.metadata.password, undefined);
    assert.equal(log.metadata.passwordHash, undefined);
    assert.equal(log.metadata.token, undefined);
    assert.equal(log.metadata.refreshToken, undefined);
    assert.equal(log.metadata.ipAddress, '127.0.0.1');
  });

  it('29. should reject non-admin users attempting to suspend with 403 Forbidden', async () => {
    const req: any = {
      user: {
        id: activeTouristId,
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    };
    const res: any = {};
    let capturedErr: any = null;

    const middleware = createRequirePermission(ADMIN_PERMISSIONS.SUSPEND_USERS);
    await middleware(req, res, (err) => (capturedErr = err));

    assert.ok(capturedErr instanceof ForbiddenError);
    assert.equal(capturedErr.statusCode, 403);
  });

  it('30. should reject admin lacking SUSPEND_USERS permission with 403 Forbidden', async () => {
    const req: any = {
      user: {
        id: supportAdminId,
        accountType: ACCOUNT_TYPES.ADMIN,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    };
    const res: any = {};
    let capturedErr: any = null;

    // supportAdminId profile only has VIEW_DASHBOARD and VIEW_USERS
    const adminFetcher = async () =>
      ({
        accountId: new mongoose.Types.ObjectId(supportAdminId),
        displayName: 'Helpdesk Officer',
        adminLevel: ADMIN_LEVELS.SUPPORT_ADMIN,
        permissions: [ADMIN_PERMISSIONS.VIEW_DASHBOARD, ADMIN_PERMISSIONS.VIEW_USERS],
      } as unknown as IAdminProfileDocument);

    const middleware = createRequirePermission(ADMIN_PERMISSIONS.SUSPEND_USERS, adminFetcher);
    await middleware(req, res, (err) => (capturedErr = err));

    assert.ok(capturedErr instanceof ForbiddenError);
    assert.equal(capturedErr.statusCode, 403);
    assert.match(capturedErr.message, /SUSPEND_USERS/);
  });
});
