import { Types, type FilterQuery } from 'mongoose';
import {
  ACCOUNT_TYPES,
  ACCOUNT_STATUSES,
  ADMIN_LEVELS,
  type AdminLevel,
} from '@keram/constants';
import { AdminRepository, adminRepository as defaultAdminRepo } from './admin.repository.js';
import { AuditLogService, auditLogService as defaultAuditService } from '../audit/audit-log.service.js';
import { AdminProfileModel } from '../users/admin-profile.model.js';
import { sharedPublicCache } from '../../shared/cache/memory-cache.util.js';
import {
  NotFoundError,
  ForbiddenError,
  ConflictError,
  ValidationError,
  UnprocessableEntityError,
} from '../../shared/errors/index.js';
import type { IAccountDocument } from '../auth/account.model.js';
import type {
  DashboardOverviewDTO,
  AdminListUsersQuery,
  AdminPaginatedUsersResult,
  AdminUserListItem,
  AdminUserDetailsDTO,
  AdminUserSummaryProfile,
} from './admin.types.js';

function escapeRegex(text: string): string {
  return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
}

function getAdminRank(level?: AdminLevel | null): number {
  switch (level) {
    case ADMIN_LEVELS.SUPER_ADMIN:
      return 3;
    case ADMIN_LEVELS.DISTRICT_ADMIN:
      return 2;
    case ADMIN_LEVELS.SUPPORT_ADMIN:
      return 1;
    default:
      return 0;
  }
}

export class AdminService {
  constructor(
    private readonly repository: AdminRepository = defaultAdminRepo,
    private readonly auditService: AuditLogService = defaultAuditService,
    private readonly adminProfileModel: typeof AdminProfileModel = AdminProfileModel
  ) {}

  private static readonly DASHBOARD_OVERVIEW_CACHE_KEY = 'admin:dashboard:overview';
  private static readonly DASHBOARD_OVERVIEW_TTL_MS = 15 * 1000;

  /**
   * Retrieves operational system dashboard metrics from MongoDB.
   * Uses a short 15s bounded cache on the default production repository,
   * invalidated immediately by admin user state mutations.
   */
  public async getDashboardOverview(): Promise<DashboardOverviewDTO> {
    const isDefaultRepo = this.repository === defaultAdminRepo;
    if (isDefaultRepo) {
      const cached = sharedPublicCache.get<DashboardOverviewDTO>(
        AdminService.DASHBOARD_OVERVIEW_CACHE_KEY
      );
      if (cached) return cached;
    }

    const counts = await this.repository.getDashboardCounts();
    if (isDefaultRepo) {
      sharedPublicCache.set(
        AdminService.DASHBOARD_OVERVIEW_CACHE_KEY,
        counts,
        AdminService.DASHBOARD_OVERVIEW_TTL_MS
      );
    }
    return counts;
  }

  /**
   * Lists users with search, filters, pagination, and batch profile lookups.
   */
  public async listUsers(query: AdminListUsersQuery): Promise<AdminPaginatedUsersResult> {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 100) : 20;
    const skip = (page - 1) * limit;

    const filter: FilterQuery<IAccountDocument> = {};

    if (query.search) {
      const trimmed = query.search.trim();
      if (Types.ObjectId.isValid(trimmed)) {
        filter.$or = [
          { _id: new Types.ObjectId(trimmed) },
          { email: { $regex: escapeRegex(trimmed), $options: 'i' } },
        ];
      } else {
        filter.email = { $regex: escapeRegex(trimmed), $options: 'i' };
      }
    }

    if (query.accountType) {
      filter.accountType = query.accountType;
    }

    if (query.status) {
      filter.status = query.status;
    }

    const sortField = query.sortBy || 'createdAt';
    const sortDirection = query.sortOrder === 'asc' ? 1 : -1;
    const sort: Record<string, 1 | -1> = { [sortField]: sortDirection };

    const [total, accounts] = await Promise.all([
      this.repository.countUsers(filter),
      this.repository.findUsers(filter, sort, skip, limit),
    ]);

    // Batch fetch profiles to avoid N+1 queries
    const touristIds: Types.ObjectId[] = [];
    const businessIds: Types.ObjectId[] = [];
    const adminIds: Types.ObjectId[] = [];

    for (const acc of accounts) {
      if (acc.accountType === ACCOUNT_TYPES.TOURIST) touristIds.push(acc._id);
      else if (acc.accountType === ACCOUNT_TYPES.BUSINESS) businessIds.push(acc._id);
      else if (acc.accountType === ACCOUNT_TYPES.ADMIN) adminIds.push(acc._id);
    }

    const [touristProfiles, businessProfiles, adminProfiles] = await Promise.all([
      this.repository.batchFindTouristProfiles(touristIds),
      this.repository.batchFindBusinessProfiles(businessIds),
      this.repository.batchFindAdminProfiles(adminIds),
    ]);

    const touristMap = new Map<string, { fullName: string; profileImage: string | null }>();
    for (const p of touristProfiles) {
      const tp = p as { accountId: Types.ObjectId; fullName?: string; profileImage?: string | null };
      touristMap.set(tp.accountId.toString(), {
        fullName: tp.fullName || 'Tourist',
        profileImage: tp.profileImage || null,
      });
    }

    const businessMap = new Map<string, { businessName: string; businessType: string }>();
    for (const p of businessProfiles) {
      const bp = p as { accountId: Types.ObjectId; businessName: string; businessType: string };
      businessMap.set(bp.accountId.toString(), {
        businessName: bp.businessName,
        businessType: bp.businessType,
      });
    }

    const adminMap = new Map<string, { displayName: string; adminLevel: AdminLevel }>();
    for (const p of adminProfiles) {
      const ap = p as { accountId: Types.ObjectId; displayName: string; adminLevel: AdminLevel };
      adminMap.set(ap.accountId.toString(), {
        displayName: ap.displayName,
        adminLevel: ap.adminLevel,
      });
    }

    const users: AdminUserListItem[] = accounts.map((acc) => {
      const accIdStr = acc._id.toString();
      let profile: AdminUserSummaryProfile | null = null;

      if (acc.accountType === ACCOUNT_TYPES.TOURIST) {
        const tp = touristMap.get(accIdStr);
        profile = tp ? { name: tp.fullName, avatar: tp.profileImage } : null;
      } else if (acc.accountType === ACCOUNT_TYPES.BUSINESS) {
        const bp = businessMap.get(accIdStr);
        profile = bp ? { name: bp.businessName, businessType: bp.businessType } : null;
      } else if (acc.accountType === ACCOUNT_TYPES.ADMIN) {
        const ap = adminMap.get(accIdStr);
        profile = ap ? { name: ap.displayName, adminLevel: ap.adminLevel } : null;
      }

      return {
        id: accIdStr,
        email: acc.email,
        accountType: acc.accountType,
        status: acc.status,
        createdAt: acc.createdAt,
        lastLoginAt: acc.lastLoginAt,
        profile,
      };
    });

    const totalPages = Math.ceil(total / limit) || 1;

    return {
      users,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    };
  }

  /**
   * Retrieves full user details and associated profile.
   */
  public async getUserDetails(userId: string): Promise<AdminUserDetailsDTO> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new NotFoundError('User not found');
    }

    const account = await this.repository.findUserById(userId);
    if (!account) {
      throw new NotFoundError('User not found');
    }

    const profile = await this.repository.findProfileByAccountId(userId, account.accountType);

    return {
      id: account._id.toString(),
      email: account.email,
      accountType: account.accountType,
      status: account.status,
      emailVerifiedAt: account.emailVerifiedAt,
      lastLoginAt: account.lastLoginAt,
      createdAt: account.createdAt,
      updatedAt: account.updatedAt,
      profile,
    };
  }

  /**
   * Suspends a user account, revokes sessions, and logs the action.
   */
  public async suspendUser(
    adminId: string,
    targetUserId: string,
    reason: string,
    meta: { ipAddress?: string; userAgent?: string } = {}
  ): Promise<AdminUserDetailsDTO> {
    if (adminId === targetUserId) {
      throw new ValidationError('Cannot suspend your own account');
    }

    if (!Types.ObjectId.isValid(targetUserId)) {
      throw new NotFoundError('User not found');
    }

    const targetAccount = await this.repository.findUserById(targetUserId);
    if (!targetAccount) {
      throw new NotFoundError('User not found');
    }

    if (targetAccount.status === ACCOUNT_STATUSES.SUSPENDED) {
      throw new ConflictError('User account is already suspended');
    }

    // Check authority hierarchy if target is an administrator
    if (targetAccount.accountType === ACCOUNT_TYPES.ADMIN) {
      const [actingProfile, targetProfile] = await Promise.all([
        this.adminProfileModel.findOne({ accountId: new Types.ObjectId(adminId) }).exec(),
        this.adminProfileModel.findOne({ accountId: new Types.ObjectId(targetUserId) }).exec(),
      ]);

      const actingRank = getAdminRank(actingProfile?.adminLevel);
      const targetRank = getAdminRank(targetProfile?.adminLevel);

      if (actingProfile?.adminLevel !== ADMIN_LEVELS.SUPER_ADMIN && actingRank <= targetRank) {
        throw new ForbiddenError(
          'Cannot suspend an administrator with equal or higher authority'
        );
      }
    }

    const previousStatus = targetAccount.status;

    const updatedAccount = await this.repository.updateAccountStatus(
      targetUserId,
      ACCOUNT_STATUSES.SUSPENDED
    );

    // Revoke all active sessions for the suspended user
    await this.repository.revokeUserSessions(targetUserId, `ACCOUNT_SUSPENDED: ${reason}`);
    sharedPublicCache.delete(AdminService.DASHBOARD_OVERVIEW_CACHE_KEY);

    // Create immutable audit log
    await this.auditService.createLog({
      adminAccountId: adminId,
      targetAccountId: targetUserId,
      action: 'USER_SUSPENDED',
      reason,
      metadata: {
        previousStatus,
        newStatus: ACCOUNT_STATUSES.SUSPENDED,
        targetAccountType: targetAccount.accountType,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    const profile = await this.repository.findProfileByAccountId(
      targetUserId,
      targetAccount.accountType
    );

    return {
      id: updatedAccount!._id.toString(),
      email: updatedAccount!.email,
      accountType: updatedAccount!.accountType,
      status: updatedAccount!.status,
      emailVerifiedAt: updatedAccount!.emailVerifiedAt,
      lastLoginAt: updatedAccount!.lastLoginAt,
      createdAt: updatedAccount!.createdAt,
      updatedAt: updatedAccount!.updatedAt,
      profile,
    };
  }

  /**
   * Reactivates a suspended user account and logs the action.
   */
  public async reactivateUser(
    adminId: string,
    targetUserId: string,
    reason?: string,
    meta: { ipAddress?: string; userAgent?: string } = {}
  ): Promise<AdminUserDetailsDTO> {
    if (!Types.ObjectId.isValid(targetUserId)) {
      throw new NotFoundError('User not found');
    }

    const targetAccount = await this.repository.findUserById(targetUserId);
    if (!targetAccount) {
      throw new NotFoundError('User not found');
    }

    if (targetAccount.status !== ACCOUNT_STATUSES.SUSPENDED) {
      throw new UnprocessableEntityError('Only suspended accounts can be reactivated');
    }

    // Check authority hierarchy if target is an administrator
    if (targetAccount.accountType === ACCOUNT_TYPES.ADMIN) {
      const [actingProfile, targetProfile] = await Promise.all([
        this.adminProfileModel.findOne({ accountId: new Types.ObjectId(adminId) }).exec(),
        this.adminProfileModel.findOne({ accountId: new Types.ObjectId(targetUserId) }).exec(),
      ]);

      const actingRank = getAdminRank(actingProfile?.adminLevel);
      const targetRank = getAdminRank(targetProfile?.adminLevel);

      if (actingProfile?.adminLevel !== ADMIN_LEVELS.SUPER_ADMIN && actingRank <= targetRank) {
        throw new ForbiddenError(
          'Cannot reactivate an administrator with equal or higher authority'
        );
      }
    }

    const previousStatus = targetAccount.status;

    const updatedAccount = await this.repository.updateAccountStatus(
      targetUserId,
      ACCOUNT_STATUSES.ACTIVE
    );
    sharedPublicCache.delete(AdminService.DASHBOARD_OVERVIEW_CACHE_KEY);

    // Note: Previously revoked sessions are NEVER restored silently

    // Create immutable audit log
    await this.auditService.createLog({
      adminAccountId: adminId,
      targetAccountId: targetUserId,
      action: 'USER_REACTIVATED',
      reason: reason || 'Account reactivated by administrator',
      metadata: {
        previousStatus,
        newStatus: ACCOUNT_STATUSES.ACTIVE,
        targetAccountType: targetAccount.accountType,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    const profile = await this.repository.findProfileByAccountId(
      targetUserId,
      targetAccount.accountType
    );

    return {
      id: updatedAccount!._id.toString(),
      email: updatedAccount!.email,
      accountType: updatedAccount!.accountType,
      status: updatedAccount!.status,
      emailVerifiedAt: updatedAccount!.emailVerifiedAt,
      lastLoginAt: updatedAccount!.lastLoginAt,
      createdAt: updatedAccount!.createdAt,
      updatedAt: updatedAccount!.updatedAt,
      profile,
    };
  }
}

export const adminService = new AdminService();
