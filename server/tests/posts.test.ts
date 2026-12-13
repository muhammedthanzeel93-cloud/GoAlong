/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  ACCOUNT_TYPES,
  ACCOUNT_STATUSES,
  POST_VISIBILITIES,
  POST_STATUSES,
  DESTINATION_VERIFICATION_STATUSES,
  DESTINATION_PUBLICATION_STATUSES,
} from '@keram/constants';
import { PostModel } from '../src/modules/posts/post.model.js';
import { PostRepository } from '../src/modules/posts/post.repository.js';
import { PostService } from '../src/modules/posts/post.service.js';
import {
  CreatePostSchema,
  PostIdParamSchema,
} from '../src/modules/posts/post.validation.js';
import {
  requireAccountType,
  requireActiveAccount,
} from '../src/middlewares/authorization.middleware.js';
import {
  UnauthorizedError,
  ForbiddenError,
  UnprocessableEntityError,
} from '../src/shared/errors/index.js';
import type {
  IPostDocument,
  IPostWithPopulatedDetails,
  PaginatedPostsResult,
  PostStatus,
} from '../src/modules/posts/post.types.js';

describe('Day 13: Social Feed Architecture & Post Management Test Suite', () => {
  let storedPosts: IPostDocument[];
  let storedMedia: any[];
  let storedDestinations: any[];

  class MockPostRepository extends PostRepository {
    public override async createPost(data: Partial<IPostDocument>): Promise<IPostDocument> {
      const doc = new PostModel({
        _id: new mongoose.Types.ObjectId(),
        createdAt: new Date(),
        updatedAt: new Date(),
        publishedAt: data.status === POST_STATUSES.PUBLISHED ? new Date() : null,
        deletedAt: null,
        ...data,
      }) as IPostDocument;
      storedPosts.push(doc);
      return doc;
    }

    public override async findPostById(postId: string): Promise<IPostDocument | null> {
      if (!mongoose.Types.ObjectId.isValid(postId)) return null;
      const found = storedPosts.find(
        (p) => p._id.toString() === postId && p.deletedAt === null
      );
      return found || null;
    }

    public override async findPublicPostById(
      postId: string
    ): Promise<IPostWithPopulatedDetails | null> {
      if (!mongoose.Types.ObjectId.isValid(postId)) return null;
      const found = storedPosts.find(
        (p) =>
          p._id.toString() === postId &&
          p.visibility === POST_VISIBILITIES.PUBLIC &&
          p.status === POST_STATUSES.PUBLISHED &&
          p.deletedAt === null
      );
      if (!found) return null;

      const mediaDocs = (found.mediaIds || []).map((mId) => {
        const m = storedMedia.find((sm) => sm._id.toString() === mId.toString());
        return m
          ? {
              _id: m._id.toString(),
              url: m.url,
              altText: m.altText,
              mimeType: m.mimeType,
              width: m.width,
              height: m.height,
            }
          : { _id: mId.toString(), url: 'https://example.com/media.jpg', mimeType: 'image/jpeg' };
      });

      let destinationSummary = null;
      if (found.destinationId) {
        const d = storedDestinations.find(
          (sd) => sd._id.toString() === found.destinationId!.toString()
        );
        if (d) {
          destinationSummary = {
            _id: d._id.toString(),
            name: d.name,
            slug: d.slug,
            district: d.district,
          };
        }
      }

      return {
        _id: found._id.toString(),
        author: {
          _id: found.authorId.toString(),
          fullName: 'Test Tourist',
          profileImage: null,
        },
        content: found.content,
        media: mediaDocs,
        destination: destinationSummary,
        visibility: found.visibility,
        status: found.status,
        likesCount: found.likesCount || 0,
        commentsCount: found.commentsCount || 0,
        repostsCount: found.repostsCount || 0,
        publishedAt: found.publishedAt,
        createdAt: found.createdAt,
        updatedAt: found.updatedAt,
      };
    }

    public override async findPublicFeed(
      page = 1,
      limit = 10
    ): Promise<PaginatedPostsResult<IPostWithPopulatedDetails>> {
      const eligible = storedPosts
        .filter(
          (p) =>
            p.visibility === POST_VISIBILITIES.PUBLIC &&
            p.status === POST_STATUSES.PUBLISHED &&
            p.deletedAt === null
        )
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

      const total = eligible.length;
      const skip = (page - 1) * limit;
      const paged = eligible.slice(skip, skip + limit);
      const totalPages = Math.ceil(total / limit) || 1;

      const populatedPosts: IPostWithPopulatedDetails[] = paged.map((found) => {
        const mediaDocs = (found.mediaIds || []).map((mId) => {
          const m = storedMedia.find((sm) => sm._id.toString() === mId.toString());
          return m
            ? {
                _id: m._id.toString(),
                url: m.url,
                altText: m.altText,
                mimeType: m.mimeType,
                width: m.width,
                height: m.height,
              }
            : { _id: mId.toString(), url: 'https://example.com/media.jpg', mimeType: 'image/jpeg' };
        });

        let destinationSummary = null;
        if (found.destinationId) {
          const d = storedDestinations.find(
            (sd) => sd._id.toString() === found.destinationId!.toString()
          );
          if (d) {
            destinationSummary = {
              _id: d._id.toString(),
              name: d.name,
              slug: d.slug,
              district: d.district,
            };
          }
        }

        return {
          _id: found._id.toString(),
          author: {
            _id: found.authorId.toString(),
            fullName: 'Test Tourist',
            profileImage: null,
          },
          content: found.content,
          media: mediaDocs,
          destination: destinationSummary,
          visibility: found.visibility,
          status: found.status,
          likesCount: found.likesCount || 0,
          commentsCount: found.commentsCount || 0,
          repostsCount: found.repostsCount || 0,
          publishedAt: found.publishedAt,
          createdAt: found.createdAt,
          updatedAt: found.updatedAt,
        };
      });

      return {
        posts: populatedPosts,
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

    public override async findPostsByAuthor(
      authorId: string,
      page = 1,
      limit = 10,
      status?: PostStatus
    ): Promise<PaginatedPostsResult<IPostDocument>> {
      const eligible = storedPosts
        .filter((p) => {
          const matchesAuthor = p.authorId.toString() === authorId;
          const notDeleted = p.deletedAt === null;
          const matchesStatus = status ? p.status === status : true;
          return matchesAuthor && notDeleted && matchesStatus;
        })
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

      const total = eligible.length;
      const skip = (page - 1) * limit;
      const paged = eligible.slice(skip, skip + limit);
      const totalPages = Math.ceil(total / limit) || 1;

      return {
        posts: paged,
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

    public override async updatePost(
      postId: string,
      updateData: Partial<IPostDocument>
    ): Promise<IPostDocument | null> {
      const index = storedPosts.findIndex(
        (p) => p._id.toString() === postId && p.deletedAt === null
      );
      if (index === -1) return null;

      const existing = storedPosts[index];
      const updated = Object.assign(existing, updateData, { updatedAt: new Date() });
      storedPosts[index] = updated;
      return updated;
    }

    public override async softDeletePost(postId: string): Promise<IPostDocument | null> {
      const index = storedPosts.findIndex(
        (p) => p._id.toString() === postId && p.deletedAt === null
      );
      if (index === -1) return null;

      const existing = storedPosts[index];
      existing.deletedAt = new Date();
      existing.status = POST_STATUSES.REMOVED;
      storedPosts[index] = existing;
      return existing;
    }
  }

  let postRepo: MockPostRepository;
  let postService: PostService;

  const mockTouristId = new mongoose.Types.ObjectId().toString();
  const mockOtherTouristId = new mongoose.Types.ObjectId().toString();
  const mockMediaId = new mongoose.Types.ObjectId().toString();
  const mockOtherMediaId = new mongoose.Types.ObjectId().toString();
  const mockDestinationId = new mongoose.Types.ObjectId().toString();
  const mockUnpublishedDestinationId = new mongoose.Types.ObjectId().toString();

  const MockMediaModel: any = {
    findById: (id: string) => ({
      exec: async () => storedMedia.find((m) => m._id.toString() === id.toString()) || null,
    }),
  };

  const MockDestinationModel: any = {
    findById: (id: string) => ({
      exec: async () =>
        storedDestinations.find((d) => d._id.toString() === id.toString()) || null,
    }),
  };

  beforeEach(() => {
    storedPosts = [];

    storedMedia = [
      {
        _id: new mongoose.Types.ObjectId(mockMediaId),
        uploaderId: new mongoose.Types.ObjectId(mockTouristId),
        entityType: 'COMMUNITY_POST',
        entityId: new mongoose.Types.ObjectId(),
        storageKey: 'posts/test-image.jpg',
        url: 'https://cdn.keramtourism.gov.in/posts/test-image.jpg',
        mimeType: 'image/jpeg',
        fileSizeBytes: 1024 * 500, // 500 KB
        width: 1200,
        height: 800,
      },
      {
        _id: new mongoose.Types.ObjectId(mockOtherMediaId),
        uploaderId: new mongoose.Types.ObjectId(mockOtherTouristId),
        entityType: 'COMMUNITY_POST',
        entityId: new mongoose.Types.ObjectId(),
        storageKey: 'posts/other-image.jpg',
        url: 'https://cdn.keramtourism.gov.in/posts/other-image.jpg',
        mimeType: 'image/jpeg',
        fileSizeBytes: 1024 * 500,
      },
    ];

    storedDestinations = [
      {
        _id: new mongoose.Types.ObjectId(mockDestinationId),
        name: 'Munnar Tea Gardens',
        slug: 'munnar-tea-gardens',
        district: 'Idukki',
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
      },
      {
        _id: new mongoose.Types.ObjectId(mockUnpublishedDestinationId),
        name: 'Secret Waterfall',
        slug: 'secret-waterfall',
        district: 'Wayanad',
        verificationStatus: DESTINATION_VERIFICATION_STATUSES.PENDING,
        publicationStatus: DESTINATION_PUBLICATION_STATUSES.DRAFT,
      },
    ];

    postRepo = new MockPostRepository();
    postService = new PostService(postRepo, MockMediaModel, MockDestinationModel);
  });

  // --- 1. Successful Tourist Post Creation ---
  it('1. should successfully create a tourist post with valid parameters', async () => {
    const post = await postService.createPost(mockTouristId, {
      content: 'Exploring the serene tea plantations of Munnar!',
      mediaIds: [mockMediaId],
      destinationId: mockDestinationId,
      visibility: POST_VISIBILITIES.PUBLIC,
    });

    assert.ok(post._id);
    assert.strictEqual(post.authorId.toString(), mockTouristId);
    assert.strictEqual(post.content, 'Exploring the serene tea plantations of Munnar!');
    assert.strictEqual(post.status, POST_STATUSES.PUBLISHED);
    assert.strictEqual(post.visibility, POST_VISIBILITIES.PUBLIC);
    assert.strictEqual(post.mediaIds.length, 1);
    assert.strictEqual(post.destinationId?.toString(), mockDestinationId);
  });

  // --- 2. Unauthenticated Post Creation Rejected ---
  it('2. should reject unauthenticated post creation with UnauthorizedError (401)', () => {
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

  // --- 3. Business Account Post Creation Rejected ---
  it('3. should reject business account post creation with ForbiddenError (403)', () => {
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

  // --- 4. Suspended Account Post Creation Rejected ---
  it('4. should reject suspended account post creation with ForbiddenError (403)', () => {
    const req: any = {
      user: {
        id: mockTouristId,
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
    assert.ok(capturedErr.message.includes('suspended'));
  });

  // --- 5. Missing Content Validation ---
  it('5. should reject post creation with missing or empty content via Zod validation', () => {
    const emptyResult = CreatePostSchema.safeParse({ content: '' });
    assert.strictEqual(emptyResult.success, false);

    const missingResult = CreatePostSchema.safeParse({});
    assert.strictEqual(missingResult.success, false);
  });

  // --- 6. Invalid Visibility Rejected ---
  it('6. should reject invalid visibility values', () => {
    const result = CreatePostSchema.safeParse({
      content: 'Valid content',
      visibility: 'EVERYONE_IN_THE_WORLD',
    });
    assert.strictEqual(result.success, false);
  });

  // --- 7. Invalid Status Injection Rejected ---
  it('7. should reject client injection of status field in request body', () => {
    const result = CreatePostSchema.safeParse({
      content: 'Attempting to inject status',
      status: 'PUBLISHED',
    });
    assert.strictEqual(result.success, false);
  });

  // --- 8. Client-Supplied authorId Rejected ---
  it('8. should reject client-supplied authorId in request body', () => {
    const result = CreatePostSchema.safeParse({
      content: 'Attempting to spoof author',
      authorId: '673891001122334455667788',
    });
    assert.strictEqual(result.success, false);
  });

  // --- 9. Successful Text-Only Post ---
  it('9. should create a valid text-only post without media or destination', async () => {
    const post = await postService.createPost(mockTouristId, {
      content: 'Just arrived in Fort Kochi. The sea breeze is soothing.',
    });

    assert.ok(post._id);
    assert.strictEqual(post.mediaIds.length, 0);
    assert.strictEqual(post.destinationId, null);
    assert.strictEqual(post.visibility, POST_VISIBILITIES.PUBLIC);
  });

  // --- 10. Successful Image-Associated Post ---
  it('10. should create an image-associated post when media is verified', async () => {
    const post = await postService.createPost(mockTouristId, {
      content: 'Photo from Athirappilly waterfalls!',
      mediaIds: [mockMediaId],
    });

    assert.strictEqual(post.mediaIds.length, 1);
    assert.strictEqual(post.mediaIds[0].toString(), mockMediaId);
  });

  // --- 11. Invalid Media Reference Rejected ---
  it('11. should reject post creation referencing a non-existent media asset', async () => {
    const nonExistentMediaId = new mongoose.Types.ObjectId().toString();

    await assert.rejects(
      async () =>
        postService.createPost(mockTouristId, {
          content: 'Post with phantom media',
          mediaIds: [nonExistentMediaId],
        }),
      (err: any) => err instanceof UnprocessableEntityError && err.message.includes('not found')
    );
  });

  // --- 12. Unauthorized Media Association Rejected ---
  it('12. should reject associating media uploaded by another user with ForbiddenError (403)', async () => {
    await assert.rejects(
      async () =>
        postService.createPost(mockTouristId, {
          content: 'Trying to steal another tourist photo',
          mediaIds: [mockOtherMediaId],
        }),
      (err: any) =>
        err instanceof ForbiddenError &&
        err.message.includes('belonging to another user')
    );
  });

  // --- 13. Invalid Destination Reference Rejected ---
  it('13. should reject post referencing a non-existent destination ID', async () => {
    const nonExistentDestId = new mongoose.Types.ObjectId().toString();

    await assert.rejects(
      async () =>
        postService.createPost(mockTouristId, {
          content: 'Post with non-existent destination',
          destinationId: nonExistentDestId,
        }),
      (err: any) => err instanceof UnprocessableEntityError && err.message.includes('not found')
    );
  });

  // --- 14. Unpublished Destination Association Rejected ---
  it('14. should reject post associating with an unverified/draft destination', async () => {
    await assert.rejects(
      async () =>
        postService.createPost(mockTouristId, {
          content: 'Post linking to secret draft destination',
          destinationId: mockUnpublishedDestinationId,
        }),
      (err: any) =>
        err instanceof UnprocessableEntityError &&
        err.message.includes('unpublished or unverified')
    );
  });

  // --- 15. Public Feed Returns Published Public Posts ---
  it('15. should include published public posts in the public feed', async () => {
    await postService.createPost(mockTouristId, {
      content: 'Public post 1',
      visibility: POST_VISIBILITIES.PUBLIC,
    });
    await postService.createPost(mockTouristId, {
      content: 'Public post 2',
      visibility: POST_VISIBILITIES.PUBLIC,
    });

    const feed = await postService.getPublicFeed({ page: 1, limit: 10 });
    assert.strictEqual(feed.posts.length, 2);
    assert.strictEqual(feed.pagination.total, 2);
  });

  // --- 16. Public Feed Excludes Private Posts ---
  it('16. should strictly exclude PRIVATE posts from the public feed', async () => {
    await postService.createPost(mockTouristId, {
      content: 'Public post',
      visibility: POST_VISIBILITIES.PUBLIC,
    });
    await postService.createPost(mockTouristId, {
      content: 'Secret personal journal entry',
      visibility: POST_VISIBILITIES.PRIVATE,
    });

    const feed = await postService.getPublicFeed({ page: 1, limit: 10 });
    assert.strictEqual(feed.posts.length, 1);
    assert.strictEqual(feed.posts[0].content, 'Public post');
  });

  // --- 17. Public Feed Excludes Rejected Posts ---
  it('17. should exclude posts with REJECTED status from public feed', async () => {
    const post = await postService.createPost(mockTouristId, {
      content: 'Post that gets rejected',
      visibility: POST_VISIBILITIES.PUBLIC,
    });
    post.status = POST_STATUSES.REJECTED;

    const feed = await postService.getPublicFeed({ page: 1, limit: 10 });
    assert.strictEqual(feed.posts.length, 0);
  });

  // --- 18. Public Feed Excludes Removed (Soft-Deleted) Posts ---
  it('18. should exclude soft-deleted (REMOVED) posts from public feed', async () => {
    const post = await postService.createPost(mockTouristId, {
      content: 'Post to be deleted',
      visibility: POST_VISIBILITIES.PUBLIC,
    });

    await postService.deleteTouristPost(mockTouristId, post._id.toString());

    const feed = await postService.getPublicFeed({ page: 1, limit: 10 });
    assert.strictEqual(feed.posts.length, 0);
  });

  // --- 19. Tourist Can Retrieve Their Own Post ---
  it('19. should allow a tourist to retrieve their own post by ID (even if private)', async () => {
    const post = await postService.createPost(mockTouristId, {
      content: 'Private notes on Alleppey backwaters',
      visibility: POST_VISIBILITIES.PRIVATE,
    });

    const fetched = await postService.getTouristPostById(
      mockTouristId,
      post._id.toString()
    );
    assert.strictEqual(fetched._id.toString(), post._id.toString());
    assert.strictEqual(fetched.visibility, POST_VISIBILITIES.PRIVATE);
  });

  // --- 20. Tourist Cannot Retrieve Another User's Private Post ---
  it('20. should forbid a tourist from retrieving another user post via tourist endpoint (403)', async () => {
    const post = await postService.createPost(mockTouristId, {
      content: 'Tourist A private post',
      visibility: POST_VISIBILITIES.PRIVATE,
    });

    await assert.rejects(
      async () =>
        postService.getTouristPostById(mockOtherTouristId, post._id.toString()),
      (err: any) =>
        err instanceof ForbiddenError &&
        err.message.includes('do not have permission')
    );
  });

  // --- 21. Tourist Can Update Their Own Post ---
  it('21. should allow a tourist to update content and visibility of their own post', async () => {
    const post = await postService.createPost(mockTouristId, {
      content: 'Original draft thought',
      visibility: POST_VISIBILITIES.PRIVATE,
    });

    const updated = await postService.updateTouristPost(
      mockTouristId,
      post._id.toString(),
      {
        content: 'Polished public review of Kumarakom bird sanctuary',
        visibility: POST_VISIBILITIES.PUBLIC,
      }
    );

    assert.strictEqual(
      updated.content,
      'Polished public review of Kumarakom bird sanctuary'
    );
    assert.strictEqual(updated.visibility, POST_VISIBILITIES.PUBLIC);
  });

  // --- 22. Tourist Cannot Update Another User's Post ---
  it('22. should prevent a tourist from updating another user post with ForbiddenError (403)', async () => {
    const post = await postService.createPost(mockTouristId, {
      content: 'Tourist A content',
    });

    await assert.rejects(
      async () =>
        postService.updateTouristPost(
          mockOtherTouristId,
          post._id.toString(),
          { content: 'Hacked content attempt' }
        ),
      (err: any) =>
        err instanceof ForbiddenError &&
        err.message.includes('do not have permission')
    );
  });

  // --- 23. Tourist Can Delete Their Own Post ---
  it('23. should allow a tourist to soft-delete their own post', async () => {
    const post = await postService.createPost(mockTouristId, {
      content: 'Regretted post',
    });

    await postService.deleteTouristPost(mockTouristId, post._id.toString());

    // Should no longer be found by findPostById
    const deleted = await postRepo.findPostById(post._id.toString());
    assert.strictEqual(deleted, null);
  });

  // --- 24. Tourist Cannot Delete Another User's Post ---
  it('24. should prevent a tourist from deleting another user post with ForbiddenError (403)', async () => {
    const post = await postService.createPost(mockTouristId, {
      content: 'Tourist A sacred post',
    });

    await assert.rejects(
      async () =>
        postService.deleteTouristPost(mockOtherTouristId, post._id.toString()),
      (err: any) =>
        err instanceof ForbiddenError &&
        err.message.includes('do not have permission')
    );
  });

  // --- 25. Pagination Works Correctly ---
  it('25. should paginate public feed results accurately with metadata', async () => {
    for (let i = 1; i <= 15; i++) {
      const p = await postService.createPost(mockTouristId, {
        content: `Post number ${i}`,
        visibility: POST_VISIBILITIES.PUBLIC,
      });
      // Stagger createdAt
      p.createdAt = new Date(Date.now() + i * 1000);
    }

    const page1 = await postService.getPublicFeed({ page: 1, limit: 5 });
    assert.strictEqual(page1.posts.length, 5);
    assert.strictEqual(page1.pagination.total, 15);
    assert.strictEqual(page1.pagination.totalPages, 3);
    assert.strictEqual(page1.pagination.hasNextPage, true);
    assert.strictEqual(page1.pagination.hasPrevPage, false);

    const page3 = await postService.getPublicFeed({ page: 3, limit: 5 });
    assert.strictEqual(page3.posts.length, 5);
    assert.strictEqual(page3.pagination.hasNextPage, false);
    assert.strictEqual(page3.pagination.hasPrevPage, true);
  });

  // --- 26. Feed Sorting Works Correctly ---
  it('26. should sort feed newest-first based on createdAt', async () => {
    const older = await postService.createPost(mockTouristId, {
      content: 'Older post from morning',
    });
    older.createdAt = new Date(Date.now() - 3600000); // 1 hour ago

    const newer = await postService.createPost(mockTouristId, {
      content: 'Newer post from evening',
    });
    newer.createdAt = new Date();

    const feed = await postService.getPublicFeed({ page: 1, limit: 10 });
    assert.strictEqual(feed.posts[0]._id.toString(), newer._id.toString());
    assert.strictEqual(feed.posts[1]._id.toString(), older._id.toString());
  });

  // --- 27. Invalid Post ID Returns Safe Error ---
  it('27. should validate post ID parameter format and return validation error', () => {
    const result = PostIdParamSchema.safeParse({ postId: 'not-a-valid-hex-id' });
    assert.strictEqual(result.success, false);

    const validResult = PostIdParamSchema.safeParse({
      postId: '673891001122334455667788',
    });
    assert.strictEqual(validResult.success, true);
  });

  // --- 28. Unexpected Request Fields Are Rejected ---
  it('28. should reject unexpected request fields via strict schema validation', () => {
    const result = CreatePostSchema.safeParse({
      content: 'Legitimate content',
      unexpectedField: 'malicious payload',
      isAdmin: true,
      roles: ['ADMIN'],
    });

    assert.strictEqual(result.success, false);
  });
});
