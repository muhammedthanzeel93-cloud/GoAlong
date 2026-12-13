import { Types, type PipelineStage } from 'mongoose';
import { POST_COMMENT_STATUSES } from '@keram/constants';
import { PostLikeModel, type IPostLikeDocument } from './post-like.model.js';
import { PostCommentModel, type IPostCommentDocument } from './post-comment.model.js';
import { PostRepostModel, type IPostRepostDocument } from './post-repost.model.js';
import { PostModel } from './post.model.js';
import { ConflictError } from '../../shared/errors/index.js';
import type {
  PaginatedCommentsResult,
  IPostCommentWithAuthor,
} from './post-engagement.types.js';

export class PostEngagementRepository {
  // --- Likes ---

  /**
   * Adds a like to a post atomically and increments the likesCount.
   * Throws ConflictError if a like by this account on this post already exists.
   */
  public async addLike(accountId: string, postId: string): Promise<{ like: IPostLikeDocument; likesCount: number }> {
    const accountObjectId = new Types.ObjectId(accountId);
    const postObjectId = new Types.ObjectId(postId);

    let like: IPostLikeDocument;
    try {
      like = await PostLikeModel.create({
        accountId: accountObjectId,
        postId: postObjectId,
      });
    } catch (err: unknown) {
      if (err && typeof err === 'object' && 'code' in err && (err as { code: number }).code === 11000) {
        throw new ConflictError('You have already liked this post');
      }
      throw err;
    }

    const updatedPost = await PostModel.findByIdAndUpdate(
      postObjectId,
      { $inc: { likesCount: 1 } },
      { new: true }
    ).exec();

    return { like, likesCount: updatedPost?.likesCount ?? 1 };
  }

  /**
   * Removes a like from a post atomically and decrements the likesCount (never negative).
   */
  public async removeLike(
    accountId: string,
    postId: string
  ): Promise<{ unliked: boolean; likesCount: number }> {
    const accountObjectId = new Types.ObjectId(accountId);
    const postObjectId = new Types.ObjectId(postId);

    const deletedLike = await PostLikeModel.findOneAndDelete({
      accountId: accountObjectId,
      postId: postObjectId,
    }).exec();

    if (!deletedLike) {
      const currentPost = await PostModel.findById(postObjectId).exec();
      return { unliked: false, likesCount: currentPost?.likesCount ?? 0 };
    }

    const updatedPost = await PostModel.findOneAndUpdate(
      { _id: postObjectId, likesCount: { $gt: 0 } },
      { $inc: { likesCount: -1 } },
      { new: true }
    ).exec();

    return { unliked: true, likesCount: updatedPost?.likesCount ?? 0 };
  }

  /**
   * Checks if an account has liked a post.
   */
  public async hasUserLiked(accountId: string, postId: string): Promise<boolean> {
    const found = await PostLikeModel.findOne({
      accountId: new Types.ObjectId(accountId),
      postId: new Types.ObjectId(postId),
    }).exec();
    return !!found;
  }

  // --- Comments ---

  /**
   * Creates a comment and atomically increments commentsCount on the post.
   */
  public async createComment(
    postId: string,
    authorId: string,
    content: string
  ): Promise<IPostCommentDocument> {
    const postObjectId = new Types.ObjectId(postId);
    const authorObjectId = new Types.ObjectId(authorId);

    const comment = await PostCommentModel.create({
      postId: postObjectId,
      authorId: authorObjectId,
      content,
      status: POST_COMMENT_STATUSES.ACTIVE,
    });

    await PostModel.findByIdAndUpdate(
      postObjectId,
      { $inc: { commentsCount: 1 } }
    ).exec();

    return comment;
  }

  /**
   * Finds a comment by ID regardless of status.
   */
  public async findCommentById(commentId: string): Promise<IPostCommentDocument | null> {
    if (!Types.ObjectId.isValid(commentId)) return null;
    return PostCommentModel.findById(commentId).exec();
  }

  /**
   * Retrieves paginated active comments for a post, sorted newest-first, populated with author details.
   */
  public async findCommentsByPost(
    postId: string,
    page = 1,
    limit = 10
  ): Promise<PaginatedCommentsResult> {
    if (!Types.ObjectId.isValid(postId)) {
      return {
        comments: [],
        pagination: { page, limit, total: 0, totalPages: 0, hasNextPage: false, hasPrevPage: false },
      };
    }

    const skip = (page - 1) * limit;
    const postObjectId = new Types.ObjectId(postId);
    const matchFilter = {
      postId: postObjectId,
      status: POST_COMMENT_STATUSES.ACTIVE,
      deletedAt: null,
    };

    const pipeline: PipelineStage[] = [
      { $match: matchFilter },
      { $sort: { createdAt: -1 } },
      { $skip: skip },
      { $limit: limit },
      {
        $lookup: {
          from: 'touristprofiles',
          localField: 'authorId',
          foreignField: 'accountId',
          pipeline: [
            { $project: { _id: 0, firstName: 1, lastName: 1, profileImage: 1 } },
          ],
          as: 'authorProfile',
        },
      },
      {
        $project: {
          _id: 1,
          postId: 1,
          content: 1,
          status: 1,
          createdAt: 1,
          updatedAt: 1,
          author: {
            _id: '$authorId',
            fullName: {
              $trim: {
                input: {
                  $concat: [
                    { $ifNull: [{ $arrayElemAt: ['$authorProfile.firstName', 0] }, 'Tourist'] },
                    ' ',
                    { $ifNull: [{ $arrayElemAt: ['$authorProfile.lastName', 0] }, ''] },
                  ],
                },
              },
            },
            profileImage: {
              $ifNull: [{ $arrayElemAt: ['$authorProfile.profileImage', 0] }, null],
            },
          },
        },
      },
    ];

    const [total, comments] = await Promise.all([
      PostCommentModel.countDocuments(matchFilter).exec(),
      PostCommentModel.aggregate<IPostCommentWithAuthor>(pipeline).exec(),
    ]);
    const totalPages = Math.ceil(total / limit) || 1;

    return {
      comments,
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
   * Updates comment content.
   */
  public async updateCommentContent(
    commentId: string,
    content: string
  ): Promise<IPostCommentDocument | null> {
    if (!Types.ObjectId.isValid(commentId)) return null;

    return PostCommentModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(commentId),
        status: POST_COMMENT_STATUSES.ACTIVE,
        deletedAt: null,
      },
      { $set: { content, updatedAt: new Date() } },
      { new: true, runValidators: true }
    ).exec();
  }

  /**
   * Soft-deletes a comment (status=REMOVED, deletedAt=now) and atomically decrements commentsCount on post.
   */
  public async softDeleteComment(commentId: string): Promise<IPostCommentDocument | null> {
    if (!Types.ObjectId.isValid(commentId)) return null;

    const comment = await PostCommentModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(commentId),
        status: POST_COMMENT_STATUSES.ACTIVE,
        deletedAt: null,
      },
      {
        $set: {
          status: POST_COMMENT_STATUSES.REMOVED,
          deletedAt: new Date(),
        },
      },
      { new: true }
    ).exec();

    if (comment) {
      await PostModel.findOneAndUpdate(
        { _id: comment.postId, commentsCount: { $gt: 0 } },
        { $inc: { commentsCount: -1 } }
      ).exec();
    }

    return comment;
  }

  // --- Reposts ---

  /**
   * Adds a repost record and atomically increments repostsCount on original post.
   * Throws ConflictError if a repost by this account on this original post already exists.
   */
  public async addRepost(
    accountId: string,
    originalPostId: string
  ): Promise<{ repost: IPostRepostDocument; repostsCount: number }> {
    const accountObjectId = new Types.ObjectId(accountId);
    const originalPostObjectId = new Types.ObjectId(originalPostId);

    let repost: IPostRepostDocument;
    try {
      repost = await PostRepostModel.create({
        accountId: accountObjectId,
        originalPostId: originalPostObjectId,
      });
    } catch (err: unknown) {
      if (err && typeof err === 'object' && 'code' in err && (err as { code: number }).code === 11000) {
        throw new ConflictError('You have already reposted this post');
      }
      throw err;
    }

    const updatedPost = await PostModel.findByIdAndUpdate(
      originalPostObjectId,
      { $inc: { repostsCount: 1 } },
      { new: true }
    ).exec();

    return { repost, repostsCount: updatedPost?.repostsCount ?? 1 };
  }

  /**
   * Removes a repost record and atomically decrements repostsCount on original post (never negative).
   */
  public async removeRepost(
    accountId: string,
    originalPostId: string
  ): Promise<{ unreposted: boolean; repostsCount: number }> {
    const accountObjectId = new Types.ObjectId(accountId);
    const originalPostObjectId = new Types.ObjectId(originalPostId);

    const deletedRepost = await PostRepostModel.findOneAndDelete({
      accountId: accountObjectId,
      originalPostId: originalPostObjectId,
    }).exec();

    if (!deletedRepost) {
      const currentPost = await PostModel.findById(originalPostObjectId).exec();
      return { unreposted: false, repostsCount: currentPost?.repostsCount ?? 0 };
    }

    const updatedPost = await PostModel.findOneAndUpdate(
      { _id: originalPostObjectId, repostsCount: { $gt: 0 } },
      { $inc: { repostsCount: -1 } },
      { new: true }
    ).exec();

    return { unreposted: true, repostsCount: updatedPost?.repostsCount ?? 0 };
  }

  /**
   * Checks if an account has reposted an original post.
   */
  public async hasUserReposted(accountId: string, originalPostId: string): Promise<boolean> {
    const found = await PostRepostModel.findOne({
      accountId: new Types.ObjectId(accountId),
      originalPostId: new Types.ObjectId(originalPostId),
    }).exec();
    return !!found;
  }
}

export const postEngagementRepository = new PostEngagementRepository();
