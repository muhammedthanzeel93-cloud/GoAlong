import { Types } from 'mongoose';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_RESOURCE_TYPES,
  NOTIFICATION_TYPES,
  POST_VISIBILITIES,
  POST_STATUSES,
  POST_COMMENT_STATUSES,
} from '@keram/constants';
import { PostModel } from './post.model.js';
import {
  notificationService as defaultNotificationService,
  NotificationService,
} from '../notifications/notification.service.js';
import {
  PostEngagementRepository,
  postEngagementRepository as defaultEngagementRepo,
} from './post-engagement.repository.js';
import {
  NotFoundError,
  ForbiddenError,
  UnprocessableEntityError,
} from '../../shared/errors/index.js';
import type {
  IPostDocument,
} from './post.types.js';
import type {
  IPostCommentDocument,
  PaginatedCommentsResult,
  LikeResult,
  RepostResult,
} from './post-engagement.types.js';

export class PostEngagementService {
  constructor(
    private readonly repository: PostEngagementRepository = defaultEngagementRepo,
    private readonly postModel: typeof PostModel = PostModel,
    private readonly notificationService: NotificationService = defaultNotificationService
  ) {}

  // --- Likes ---

  /**
   * Likes an eligible post on behalf of an authenticated tourist.
   */
  public async likePost(accountId: string, postId: string): Promise<LikeResult> {
    const post = await this.assertEligiblePost(postId, 'like');
    const { likesCount } = await this.repository.addLike(accountId, postId);

    const postAuthorId = post.authorId?.toString();
    if (postAuthorId && postAuthorId !== accountId) {
      await this.notificationService
        .enqueueOutboxEvent({
          dedupKey: `social_like:${postId}:${accountId}`,
          recipientAccountId: postAuthorId,
          actorAccountId: accountId,
          notificationType: NOTIFICATION_TYPES.SOCIAL_POST_LIKE,
          category: NOTIFICATION_CATEGORIES.SOCIAL,
          title: 'New Post Like',
          body: 'Someone liked your Kerala travel story.',
          relatedResourceType: NOTIFICATION_RESOURCE_TYPES.POST,
          relatedResourceId: postId,
        })
        .catch(() => false);
    }

    return { liked: true, likesCount };
  }

  /**
   * Unlikes a post previously liked by the authenticated tourist.
   */
  public async unlikePost(accountId: string, postId: string): Promise<LikeResult> {
    if (!Types.ObjectId.isValid(postId)) {
      throw new NotFoundError('Post not found');
    }
    const post = await this.postModel.findById(postId).exec();
    if (!post || post.deletedAt !== null) {
      throw new NotFoundError('Post not found');
    }

    const { unliked, likesCount } = await this.repository.removeLike(accountId, postId);
    if (!unliked) {
      throw new NotFoundError('Like not found or already removed');
    }

    return { liked: false, likesCount };
  }

  // --- Comments ---

  /**
   * Adds a comment to an eligible post.
   */
  public async createComment(
    authorId: string,
    postId: string,
    content: string
  ): Promise<IPostCommentDocument> {
    const post = await this.assertEligiblePost(postId, 'comment on');
    const comment = await this.repository.createComment(postId, authorId, content);

    const postAuthorId = post.authorId?.toString();
    if (postAuthorId && postAuthorId !== authorId) {
      await this.notificationService
        .enqueueOutboxEvent({
          dedupKey: `social_comment:${comment._id.toString()}`,
          recipientAccountId: postAuthorId,
          actorAccountId: authorId,
          notificationType: NOTIFICATION_TYPES.SOCIAL_POST_COMMENT,
          category: NOTIFICATION_CATEGORIES.SOCIAL,
          title: 'New Comment',
          body: 'Someone commented on your Kerala travel story.',
          relatedResourceType: NOTIFICATION_RESOURCE_TYPES.POST,
          relatedResourceId: postId,
        })
        .catch(() => false);
    }

    return comment;
  }

  /**
   * Retrieves paginated active comments for a public, published post.
   */
  public async getPostComments(
    postId: string,
    page = 1,
    limit = 10
  ): Promise<PaginatedCommentsResult> {
    await this.assertEligiblePost(postId, 'view comments on');
    return this.repository.findCommentsByPost(postId, page, limit);
  }

  /**
   * Updates an active comment owned by the authenticated tourist.
   */
  public async updateComment(
    authorId: string,
    commentId: string,
    content: string
  ): Promise<IPostCommentDocument> {
    const comment = await this.repository.findCommentById(commentId);
    if (!comment || comment.status === POST_COMMENT_STATUSES.REMOVED || comment.deletedAt !== null) {
      throw new NotFoundError('Comment not found');
    }

    if (comment.authorId.toString() !== authorId) {
      throw new ForbiddenError('You do not have permission to edit this comment');
    }

    const updated = await this.repository.updateCommentContent(commentId, content);
    if (!updated) {
      throw new NotFoundError('Comment not found');
    }

    return updated;
  }

  /**
   * Soft-deletes a comment owned by the authenticated tourist.
   */
  public async deleteComment(authorId: string, commentId: string): Promise<void> {
    const comment = await this.repository.findCommentById(commentId);
    if (!comment || comment.status === POST_COMMENT_STATUSES.REMOVED || comment.deletedAt !== null) {
      throw new NotFoundError('Comment not found');
    }

    if (comment.authorId.toString() !== authorId) {
      throw new ForbiddenError('You do not have permission to delete this comment');
    }

    await this.repository.softDeleteComment(commentId);
  }

  // --- Reposts ---

  /**
   * Reposts an eligible public post on behalf of an authenticated tourist.
   */
  public async repostPost(accountId: string, postId: string): Promise<RepostResult> {
    await this.assertEligiblePost(postId, 'repost');
    const { repostsCount } = await this.repository.addRepost(accountId, postId);
    return { reposted: true, repostsCount };
  }

  /**
   * Removes a repost previously made by the authenticated tourist.
   */
  public async unrepostPost(accountId: string, postId: string): Promise<RepostResult> {
    if (!Types.ObjectId.isValid(postId)) {
      throw new NotFoundError('Post not found');
    }
    const post = await this.postModel.findById(postId).exec();
    if (!post || post.deletedAt !== null) {
      throw new NotFoundError('Post not found');
    }

    const { unreposted, repostsCount } = await this.repository.removeRepost(accountId, postId);
    if (!unreposted) {
      throw new NotFoundError('Repost not found or already removed');
    }

    return { reposted: false, repostsCount };
  }

  // --- Internal Helpers ---

  /**
   * Asserts that a target post exists, is not deleted, is PUBLISHED, and has PUBLIC visibility.
   */
  private async assertEligiblePost(postId: string, actionDesc: string): Promise<IPostDocument> {
    if (!Types.ObjectId.isValid(postId)) {
      throw new NotFoundError('Post not found');
    }

    const post = await this.postModel.findById(postId).exec();
    if (!post || post.deletedAt !== null) {
      throw new NotFoundError('Post not found');
    }

    if (post.status !== POST_STATUSES.PUBLISHED) {
      throw new UnprocessableEntityError(`Cannot ${actionDesc} an unpublished or rejected post`);
    }

    if (post.visibility !== POST_VISIBILITIES.PUBLIC) {
      throw new UnprocessableEntityError(`Cannot ${actionDesc} a private post`);
    }

    return post;
  }
}

export const postEngagementService = new PostEngagementService();
