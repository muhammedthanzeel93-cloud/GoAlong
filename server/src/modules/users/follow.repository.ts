import { Types, type PipelineStage } from 'mongoose';
import { ACCOUNT_STATUSES } from '@keram/constants';
import { FollowModel, type IFollowDocument } from './follow.model.js';
import { TouristProfileModel } from './tourist-profile.model.js';
import { ConflictError } from '../../shared/errors/index.js';
import { runInReplicaSetTransaction } from '../../shared/utils/transaction.util.js';
import type {
  PaginatedFollowsResult,
  FollowUserSummary,
} from './follow.types.js';

export class FollowRepository {
  /**
   * Creates a follow relationship and updates follower/following counts
   * inside a mandatory MongoDB replica-set transaction (fail-closed).
   */
  public async followUser(
    followerId: string,
    followingId: string
  ): Promise<{ follow: IFollowDocument; targetFollowersCount: number; myFollowingCount: number }> {
    const followerObjectId = new Types.ObjectId(followerId);
    const followingObjectId = new Types.ObjectId(followingId);

    return runInReplicaSetTransaction(async (session) => {
      let followDoc: IFollowDocument;
      try {
        const [created] = await FollowModel.create(
          [
            {
              followerId: followerObjectId,
              followingId: followingObjectId,
            },
          ],
          { session }
        );
        followDoc = created;
      } catch (err: unknown) {
        if (
          err &&
          typeof err === 'object' &&
          'code' in err &&
          (err as { code: number }).code === 11000
        ) {
          throw new ConflictError('You are already following this user');
        }
        throw err;
      }

      const [followerProfile, targetProfile] = await Promise.all([
        TouristProfileModel.findOneAndUpdate(
          { accountId: followerObjectId },
          { $inc: { followingCount: 1 } },
          { new: true, select: 'followingCount', session }
        ).exec(),
        TouristProfileModel.findOneAndUpdate(
          { accountId: followingObjectId },
          { $inc: { followersCount: 1 } },
          { new: true, select: 'followersCount', session }
        ).exec(),
      ]);

      return {
        follow: followDoc,
        targetFollowersCount: targetProfile?.followersCount ?? 1,
        myFollowingCount: followerProfile?.followingCount ?? 1,
      };
    });
  }

  /**
   * Deletes a follow relationship and decrements follower/following counts (never negative)
   * inside a mandatory MongoDB replica-set transaction (fail-closed).
   */
  public async unfollowUser(
    followerId: string,
    followingId: string
  ): Promise<{ unfollowed: boolean; targetFollowersCount: number; myFollowingCount: number }> {
    const followerObjectId = new Types.ObjectId(followerId);
    const followingObjectId = new Types.ObjectId(followingId);

    return runInReplicaSetTransaction(async (session) => {
      const deletedFollow = await FollowModel.findOneAndDelete(
        {
          followerId: followerObjectId,
          followingId: followingObjectId,
        },
        { session }
      ).exec();

      if (!deletedFollow) {
        const [followerProfile, targetProfile] = await Promise.all([
          TouristProfileModel.findOne({ accountId: followerObjectId })
            .select('followingCount')
            .session(session)
            .lean()
            .exec(),
          TouristProfileModel.findOne({ accountId: followingObjectId })
            .select('followersCount')
            .session(session)
            .lean()
            .exec(),
        ]);

        return {
          unfollowed: false,
          targetFollowersCount: targetProfile?.followersCount ?? 0,
          myFollowingCount: followerProfile?.followingCount ?? 0,
        };
      }

      const [followerProfile, targetProfile] = await Promise.all([
        TouristProfileModel.findOneAndUpdate(
          { accountId: followerObjectId, followingCount: { $gt: 0 } },
          { $inc: { followingCount: -1 } },
          { new: true, select: 'followingCount', session }
        ).exec(),
        TouristProfileModel.findOneAndUpdate(
          { accountId: followingObjectId, followersCount: { $gt: 0 } },
          { $inc: { followersCount: -1 } },
          { new: true, select: 'followersCount', session }
        ).exec(),
      ]);

      return {
        unfollowed: true,
        targetFollowersCount: targetProfile?.followersCount ?? 0,
        myFollowingCount: followerProfile?.followingCount ?? 0,
      };
    });
  }

  /**
   * Checks whether a follow relationship exists.
   */
  public async isFollowing(followerId: string, followingId: string): Promise<boolean> {
    const found = await FollowModel.findOne({
      followerId: new Types.ObjectId(followerId),
      followingId: new Types.ObjectId(followingId),
    }).exec();
    return !!found;
  }

  /**
   * Retrieves paginated followers for a user, sorted newest-first with _id tie-breaker.
   * Strictly filters out suspended/deactivated accounts and projects safe profiles.
   */
  public async findFollowers(
    userId: string,
    page = 1,
    limit = 10
  ): Promise<PaginatedFollowsResult> {
    if (!Types.ObjectId.isValid(userId)) {
      return {
        users: [],
        pagination: { page, limit, total: 0, totalPages: 0, hasNextPage: false, hasPrevPage: false },
      };
    }

    const skip = (page - 1) * limit;
    const targetObjectId = new Types.ObjectId(userId);

    const pipeline: PipelineStage[] = [
      {
        $match: {
          followingId: targetObjectId,
        },
      },
      {
        $sort: { createdAt: -1, _id: -1 },
      },
      // Join account to ensure active status (project only status)
      {
        $lookup: {
          from: 'accounts',
          localField: 'followerId',
          foreignField: '_id',
          pipeline: [{ $project: { _id: 1, status: 1 } }],
          as: 'accountDoc',
        },
      },
      {
        $match: {
          'accountDoc.status': ACCOUNT_STATUSES.ACTIVE,
        },
      },
      {
        $facet: {
          metadata: [{ $count: 'total' }],
          data: [
            { $skip: skip },
            { $limit: limit },
            // Hydrate tourist profile ONLY for the paginated slice
            {
              $lookup: {
                from: 'touristprofiles',
                localField: 'followerId',
                foreignField: 'accountId',
                pipeline: [
                  { $project: { _id: 0, firstName: 1, lastName: 1, profileImage: 1, bio: 1 } },
                ],
                as: 'profileDoc',
              },
            },
            {
              $project: {
                _id: '$followerId',
                fullName: {
                  $trim: {
                    input: {
                      $concat: [
                        { $ifNull: [{ $arrayElemAt: ['$profileDoc.firstName', 0] }, 'Tourist'] },
                        ' ',
                        { $ifNull: [{ $arrayElemAt: ['$profileDoc.lastName', 0] }, ''] },
                      ],
                    },
                  },
                },
                profileImage: {
                  $ifNull: [{ $arrayElemAt: ['$profileDoc.profileImage', 0] }, null],
                },
                bio: {
                  $ifNull: [{ $arrayElemAt: ['$profileDoc.bio', 0] }, null],
                },
                followedAt: '$createdAt',
              },
            },
          ],
        },
      },
    ];

    const [facetResult] = await FollowModel.aggregate(pipeline).exec();
    const total = facetResult?.metadata?.[0]?.total || 0;
    const users: FollowUserSummary[] = facetResult?.data || [];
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
   * Retrieves paginated following accounts for a user, sorted newest-first with _id tie-breaker.
   * Strictly filters out suspended/deactivated accounts and projects safe profiles.
   */
  public async findFollowing(
    userId: string,
    page = 1,
    limit = 10
  ): Promise<PaginatedFollowsResult> {
    if (!Types.ObjectId.isValid(userId)) {
      return {
        users: [],
        pagination: { page, limit, total: 0, totalPages: 0, hasNextPage: false, hasPrevPage: false },
      };
    }

    const skip = (page - 1) * limit;
    const targetObjectId = new Types.ObjectId(userId);

    const pipeline: PipelineStage[] = [
      {
        $match: {
          followerId: targetObjectId,
        },
      },
      {
        $sort: { createdAt: -1, _id: -1 },
      },
      // Join account to ensure active status (project only status)
      {
        $lookup: {
          from: 'accounts',
          localField: 'followingId',
          foreignField: '_id',
          pipeline: [{ $project: { _id: 1, status: 1 } }],
          as: 'accountDoc',
        },
      },
      {
        $match: {
          'accountDoc.status': ACCOUNT_STATUSES.ACTIVE,
        },
      },
      {
        $facet: {
          metadata: [{ $count: 'total' }],
          data: [
            { $skip: skip },
            { $limit: limit },
            // Hydrate tourist profile ONLY for the paginated slice
            {
              $lookup: {
                from: 'touristprofiles',
                localField: 'followingId',
                foreignField: 'accountId',
                pipeline: [
                  { $project: { _id: 0, firstName: 1, lastName: 1, profileImage: 1, bio: 1 } },
                ],
                as: 'profileDoc',
              },
            },
            {
              $project: {
                _id: '$followingId',
                fullName: {
                  $trim: {
                    input: {
                      $concat: [
                        { $ifNull: [{ $arrayElemAt: ['$profileDoc.firstName', 0] }, 'Tourist'] },
                        ' ',
                        { $ifNull: [{ $arrayElemAt: ['$profileDoc.lastName', 0] }, ''] },
                      ],
                    },
                  },
                },
                profileImage: {
                  $ifNull: [{ $arrayElemAt: ['$profileDoc.profileImage', 0] }, null],
                },
                bio: {
                  $ifNull: [{ $arrayElemAt: ['$profileDoc.bio', 0] }, null],
                },
                followedAt: '$createdAt',
              },
            },
          ],
        },
      },
    ];

    const [facetResult] = await FollowModel.aggregate(pipeline).exec();
    const total = facetResult?.metadata?.[0]?.total || 0;
    const users: FollowUserSummary[] = facetResult?.data || [];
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
   * Retrieves active account ObjectIds followed by a specific user.
   */
  public async findActiveFollowingAccountIds(followerId: string): Promise<Types.ObjectId[]> {
    if (!Types.ObjectId.isValid(followerId)) {
      return [];
    }

    const followerObjectId = new Types.ObjectId(followerId);
    const results = await FollowModel.aggregate([
      { $match: { followerId: followerObjectId } },
      {
        $lookup: {
          from: 'accounts',
          localField: 'followingId',
          foreignField: '_id',
          as: 'accountDoc',
        },
      },
      {
        $match: {
          'accountDoc.status': ACCOUNT_STATUSES.ACTIVE,
        },
      },
      {
        $project: {
          _id: 0,
          followingId: 1,
        },
      },
    ]).exec();

    return results.map((r: { followingId: Types.ObjectId }) => r.followingId);
  }
}

export const followRepository = new FollowRepository();
