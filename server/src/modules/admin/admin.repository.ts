import { Types, type FilterQuery } from 'mongoose';
import {
  ACCOUNT_TYPES,
  ACCOUNT_STATUSES,
  DESTINATION_VERIFICATION_STATUSES,
  DESTINATION_PUBLICATION_STATUSES,
  POST_STATUSES,
  VERIFICATION_STATUSES,
  type AccountStatus,
  type AccountType,
} from '@keram/constants';
import { AccountModel, type IAccountDocument } from '../auth/account.model.js';
import { SessionModel } from '../auth/session.model.js';
import { DestinationModel } from '../destinations/destination.model.js';
import { PostModel } from '../posts/post.model.js';
import { TouristProfileModel } from '../users/tourist-profile.model.js';
import { BusinessProfileModel } from '../users/business-profile.model.js';
import { AdminProfileModel } from '../users/admin-profile.model.js';
import type { DashboardOverviewDTO } from './admin.types.js';

export class AdminRepository {
  /**
   * Concurrently calculates operational counts from MongoDB collections.
   */
  public async getDashboardCounts(): Promise<DashboardOverviewDTO> {
    const [accountStats, destinationStats, postStats, businessStats] = await Promise.all([
      AccountModel.aggregate<{
        _id: null;
        total: number;
        tourists: number;
        businesses: number;
        admins: number;
        active: number;
        suspended: number;
      }>([
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            tourists: {
              $sum: { $cond: [{ $eq: ['$accountType', ACCOUNT_TYPES.TOURIST] }, 1, 0] },
            },
            businesses: {
              $sum: { $cond: [{ $eq: ['$accountType', ACCOUNT_TYPES.BUSINESS] }, 1, 0] },
            },
            admins: {
              $sum: { $cond: [{ $eq: ['$accountType', ACCOUNT_TYPES.ADMIN] }, 1, 0] },
            },
            active: {
              $sum: { $cond: [{ $eq: ['$status', ACCOUNT_STATUSES.ACTIVE] }, 1, 0] },
            },
            suspended: {
              $sum: { $cond: [{ $eq: ['$status', ACCOUNT_STATUSES.SUSPENDED] }, 1, 0] },
            },
          },
        },
      ]).exec(),
      DestinationModel.aggregate<{
        _id: null;
        total: number;
        verified: number;
        pending: number;
        published: number;
      }>([
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            verified: {
              $sum: {
                $cond: [
                  { $eq: ['$verificationStatus', DESTINATION_VERIFICATION_STATUSES.VERIFIED] },
                  1,
                  0,
                ],
              },
            },
            pending: {
              $sum: {
                $cond: [
                  { $eq: ['$verificationStatus', DESTINATION_VERIFICATION_STATUSES.PENDING] },
                  1,
                  0,
                ],
              },
            },
            published: {
              $sum: {
                $cond: [
                  { $eq: ['$publicationStatus', DESTINATION_PUBLICATION_STATUSES.PUBLISHED] },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]).exec(),
      PostModel.aggregate<{
        _id: null;
        totalPosts: number;
        pendingPosts: number;
        publishedPosts: number;
      }>([
        { $match: { deletedAt: null } },
        {
          $group: {
            _id: null,
            totalPosts: { $sum: 1 },
            pendingPosts: {
              $sum: { $cond: [{ $eq: ['$status', POST_STATUSES.PENDING] }, 1, 0] },
            },
            publishedPosts: {
              $sum: { $cond: [{ $eq: ['$status', POST_STATUSES.PUBLISHED] }, 1, 0] },
            },
          },
        },
      ]).exec(),
      BusinessProfileModel.aggregate<{
        _id: null;
        pending: number;
        verified: number;
        rejected: number;
      }>([
        {
          $group: {
            _id: null,
            pending: {
              $sum: { $cond: [{ $eq: ['$verificationStatus', VERIFICATION_STATUSES.PENDING] }, 1, 0] },
            },
            verified: {
              $sum: { $cond: [{ $eq: ['$verificationStatus', VERIFICATION_STATUSES.VERIFIED] }, 1, 0] },
            },
            rejected: {
              $sum: { $cond: [{ $eq: ['$verificationStatus', VERIFICATION_STATUSES.REJECTED] }, 1, 0] },
            },
          },
        },
      ]).exec(),
    ]);

    const acc = accountStats[0];
    const dest = destinationStats[0];
    const post = postStats[0];
    const biz = businessStats[0];

    return {
      users: {
        total: acc?.total ?? 0,
        tourists: acc?.tourists ?? 0,
        businesses: acc?.businesses ?? 0,
        admins: acc?.admins ?? 0,
        active: acc?.active ?? 0,
        suspended: acc?.suspended ?? 0,
      },
      destinations: {
        total: dest?.total ?? 0,
        verified: dest?.verified ?? 0,
        pending: dest?.pending ?? 0,
        published: dest?.published ?? 0,
      },
      social: {
        totalPosts: post?.totalPosts ?? 0,
        pendingPosts: post?.pendingPosts ?? 0,
        publishedPosts: post?.publishedPosts ?? 0,
      },
      businessVerification: {
        pending: biz?.pending ?? 0,
        verified: biz?.verified ?? 0,
        rejected: biz?.rejected ?? 0,
      },
    };
  }

  /**
   * Queries accounts with filtering, sorting, and pagination.
   */
  public async findUsers(
    filter: FilterQuery<IAccountDocument>,
    sort: Record<string, 1 | -1>,
    skip: number,
    limit: number
  ): Promise<IAccountDocument[]> {
    return AccountModel.find(filter)
      .select('-passwordHash')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .exec();
  }

  public async countUsers(filter: FilterQuery<IAccountDocument>): Promise<number> {
    return AccountModel.countDocuments(filter).exec();
  }

  public async findUserById(userId: string): Promise<IAccountDocument | null> {
    if (!Types.ObjectId.isValid(userId)) return null;
    return AccountModel.findById(userId).select('-passwordHash').exec();
  }

  public async updateAccountStatus(
    userId: string,
    status: AccountStatus
  ): Promise<IAccountDocument | null> {
    if (!Types.ObjectId.isValid(userId)) return null;
    return AccountModel.findByIdAndUpdate(
      userId,
      { $set: { status } },
      { new: true, runValidators: true }
    )
      .select('-passwordHash')
      .exec();
  }

  public async revokeUserSessions(userId: string, reason: string): Promise<number> {
    if (!Types.ObjectId.isValid(userId)) return 0;
    const result = await SessionModel.updateMany(
      { accountId: new Types.ObjectId(userId), revokedAt: null },
      {
        $set: {
          revokedAt: new Date(),
          revocationReason: reason,
        },
      }
    ).exec();

    return result.modifiedCount || 0;
  }

  // --- Batch Profile Fetchers (Prevents N+1) ---

  public async batchFindTouristProfiles(accountIds: Types.ObjectId[]) {
    if (accountIds.length === 0) return [];
    return TouristProfileModel.find({ accountId: { $in: accountIds } })
      .select('accountId fullName profileImage')
      .lean()
      .exec();
  }

  public async batchFindBusinessProfiles(accountIds: Types.ObjectId[]) {
    if (accountIds.length === 0) return [];
    return BusinessProfileModel.find({ accountId: { $in: accountIds } })
      .select('accountId businessName businessType verificationStatus')
      .lean()
      .exec();
  }

  public async batchFindAdminProfiles(accountIds: Types.ObjectId[]) {
    if (accountIds.length === 0) return [];
    return AdminProfileModel.find({ accountId: { $in: accountIds } })
      .select('accountId displayName adminLevel')
      .lean()
      .exec();
  }

  public async findProfileByAccountId(
    accountId: string,
    accountType: AccountType
  ): Promise<Record<string, unknown> | null> {
    const objectId = new Types.ObjectId(accountId);

    if (accountType === ACCOUNT_TYPES.TOURIST) {
      const doc = await TouristProfileModel.findOne({ accountId: objectId }).lean().exec();
      return doc ? (doc as unknown as Record<string, unknown>) : null;
    }

    if (accountType === ACCOUNT_TYPES.BUSINESS) {
      const doc = await BusinessProfileModel.findOne({ accountId: objectId })
        .select('-documents.storageKey') // Never leak secure storage keys
        .lean()
        .exec();
      return doc ? (doc as unknown as Record<string, unknown>) : null;
    }

    if (accountType === ACCOUNT_TYPES.ADMIN) {
      const doc = await AdminProfileModel.findOne({ accountId: objectId }).lean().exec();
      return doc ? (doc as unknown as Record<string, unknown>) : null;
    }

    return null;
  }
}

export const adminRepository = new AdminRepository();
