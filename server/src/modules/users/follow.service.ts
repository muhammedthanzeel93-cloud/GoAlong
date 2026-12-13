import { Types } from 'mongoose';
import {
  ACCOUNT_TYPES,
  ACCOUNT_STATUSES,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_RESOURCE_TYPES,
  NOTIFICATION_TYPES,
} from '@keram/constants';
import { AccountModel } from '../auth/account.model.js';
import {
  notificationService as defaultNotificationService,
  NotificationService,
} from '../notifications/notification.service.js';
import { FollowRepository, followRepository as defaultFollowRepo } from './follow.repository.js';
import {
  NotFoundError,
  ForbiddenError,
  UnprocessableEntityError,
  ValidationError,
} from '../../shared/errors/index.js';
import type { FollowResult, PaginatedFollowsResult } from './follow.types.js';

export class FollowService {
  constructor(
    private readonly repository: FollowRepository = defaultFollowRepo,
    private readonly accountModel: typeof AccountModel = AccountModel,
    private readonly notificationService: NotificationService = defaultNotificationService
  ) {}

  /**
   * Follow a target tourist.
   */
  public async followUser(followerId: string, targetUserId: string): Promise<FollowResult> {
    if (followerId === targetUserId) {
      throw new ValidationError('Cannot follow yourself');
    }

    if (!Types.ObjectId.isValid(targetUserId)) {
      throw new NotFoundError('Target user not found');
    }

    const targetAccount = await this.accountModel.findById(targetUserId).exec();
    if (!targetAccount) {
      throw new NotFoundError('Target user not found');
    }

    if (targetAccount.accountType !== ACCOUNT_TYPES.TOURIST) {
      throw new ForbiddenError('Only tourist accounts can be followed');
    }

    if (targetAccount.status !== ACCOUNT_STATUSES.ACTIVE) {
      throw new UnprocessableEntityError(
        `Cannot follow a ${targetAccount.status.toLowerCase()} account`
      );
    }

    const { targetFollowersCount, myFollowingCount } = await this.repository.followUser(
      followerId,
      targetUserId
    );

    await this.notificationService
      .enqueueOutboxEvent({
        dedupKey: `social_follow:${targetUserId}:${followerId}`,
        recipientAccountId: targetUserId,
        actorAccountId: followerId,
        notificationType: NOTIFICATION_TYPES.SOCIAL_NEW_FOLLOWER,
        category: NOTIFICATION_CATEGORIES.SOCIAL,
        title: 'New Follower',
        body: 'A traveller started following your Kerala journey.',
        relatedResourceType: NOTIFICATION_RESOURCE_TYPES.PROFILE,
        relatedResourceId: followerId,
      })
      .catch(() => false);

    return {
      following: true,
      targetUserId,
      targetFollowersCount,
      myFollowingCount,
    };
  }

  /**
   * Unfollow a target tourist.
   */
  public async unfollowUser(followerId: string, targetUserId: string): Promise<FollowResult> {
    if (!Types.ObjectId.isValid(targetUserId)) {
      throw new NotFoundError('Follow relationship not found');
    }

    const { unfollowed, targetFollowersCount, myFollowingCount } =
      await this.repository.unfollowUser(followerId, targetUserId);

    if (!unfollowed) {
      throw new NotFoundError('Follow relationship not found');
    }

    return {
      following: false,
      targetUserId,
      targetFollowersCount,
      myFollowingCount,
    };
  }

  /**
   * Retrieves public followers of a user.
   */
  public async getFollowers(
    userId: string,
    page = 1,
    limit = 10
  ): Promise<PaginatedFollowsResult> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new NotFoundError('User not found');
    }

    const account = await this.accountModel.findById(userId).exec();
    if (!account || account.status !== ACCOUNT_STATUSES.ACTIVE) {
      throw new NotFoundError('User not found');
    }

    const safePage = page > 0 ? page : 1;
    const safeLimit = limit > 0 ? Math.min(limit, 50) : 10;

    return this.repository.findFollowers(userId, safePage, safeLimit);
  }

  /**
   * Retrieves accounts a user is following.
   */
  public async getFollowing(
    userId: string,
    page = 1,
    limit = 10
  ): Promise<PaginatedFollowsResult> {
    if (!Types.ObjectId.isValid(userId)) {
      throw new NotFoundError('User not found');
    }

    const account = await this.accountModel.findById(userId).exec();
    if (!account || account.status !== ACCOUNT_STATUSES.ACTIVE) {
      throw new NotFoundError('User not found');
    }

    const safePage = page > 0 ? page : 1;
    const safeLimit = limit > 0 ? Math.min(limit, 50) : 10;

    return this.repository.findFollowing(userId, safePage, safeLimit);
  }
}

export const followService = new FollowService();
