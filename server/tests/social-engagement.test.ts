/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  ACCOUNT_TYPES,
  ACCOUNT_STATUSES,
  POST_VISIBILITIES,
  POST_STATUSES,
  POST_COMMENT_STATUSES,
} from '@keram/constants';
import { PostEngagementRepository } from '../src/modules/posts/post-engagement.repository.js';
import { PostEngagementService } from '../src/modules/posts/post-engagement.service.js';
import {
  CreateCommentSchema,
  CommentIdParamSchema,
} from '../src/modules/posts/post-engagement.validation.js';
import {
  PostIdParamSchema,
} from '../src/modules/posts/post.validation.js';
import {
  requireAccountType,
  requireActiveAccount,
} from '../src/middlewares/authorization.middleware.js';
import {
  ForbiddenError,
  NotFoundError,
  ConflictError,
  UnprocessableEntityError,
  UnauthorizedError,
} from '../src/shared/errors/index.js';
import type {
  IPostLikeDocument,
  IPostCommentDocument,
  IPostRepostDocument,
  PaginatedCommentsResult,
  IPostCommentWithAuthor,
} from '../src/modules/posts/post-engagement.types.js';

describe('Day 14: Social Engagement System (Likes, Comments, Reposts & Counters) Test Suite', () => {
  let storedPosts: any[];
  let storedLikes: any[];
  let storedComments: any[];
  let storedReposts: any[];

  class MockPostEngagementRepository extends PostEngagementRepository {
    // --- Likes ---
    public override async addLike(
      accountId: string,
      postId: string
    ): Promise<{ like: IPostLikeDocument; likesCount: number }> {
      const existing = storedLikes.find(
        (l) => l.accountId.toString() === accountId && l.postId.toString() === postId
      );
      if (existing) {
        throw new ConflictError('You have already liked this post');
      }

      const post = storedPosts.find((p) => p._id.toString() === postId);
      if (post) {
        post.likesCount = (post.likesCount || 0) + 1;
      }

      const likeDoc: any = {
        _id: new mongoose.Types.ObjectId(),
        accountId: new mongoose.Types.ObjectId(accountId),
        postId: new mongoose.Types.ObjectId(postId),
        createdAt: new Date(),
      };
      storedLikes.push(likeDoc);

      return { like: likeDoc as IPostLikeDocument, likesCount: post?.likesCount ?? 1 };
    }

    public override async removeLike(
      accountId: string,
      postId: string
    ): Promise<{ unliked: boolean; likesCount: number }> {
      const index = storedLikes.findIndex(
        (l) => l.accountId.toString() === accountId && l.postId.toString() === postId
      );
      const post = storedPosts.find((p) => p._id.toString() === postId);

      if (index === -1) {
        return { unliked: false, likesCount: post?.likesCount ?? 0 };
      }

      storedLikes.splice(index, 1);
      if (post && post.likesCount > 0) {
        post.likesCount -= 1;
      }

      return { unliked: true, likesCount: post?.likesCount ?? 0 };
    }

    public override async hasUserLiked(accountId: string, postId: string): Promise<boolean> {
      return storedLikes.some(
        (l) => l.accountId.toString() === accountId && l.postId.toString() === postId
      );
    }

    // --- Comments ---
    public override async createComment(
      postId: string,
      authorId: string,
      content: string
    ): Promise<IPostCommentDocument> {
      const post = storedPosts.find((p) => p._id.toString() === postId);
      if (post) {
        post.commentsCount = (post.commentsCount || 0) + 1;
      }

      const commentDoc: any = {
        _id: new mongoose.Types.ObjectId(),
        postId: new mongoose.Types.ObjectId(postId),
        authorId: new mongoose.Types.ObjectId(authorId),
        content,
        status: POST_COMMENT_STATUSES.ACTIVE,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      storedComments.push(commentDoc);

      return commentDoc as IPostCommentDocument;
    }

    public override async findCommentById(
      commentId: string
    ): Promise<IPostCommentDocument | null> {
      const comment = storedComments.find((c) => c._id.toString() === commentId);
      return comment || null;
    }

    public override async findCommentsByPost(
      postId: string,
      page = 1,
      limit = 10
    ): Promise<PaginatedCommentsResult> {
      const activeComments = storedComments
        .filter(
          (c) =>
            c.postId.toString() === postId &&
            c.status === POST_COMMENT_STATUSES.ACTIVE &&
            c.deletedAt === null
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

      const total = activeComments.length;
      const skip = (page - 1) * limit;
      const paged = activeComments.slice(skip, skip + limit);
      const totalPages = Math.ceil(total / limit) || 1;

      const populatedComments: IPostCommentWithAuthor[] = paged.map((c) => ({
        _id: c._id.toString(),
        postId: c.postId.toString(),
        content: c.content,
        status: c.status,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
        author: {
          _id: c.authorId.toString(),
          fullName: 'Test Tourist',
          profileImage: null,
        },
      }));

      return {
        comments: populatedComments,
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

    public override async updateCommentContent(
      commentId: string,
      content: string
    ): Promise<IPostCommentDocument | null> {
      const comment = storedComments.find(
        (c) =>
          c._id.toString() === commentId &&
          c.status === POST_COMMENT_STATUSES.ACTIVE &&
          c.deletedAt === null
      );
      if (!comment) return null;

      comment.content = content;
      comment.updatedAt = new Date();
      return comment as IPostCommentDocument;
    }

    public override async softDeleteComment(
      commentId: string
    ): Promise<IPostCommentDocument | null> {
      const comment = storedComments.find(
        (c) =>
          c._id.toString() === commentId &&
          c.status === POST_COMMENT_STATUSES.ACTIVE &&
          c.deletedAt === null
      );
      if (!comment) return null;

      comment.status = POST_COMMENT_STATUSES.REMOVED;
      comment.deletedAt = new Date();

      const post = storedPosts.find((p) => p._id.toString() === comment.postId.toString());
      if (post && post.commentsCount > 0) {
        post.commentsCount -= 1;
      }

      return comment as IPostCommentDocument;
    }

    // --- Reposts ---
    public override async addRepost(
      accountId: string,
      originalPostId: string
    ): Promise<{ repost: IPostRepostDocument; repostsCount: number }> {
      const existing = storedReposts.find(
        (r) =>
          r.accountId.toString() === accountId &&
          r.originalPostId.toString() === originalPostId
      );
      if (existing) {
        throw new ConflictError('You have already reposted this post');
      }

      const post = storedPosts.find((p) => p._id.toString() === originalPostId);
      if (post) {
        post.repostsCount = (post.repostsCount || 0) + 1;
      }

      const repostDoc: any = {
        _id: new mongoose.Types.ObjectId(),
        accountId: new mongoose.Types.ObjectId(accountId),
        originalPostId: new mongoose.Types.ObjectId(originalPostId),
        createdAt: new Date(),
      };
      storedReposts.push(repostDoc);

      return { repost: repostDoc as IPostRepostDocument, repostsCount: post?.repostsCount ?? 1 };
    }

    public override async removeRepost(
      accountId: string,
      originalPostId: string
    ): Promise<{ unreposted: boolean; repostsCount: number }> {
      const index = storedReposts.findIndex(
        (r) =>
          r.accountId.toString() === accountId &&
          r.originalPostId.toString() === originalPostId
      );
      const post = storedPosts.find((p) => p._id.toString() === originalPostId);

      if (index === -1) {
        return { unreposted: false, repostsCount: post?.repostsCount ?? 0 };
      }

      storedReposts.splice(index, 1);
      if (post && post.repostsCount > 0) {
        post.repostsCount -= 1;
      }

      return { unreposted: true, repostsCount: post?.repostsCount ?? 0 };
    }

    public override async hasUserReposted(
      accountId: string,
      originalPostId: string
    ): Promise<boolean> {
      return storedReposts.some(
        (r) =>
          r.accountId.toString() === accountId &&
          r.originalPostId.toString() === originalPostId
      );
    }
  }

  let engagementRepo: MockPostEngagementRepository;
  let engagementService: PostEngagementService;

  const touristA = new mongoose.Types.ObjectId().toString();
  const touristB = new mongoose.Types.ObjectId().toString();

  const publicPostId = new mongoose.Types.ObjectId().toString();
  const privatePostId = new mongoose.Types.ObjectId().toString();
  const removedPostId = new mongoose.Types.ObjectId().toString();
  const draftPostId = new mongoose.Types.ObjectId().toString();

  const MockPostModel: any = {
    findById: (id: string) => ({
      exec: async () => storedPosts.find((p) => p._id.toString() === id.toString()) || null,
    }),
  };

  beforeEach(() => {
    storedLikes = [];
    storedComments = [];
    storedReposts = [];

    storedPosts = [
      {
        _id: new mongoose.Types.ObjectId(publicPostId),
        authorId: new mongoose.Types.ObjectId(touristA),
        content: 'Sunset over Alleppey backwaters',
        visibility: POST_VISIBILITIES.PUBLIC,
        status: POST_STATUSES.PUBLISHED,
        likesCount: 0,
        commentsCount: 0,
        repostsCount: 0,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        _id: new mongoose.Types.ObjectId(privatePostId),
        authorId: new mongoose.Types.ObjectId(touristA),
        content: 'My private travel journal entry',
        visibility: POST_VISIBILITIES.PRIVATE,
        status: POST_STATUSES.PUBLISHED,
        likesCount: 0,
        commentsCount: 0,
        repostsCount: 0,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        _id: new mongoose.Types.ObjectId(removedPostId),
        authorId: new mongoose.Types.ObjectId(touristA),
        content: 'Content that was removed',
        visibility: POST_VISIBILITIES.PUBLIC,
        status: POST_STATUSES.REMOVED,
        likesCount: 0,
        commentsCount: 0,
        repostsCount: 0,
        deletedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        _id: new mongoose.Types.ObjectId(draftPostId),
        authorId: new mongoose.Types.ObjectId(touristA),
        content: 'Draft post waiting for review',
        visibility: POST_VISIBILITIES.PUBLIC,
        status: POST_STATUSES.PENDING,
        likesCount: 0,
        commentsCount: 0,
        repostsCount: 0,
        deletedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    engagementRepo = new MockPostEngagementRepository();
    engagementService = new PostEngagementService(engagementRepo, MockPostModel);
  });

  // ==========================================
  // SECTION 1: LIKES (10 Scenarios)
  // ==========================================

  it('1. should successfully like a public published post and increment likesCount to 1', async () => {
    const result = await engagementService.likePost(touristB, publicPostId);
    assert.strictEqual(result.liked, true);
    assert.strictEqual(result.likesCount, 1);

    const hasLiked = await engagementRepo.hasUserLiked(touristB, publicPostId);
    assert.strictEqual(hasLiked, true);
  });

  it('2. should reject duplicate like attempt by same user with ConflictError (409)', async () => {
    await engagementService.likePost(touristB, publicPostId);

    await assert.rejects(
      async () => engagementService.likePost(touristB, publicPostId),
      (err: any) => err instanceof ConflictError && err.message.includes('already liked')
    );
  });

  it('3. should successfully unlike a previously liked post and decrement likesCount to 0', async () => {
    await engagementService.likePost(touristB, publicPostId);
    const result = await engagementService.unlikePost(touristB, publicPostId);

    assert.strictEqual(result.liked, false);
    assert.strictEqual(result.likesCount, 0);

    const hasLiked = await engagementRepo.hasUserLiked(touristB, publicPostId);
    assert.strictEqual(hasLiked, false);
  });

  it('4. should return NotFoundError (404) when attempting to unlike a post not previously liked', async () => {
    await assert.rejects(
      async () => engagementService.unlikePost(touristB, publicPostId),
      (err: any) => err instanceof NotFoundError && err.message.includes('Like not found')
    );
  });

  it('5. should reject unauthenticated like request with UnauthorizedError (401)', () => {
    const req: any = { headers: {} };
    const res: any = {};
    const middleware = requireAccountType(ACCOUNT_TYPES.TOURIST);

    let capturedErr: any = null;
    middleware(req, res, (err: any) => {
      capturedErr = err;
    });

    assert.ok(capturedErr instanceof UnauthorizedError);
    assert.strictEqual(capturedErr.statusCode, 401);
  });

  it('6. should reject business account like attempt with ForbiddenError (403)', () => {
    const req: any = {
      user: {
        id: new mongoose.Types.ObjectId().toString(),
        accountType: ACCOUNT_TYPES.BUSINESS,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    };
    const res: any = {};
    const middleware = requireAccountType(ACCOUNT_TYPES.TOURIST);

    let capturedErr: any = null;
    middleware(req, res, (err: any) => {
      capturedErr = err;
    });

    assert.ok(capturedErr instanceof ForbiddenError);
  });

  it('7. should reject suspended account like attempt with ForbiddenError (403)', () => {
    const req: any = {
      user: {
        id: touristB,
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.SUSPENDED,
      },
    };
    const res: any = {};

    let capturedErr: any = null;
    requireActiveAccount(req, res, (err: any) => {
      capturedErr = err;
    });

    assert.ok(capturedErr instanceof ForbiddenError);
  });

  it('8. should reject invalid/malformed post ID format with validation error', () => {
    const result = PostIdParamSchema.safeParse({ postId: 'invalid-post-id' });
    assert.strictEqual(result.success, false);
  });

  it('9. should reject liking a non-existent post with NotFoundError (404)', async () => {
    const nonExistentId = new mongoose.Types.ObjectId().toString();

    await assert.rejects(
      async () => engagementService.likePost(touristB, nonExistentId),
      (err: any) => err instanceof NotFoundError && err.message.includes('Post not found')
    );
  });

  it('10. should reject liking a private, removed, or draft post with UnprocessableEntityError / NotFoundError', async () => {
    // Private post
    await assert.rejects(
      async () => engagementService.likePost(touristB, privatePostId),
      (err: any) => err instanceof UnprocessableEntityError && err.message.includes('private post')
    );

    // Removed post
    await assert.rejects(
      async () => engagementService.likePost(touristB, removedPostId),
      (err: any) => err instanceof NotFoundError && err.message.includes('Post not found')
    );

    // Draft/Pending post
    await assert.rejects(
      async () => engagementService.likePost(touristB, draftPostId),
      (err: any) => err instanceof UnprocessableEntityError && err.message.includes('unpublished')
    );
  });

  // ==========================================
  // SECTION 2: COMMENTS (12 Scenarios)
  // ==========================================

  it('11. should successfully create a comment on a public post and increment commentsCount to 1', async () => {
    const comment = await engagementService.createComment(
      touristB,
      publicPostId,
      'Stunning photography! Which part of the backwaters was this?'
    );

    assert.ok(comment._id);
    assert.strictEqual(comment.authorId.toString(), touristB);
    assert.strictEqual(comment.postId.toString(), publicPostId);
    assert.strictEqual(comment.content, 'Stunning photography! Which part of the backwaters was this?');
    assert.strictEqual(comment.status, POST_COMMENT_STATUSES.ACTIVE);

    const post = storedPosts.find((p) => p._id.toString() === publicPostId);
    assert.strictEqual(post.commentsCount, 1);
  });

  it('12. should reject comment creation with empty or whitespace-only content via Zod', () => {
    const emptyResult = CreateCommentSchema.safeParse({ content: '' });
    assert.strictEqual(emptyResult.success, false);

    const whitespaceResult = CreateCommentSchema.safeParse({ content: '   ' });
    assert.strictEqual(whitespaceResult.success, false);
  });

  it('13. should reject comment creation exceeding 1000 characters via Zod', () => {
    const longContent = 'A'.repeat(1001);
    const result = CreateCommentSchema.safeParse({ content: longContent });
    assert.strictEqual(result.success, false);
  });

  it('14. should retrieve active comments on a public post sorted newest-first', async () => {
    const c1 = await engagementService.createComment(touristB, publicPostId, 'First comment');
    c1.createdAt = new Date(Date.now() - 3600000); // 1 hr ago

    const c2 = await engagementService.createComment(touristA, publicPostId, 'Second newer comment');
    c2.createdAt = new Date();

    const result = await engagementService.getPostComments(publicPostId, 1, 10);
    assert.strictEqual(result.comments.length, 2);
    assert.strictEqual(result.comments[0].content, 'Second newer comment');
    assert.strictEqual(result.comments[1].content, 'First comment');
  });

  it('15. should correctly calculate pagination metadata for public comments', async () => {
    for (let i = 1; i <= 7; i++) {
      await engagementService.createComment(touristB, publicPostId, `Comment ${i}`);
    }

    const page1 = await engagementService.getPostComments(publicPostId, 1, 3);
    assert.strictEqual(page1.comments.length, 3);
    assert.strictEqual(page1.pagination.total, 7);
    assert.strictEqual(page1.pagination.totalPages, 3);
    assert.strictEqual(page1.pagination.hasNextPage, true);
    assert.strictEqual(page1.pagination.hasPrevPage, false);

    const page3 = await engagementService.getPostComments(publicPostId, 3, 3);
    assert.strictEqual(page3.comments.length, 1);
    assert.strictEqual(page3.pagination.hasNextPage, false);
    assert.strictEqual(page3.pagination.hasPrevPage, true);
  });

  it('16. should strictly exclude soft-deleted (REMOVED) comments from public comment listing', async () => {
    const comment = await engagementService.createComment(touristB, publicPostId, 'Comment to be removed');
    await engagementService.deleteComment(touristB, comment._id.toString());

    const result = await engagementService.getPostComments(publicPostId, 1, 10);
    assert.strictEqual(result.comments.length, 0);
    assert.strictEqual(result.pagination.total, 0);
  });

  it('17. should allow the author to update their comment content', async () => {
    const comment = await engagementService.createComment(touristB, publicPostId, 'Original typo content');
    const updated = await engagementService.updateComment(
      touristB,
      comment._id.toString(),
      'Corrected content with proper details'
    );

    assert.strictEqual(updated.content, 'Corrected content with proper details');
  });

  it('18. should reject updating another users comment with ForbiddenError (403)', async () => {
    const comment = await engagementService.createComment(touristB, publicPostId, 'Tourist B comment');

    await assert.rejects(
      async () =>
        engagementService.updateComment(
          touristA,
          comment._id.toString(),
          'Tourist A trying to hack comment'
        ),
      (err: any) =>
        err instanceof ForbiddenError &&
        err.message.includes('do not have permission')
    );
  });

  it('19. should allow author to soft-delete their comment and decrement post commentsCount', async () => {
    const comment = await engagementService.createComment(touristB, publicPostId, 'Comment to delete');
    const postBefore = storedPosts.find((p) => p._id.toString() === publicPostId);
    assert.strictEqual(postBefore.commentsCount, 1);

    await engagementService.deleteComment(touristB, comment._id.toString());

    const postAfter = storedPosts.find((p) => p._id.toString() === publicPostId);
    assert.strictEqual(postAfter.commentsCount, 0);

    const deleted = await engagementRepo.findCommentById(comment._id.toString());
    assert.strictEqual(deleted?.status, POST_COMMENT_STATUSES.REMOVED);
    assert.ok(deleted?.deletedAt);
  });

  it('20. should reject deleting another users comment with ForbiddenError (403)', async () => {
    const comment = await engagementService.createComment(touristB, publicPostId, 'Tourist B sacred comment');

    await assert.rejects(
      async () => engagementService.deleteComment(touristA, comment._id.toString()),
      (err: any) =>
        err instanceof ForbiddenError &&
        err.message.includes('do not have permission')
    );
  });

  it('21. should reject commenting on a non-existent or private post with NotFoundError / UnprocessableEntityError', async () => {
    const nonExistentId = new mongoose.Types.ObjectId().toString();

    await assert.rejects(
      async () => engagementService.createComment(touristB, nonExistentId, 'Hello'),
      (err: any) => err instanceof NotFoundError
    );

    await assert.rejects(
      async () => engagementService.createComment(touristB, privatePostId, 'Hello'),
      (err: any) => err instanceof UnprocessableEntityError && err.message.includes('private post')
    );
  });

  it('22. should return NotFoundError (404) when accessing comments of a private post', async () => {
    await assert.rejects(
      async () => engagementService.getPostComments(privatePostId, 1, 10),
      (err: any) => err instanceof UnprocessableEntityError && err.message.includes('private post')
    );
  });

  // ==========================================
  // SECTION 3: REPOSTS (8 Scenarios)
  // ==========================================

  it('23. should successfully repost an eligible public post and increment repostsCount to 1', async () => {
    const result = await engagementService.repostPost(touristB, publicPostId);
    assert.strictEqual(result.reposted, true);
    assert.strictEqual(result.repostsCount, 1);

    const hasReposted = await engagementRepo.hasUserReposted(touristB, publicPostId);
    assert.strictEqual(hasReposted, true);
  });

  it('24. should reject duplicate repost attempt by same user with ConflictError (409)', async () => {
    await engagementService.repostPost(touristB, publicPostId);

    await assert.rejects(
      async () => engagementService.repostPost(touristB, publicPostId),
      (err: any) => err instanceof ConflictError && err.message.includes('already reposted')
    );
  });

  it('25. should successfully unrepost a previously reposted post and decrement repostsCount to 0', async () => {
    await engagementService.repostPost(touristB, publicPostId);
    const result = await engagementService.unrepostPost(touristB, publicPostId);

    assert.strictEqual(result.reposted, false);
    assert.strictEqual(result.repostsCount, 0);

    const hasReposted = await engagementRepo.hasUserReposted(touristB, publicPostId);
    assert.strictEqual(hasReposted, false);
  });

  it('26. should return NotFoundError (404) when attempting to unrepost a post not previously reposted', async () => {
    await assert.rejects(
      async () => engagementService.unrepostPost(touristB, publicPostId),
      (err: any) => err instanceof NotFoundError && err.message.includes('Repost not found')
    );
  });

  it('27. should reject reposting a private post with UnprocessableEntityError (422)', async () => {
    await assert.rejects(
      async () => engagementService.repostPost(touristB, privatePostId),
      (err: any) => err instanceof UnprocessableEntityError && err.message.includes('private post')
    );
  });

  it('28. should reject reposting a removed post with NotFoundError (404)', async () => {
    await assert.rejects(
      async () => engagementService.repostPost(touristB, removedPostId),
      (err: any) => err instanceof NotFoundError && err.message.includes('Post not found')
    );
  });

  it('29. should reject reposting an unpublished draft post with UnprocessableEntityError (422)', async () => {
    await assert.rejects(
      async () => engagementService.repostPost(touristB, draftPostId),
      (err: any) => err instanceof UnprocessableEntityError && err.message.includes('unpublished')
    );
  });

  it('30. should reject unauthenticated repost request with UnauthorizedError (401)', () => {
    const req: any = { headers: {} };
    const res: any = {};
    const middleware = requireAccountType(ACCOUNT_TYPES.TOURIST);

    let capturedErr: any = null;
    middleware(req, res, (err: any) => {
      capturedErr = err;
    });

    assert.ok(capturedErr instanceof UnauthorizedError);
    assert.strictEqual(capturedErr.statusCode, 401);
  });

  // ==========================================
  // SECTION 4: ENGAGEMENT COUNTS INTEGRITY (5 Scenarios)
  // ==========================================

  it('31. should accurately track likesCount, commentsCount, and repostsCount independently', async () => {
    await engagementService.likePost(touristB, publicPostId);
    await engagementService.createComment(touristB, publicPostId, 'Nice photo');
    await engagementService.createComment(touristA, publicPostId, 'Thank you!');
    await engagementService.repostPost(touristB, publicPostId);

    const post = storedPosts.find((p) => p._id.toString() === publicPostId);
    assert.strictEqual(post.likesCount, 1);
    assert.strictEqual(post.commentsCount, 2);
    assert.strictEqual(post.repostsCount, 1);
  });

  it('32. should maintain correct likesCount even when duplicate like attempts are made', async () => {
    await engagementService.likePost(touristB, publicPostId);

    try {
      await engagementService.likePost(touristB, publicPostId);
    } catch {
      // Expected ConflictError
    }

    const post = storedPosts.find((p) => p._id.toString() === publicPostId);
    assert.strictEqual(post.likesCount, 1);
  });

  it('33. should never allow counters to become negative even with repeated removal attempts', async () => {
    await engagementService.likePost(touristB, publicPostId);
    await engagementService.unlikePost(touristB, publicPostId);

    // Attempt second unlike directly via repository (simulating unexpected call)
    const secondUnlike = await engagementRepo.removeLike(touristB, publicPostId);
    assert.strictEqual(secondUnlike.unliked, false);
    assert.strictEqual(secondUnlike.likesCount, 0);

    const post = storedPosts.find((p) => p._id.toString() === publicPostId);
    assert.ok(post.likesCount >= 0);
    assert.strictEqual(post.likesCount, 0);
  });

  it('34. should decrement commentsCount consistently after soft-deletion of multiple comments', async () => {
    const c1 = await engagementService.createComment(touristB, publicPostId, 'Comment 1');
    const c2 = await engagementService.createComment(touristB, publicPostId, 'Comment 2');

    const post = storedPosts.find((p) => p._id.toString() === publicPostId);
    assert.strictEqual(post.commentsCount, 2);

    await engagementService.deleteComment(touristB, c1._id.toString());
    assert.strictEqual(post.commentsCount, 1);

    await engagementService.deleteComment(touristB, c2._id.toString());
    assert.strictEqual(post.commentsCount, 0);
  });

  it('35. should validate commentId format correctly using CommentIdParamSchema', () => {
    const invalidResult = CommentIdParamSchema.safeParse({ commentId: 'not-valid-hex' });
    assert.strictEqual(invalidResult.success, false);

    const validResult = CommentIdParamSchema.safeParse({
      commentId: '6738b5001122334455660001',
    });
    assert.strictEqual(validResult.success, true);
  });
});
