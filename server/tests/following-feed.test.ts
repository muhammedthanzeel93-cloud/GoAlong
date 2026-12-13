/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  ACCOUNT_TYPES,
  ACCOUNT_STATUSES,
  POST_VISIBILITIES,
  POST_STATUSES,
} from '@keram/constants';
import { PostRepository } from '../src/modules/posts/post.repository.js';
import { PostService } from '../src/modules/posts/post.service.js';
import { FollowRepository } from '../src/modules/users/follow.repository.js';
import { FollowingFeedQuerySchema } from '../src/modules/posts/post.validation.js';
import {
  encodePostCursor,
  decodePostCursor,
} from '../src/modules/posts/post-cursor.util.js';
import {
  requireAccountType,
  requireActiveAccount,
} from '../src/middlewares/authorization.middleware.js';
import {
  ForbiddenError,
  UnauthorizedError,
  ValidationError,
} from '../src/shared/errors/index.js';
import type {
  FollowingFeedResult,
  IFollowingFeedItem,
} from '../src/modules/posts/post.types.js';
import { PostModel } from '../src/modules/posts/post.model.js';

describe('Day 16: Following-Based Feed & Personalized Timeline Test Suite', () => {
  let storedAccounts: any[];
  let storedProfiles: any[];
  let storedFollows: any[];
  let storedPosts: any[];
  let storedMedia: any[];
  let storedDestinations: any[];

  class MockFollowRepository extends FollowRepository {
    public override async findActiveFollowingAccountIds(
      followerId: string
    ): Promise<mongoose.Types.ObjectId[]> {
      const rels = storedFollows.filter(
        (f) => f.followerId.toString() === followerId
      );
      const activeIds: mongoose.Types.ObjectId[] = [];
      for (const rel of rels) {
        const acc = storedAccounts.find(
          (a) => a._id.toString() === rel.followingId.toString()
        );
        if (acc && acc.status === ACCOUNT_STATUSES.ACTIVE) {
          activeIds.push(new mongoose.Types.ObjectId(rel.followingId.toString()));
        }
      }
      return activeIds;
    }
  }

  class MockPostRepository extends PostRepository {
    public override async findFollowingFeed(
      followingAccountIds: mongoose.Types.ObjectId[],
      limit = 20,
      cursor?: string
    ): Promise<FollowingFeedResult> {
      if (followingAccountIds.length === 0) {
        return {
          items: [],
          pagination: {
            nextCursor: null,
            hasMore: false,
          },
        };
      }

      const followingIdStrings = new Set(
        followingAccountIds.map((id) => id.toString())
      );

      // Filter eligible posts:
      // 1. authorId in followingAccountIds
      // 2. visibility in ['PUBLIC', 'FOLLOWERS']
      // 3. status === 'PUBLISHED'
      // 4. deletedAt === null
      let eligible = storedPosts.filter((p) => {
        if (!followingIdStrings.has(p.authorId.toString())) return false;
        if (
          p.visibility !== POST_VISIBILITIES.PUBLIC &&
          p.visibility !== POST_VISIBILITIES.FOLLOWERS
        )
          return false;
        if (p.status !== POST_STATUSES.PUBLISHED) return false;
        if (p.deletedAt !== null && p.deletedAt !== undefined) return false;
        return true;
      });

      // Sort: publishedAt DESC, _id DESC
      eligible.sort((a, b) => {
        const timeA = new Date(a.publishedAt).getTime();
        const timeB = new Date(b.publishedAt).getTime();
        if (timeA !== timeB) {
          return timeB - timeA;
        }
        return b._id.toString().localeCompare(a._id.toString());
      });

      // Apply cursor if present
      if (cursor) {
        const { publishedAt: cursorDate, id: cursorId } = decodePostCursor(cursor);
        const cursorTime = cursorDate.getTime();
        const cursorIdStr = cursorId.toString();

        eligible = eligible.filter((p) => {
          const pTime = new Date(p.publishedAt).getTime();
          const pIdStr = p._id.toString();

          if (pTime < cursorTime) return true;
          if (pTime === cursorTime && pIdStr.localeCompare(cursorIdStr) < 0) {
            return true;
          }
          return false;
        });
      }

      const hasMore = eligible.length > limit;
      const sliced = hasMore ? eligible.slice(0, limit) : eligible;

      let nextCursor: string | null = null;
      if (hasMore && sliced.length > 0) {
        const last = sliced[sliced.length - 1];
        nextCursor = encodePostCursor(last.publishedAt, last._id);
      }

      // Map to DTO with joined author, media, destination
      const items: IFollowingFeedItem[] = sliced.map((p) => {
        const profile = storedProfiles.find(
          (prof) => prof.accountId.toString() === p.authorId.toString()
        );
        const mediaDocs = (p.mediaIds || [])
          .map((mId: any) =>
            storedMedia.find((m) => m._id.toString() === mId.toString())
          )
          .filter(Boolean);

        const destDoc = p.destinationId
          ? storedDestinations.find(
              (d) => d._id.toString() === p.destinationId.toString()
            )
          : null;

        return {
          id: p._id.toString(),
          content: p.content,
          author: {
            id: p.authorId.toString(),
            name: profile?.fullName ?? 'Tourist',
            profileImage: profile?.profileImage ?? null,
          },
          media: mediaDocs.map((m: any) => ({
            id: m._id.toString(),
            url: m.url,
            altText: m.altText ?? null,
            mimeType: m.mimeType,
            width: m.width ?? null,
            height: m.height ?? null,
          })),
          destination: destDoc
            ? {
                id: destDoc._id.toString(),
                name: destDoc.name,
                slug: destDoc.slug,
                district: destDoc.district ?? null,
              }
            : null,
          visibility: p.visibility,
          likesCount: p.likesCount ?? 0,
          commentsCount: p.commentsCount ?? 0,
          repostsCount: p.repostsCount ?? 0,
          publishedAt: p.publishedAt,
        };
      });

      return {
        items,
        pagination: {
          nextCursor,
          hasMore,
        },
      };
    }
  }

  let mockFollowRepo: MockFollowRepository;
  let mockPostRepo: MockPostRepository;
  let postService: PostService;

  let viewerTouristId: string;
  let followedTourist1Id: string;
  let followedTourist2Id: string;
  let nonFollowedTouristId: string;
  let suspendedAuthorId: string;
  let businessAccountId: string;

  beforeEach(() => {
    viewerTouristId = new mongoose.Types.ObjectId().toString();
    followedTourist1Id = new mongoose.Types.ObjectId().toString();
    followedTourist2Id = new mongoose.Types.ObjectId().toString();
    nonFollowedTouristId = new mongoose.Types.ObjectId().toString();
    suspendedAuthorId = new mongoose.Types.ObjectId().toString();
    businessAccountId = new mongoose.Types.ObjectId().toString();

    storedAccounts = [
      {
        _id: new mongoose.Types.ObjectId(viewerTouristId),
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.ACTIVE,
        email: 'viewer@example.com',
      },
      {
        _id: new mongoose.Types.ObjectId(followedTourist1Id),
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.ACTIVE,
        email: 'followed1@example.com',
      },
      {
        _id: new mongoose.Types.ObjectId(followedTourist2Id),
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.ACTIVE,
        email: 'followed2@example.com',
      },
      {
        _id: new mongoose.Types.ObjectId(nonFollowedTouristId),
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.ACTIVE,
        email: 'nonfollowed@example.com',
      },
      {
        _id: new mongoose.Types.ObjectId(suspendedAuthorId),
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.SUSPENDED,
        email: 'suspended@example.com',
      },
      {
        _id: new mongoose.Types.ObjectId(businessAccountId),
        accountType: ACCOUNT_TYPES.BUSINESS,
        status: ACCOUNT_STATUSES.ACTIVE,
        email: 'business@example.com',
      },
    ];

    storedProfiles = [
      {
        _id: new mongoose.Types.ObjectId(),
        accountId: new mongoose.Types.ObjectId(viewerTouristId),
        fullName: 'Viewer Tourist',
        profileImage: null,
      },
      {
        _id: new mongoose.Types.ObjectId(),
        accountId: new mongoose.Types.ObjectId(followedTourist1Id),
        fullName: 'Arun Kumar',
        profileImage: 'https://cdn.example.com/arun.jpg',
      },
      {
        _id: new mongoose.Types.ObjectId(),
        accountId: new mongoose.Types.ObjectId(followedTourist2Id),
        fullName: 'Meera Nair',
        profileImage: 'https://cdn.example.com/meera.jpg',
      },
      {
        _id: new mongoose.Types.ObjectId(),
        accountId: new mongoose.Types.ObjectId(nonFollowedTouristId),
        fullName: 'Rahul Varma',
        profileImage: null,
      },
      {
        _id: new mongoose.Types.ObjectId(),
        accountId: new mongoose.Types.ObjectId(suspendedAuthorId),
        fullName: 'Suspended Tourist',
        profileImage: null,
      },
    ];

    // Viewer follows followedTourist1, followedTourist2, and suspendedAuthor
    storedFollows = [
      {
        _id: new mongoose.Types.ObjectId(),
        followerId: new mongoose.Types.ObjectId(viewerTouristId),
        followingId: new mongoose.Types.ObjectId(followedTourist1Id),
        createdAt: new Date(),
      },
      {
        _id: new mongoose.Types.ObjectId(),
        followerId: new mongoose.Types.ObjectId(viewerTouristId),
        followingId: new mongoose.Types.ObjectId(followedTourist2Id),
        createdAt: new Date(),
      },
      {
        _id: new mongoose.Types.ObjectId(),
        followerId: new mongoose.Types.ObjectId(viewerTouristId),
        followingId: new mongoose.Types.ObjectId(suspendedAuthorId),
        createdAt: new Date(),
      },
    ];

    storedMedia = [];
    storedDestinations = [];
    storedPosts = [];

    mockFollowRepo = new MockFollowRepository();
    mockPostRepo = new MockPostRepository();

    postService = new PostService(
      mockPostRepo,
      null as any,
      null as any,
      mockFollowRepo
    );
  });

  // ==========================================
  // SECTION 1: AUTHENTICATION & ACCESS CONTROL
  // ==========================================

  it('1. should allow an authenticated active tourist to retrieve their following feed', async () => {
    // Add 1 public published post from followed1
    storedPosts.push({
      _id: new mongoose.Types.ObjectId(),
      authorId: new mongoose.Types.ObjectId(followedTourist1Id),
      content: 'Beautiful morning in Munnar tea gardens!',
      visibility: POST_VISIBILITIES.PUBLIC,
      status: POST_STATUSES.PUBLISHED,
      publishedAt: new Date(),
      deletedAt: null,
      likesCount: 5,
      commentsCount: 2,
      repostsCount: 1,
    });

    const result = await postService.getFollowingFeed(viewerTouristId, { limit: 20 });
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0]?.content, 'Beautiful morning in Munnar tea gardens!');
    assert.equal(result.items[0]?.author.name, 'Arun Kumar');
    assert.equal(result.pagination.hasMore, false);
    assert.equal(result.pagination.nextCursor, null);
  });

  it('2. should reject unauthenticated request with 401 Unauthorized via middleware', () => {
    const req: any = {};
    const res: any = {};
    let capturedErr: any = null;

    const middleware = requireAccountType(ACCOUNT_TYPES.TOURIST);
    middleware(req, res, (err: any) => {
      capturedErr = err;
    });

    assert.ok(capturedErr instanceof UnauthorizedError);
    assert.equal(capturedErr.statusCode, 401);
  });

  it('3. should reject business accounts with 403 Forbidden via requireAccountType middleware', () => {
    const req: any = {
      user: {
        id: businessAccountId,
        accountType: ACCOUNT_TYPES.BUSINESS,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    };
    const res: any = {};
    let capturedErr: any = null;

    const middleware = requireAccountType(ACCOUNT_TYPES.TOURIST);
    middleware(req, res, (err: any) => {
      capturedErr = err;
    });

    assert.ok(capturedErr instanceof ForbiddenError);
    assert.equal(capturedErr.statusCode, 403);
  });

  it('4. should reject suspended accounts via requireActiveAccount middleware with 403 Forbidden', () => {
    const req: any = {
      user: {
        id: suspendedAuthorId,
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
    assert.equal(capturedErr.statusCode, 403);
  });

  // ==========================================
  // SECTION 2: FOLLOW-BASED FILTERING
  // ==========================================

  it('5. should include posts from followed accounts in the timeline', async () => {
    storedPosts.push({
      _id: new mongoose.Types.ObjectId(),
      authorId: new mongoose.Types.ObjectId(followedTourist1Id),
      content: 'Post by followed 1',
      visibility: POST_VISIBILITIES.PUBLIC,
      status: POST_STATUSES.PUBLISHED,
      publishedAt: new Date(),
      deletedAt: null,
    });
    storedPosts.push({
      _id: new mongoose.Types.ObjectId(),
      authorId: new mongoose.Types.ObjectId(followedTourist2Id),
      content: 'Post by followed 2',
      visibility: POST_VISIBILITIES.PUBLIC,
      status: POST_STATUSES.PUBLISHED,
      publishedAt: new Date(),
      deletedAt: null,
    });

    const result = await postService.getFollowingFeed(viewerTouristId, { limit: 20 });
    assert.equal(result.items.length, 2);
    const authors = result.items.map((i) => i.author.id);
    assert.ok(authors.includes(followedTourist1Id));
    assert.ok(authors.includes(followedTourist2Id));
  });

  it('6. should strictly exclude posts from accounts that the tourist does NOT follow', async () => {
    storedPosts.push({
      _id: new mongoose.Types.ObjectId(),
      authorId: new mongoose.Types.ObjectId(nonFollowedTouristId),
      content: 'Post by non-followed tourist',
      visibility: POST_VISIBILITIES.PUBLIC,
      status: POST_STATUSES.PUBLISHED,
      publishedAt: new Date(),
      deletedAt: null,
    });

    const result = await postService.getFollowingFeed(viewerTouristId, { limit: 20 });
    assert.equal(result.items.length, 0);
  });

  it('7. should include PUBLIC + PUBLISHED posts from followed authors', async () => {
    storedPosts.push({
      _id: new mongoose.Types.ObjectId(),
      authorId: new mongoose.Types.ObjectId(followedTourist1Id),
      content: 'Public post',
      visibility: POST_VISIBILITIES.PUBLIC,
      status: POST_STATUSES.PUBLISHED,
      publishedAt: new Date(),
      deletedAt: null,
    });

    const result = await postService.getFollowingFeed(viewerTouristId, { limit: 20 });
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0]?.visibility, POST_VISIBILITIES.PUBLIC);
  });

  it('8. should include FOLLOWERS + PUBLISHED posts because the viewer is an actual follower', async () => {
    storedPosts.push({
      _id: new mongoose.Types.ObjectId(),
      authorId: new mongoose.Types.ObjectId(followedTourist1Id),
      content: 'Followers-only post',
      visibility: POST_VISIBILITIES.FOLLOWERS,
      status: POST_STATUSES.PUBLISHED,
      publishedAt: new Date(),
      deletedAt: null,
    });

    const result = await postService.getFollowingFeed(viewerTouristId, { limit: 20 });
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0]?.visibility, POST_VISIBILITIES.FOLLOWERS);
  });

  // ==========================================
  // SECTION 3: VISIBILITY & ELIGIBILITY ENFORCEMENT
  // ==========================================

  it('9. should NEVER include PRIVATE posts in the following feed even from followed authors', async () => {
    storedPosts.push({
      _id: new mongoose.Types.ObjectId(),
      authorId: new mongoose.Types.ObjectId(followedTourist1Id),
      content: 'Private notes from followed tourist',
      visibility: POST_VISIBILITIES.PRIVATE,
      status: POST_STATUSES.PUBLISHED,
      publishedAt: new Date(),
      deletedAt: null,
    });

    const result = await postService.getFollowingFeed(viewerTouristId, { limit: 20 });
    assert.equal(result.items.length, 0);
  });

  it('10. should exclude PENDING posts from the following feed', async () => {
    storedPosts.push({
      _id: new mongoose.Types.ObjectId(),
      authorId: new mongoose.Types.ObjectId(followedTourist1Id),
      content: 'Pending moderation post',
      visibility: POST_VISIBILITIES.PUBLIC,
      status: POST_STATUSES.PENDING,
      publishedAt: null,
      deletedAt: null,
    });

    const result = await postService.getFollowingFeed(viewerTouristId, { limit: 20 });
    assert.equal(result.items.length, 0);
  });

  it('11. should exclude REJECTED posts from the following feed', async () => {
    storedPosts.push({
      _id: new mongoose.Types.ObjectId(),
      authorId: new mongoose.Types.ObjectId(followedTourist1Id),
      content: 'Rejected post content',
      visibility: POST_VISIBILITIES.PUBLIC,
      status: POST_STATUSES.REJECTED,
      publishedAt: null,
      deletedAt: null,
    });

    const result = await postService.getFollowingFeed(viewerTouristId, { limit: 20 });
    assert.equal(result.items.length, 0);
  });

  it('12. should exclude REMOVED posts from the following feed', async () => {
    storedPosts.push({
      _id: new mongoose.Types.ObjectId(),
      authorId: new mongoose.Types.ObjectId(followedTourist1Id),
      content: 'Removed post content',
      visibility: POST_VISIBILITIES.PUBLIC,
      status: POST_STATUSES.REMOVED,
      publishedAt: new Date(),
      deletedAt: null,
    });

    const result = await postService.getFollowingFeed(viewerTouristId, { limit: 20 });
    assert.equal(result.items.length, 0);
  });

  it('13. should exclude soft-deleted posts (deletedAt != null) from the following feed', async () => {
    storedPosts.push({
      _id: new mongoose.Types.ObjectId(),
      authorId: new mongoose.Types.ObjectId(followedTourist1Id),
      content: 'Soft deleted post',
      visibility: POST_VISIBILITIES.PUBLIC,
      status: POST_STATUSES.PUBLISHED,
      publishedAt: new Date(),
      deletedAt: new Date(),
    });

    const result = await postService.getFollowingFeed(viewerTouristId, { limit: 20 });
    assert.equal(result.items.length, 0);
  });

  it('14. should exclude posts from suspended or deactivated authors', async () => {
    // Post by suspendedAuthorId
    storedPosts.push({
      _id: new mongoose.Types.ObjectId(),
      authorId: new mongoose.Types.ObjectId(suspendedAuthorId),
      content: 'Post by suspended author',
      visibility: POST_VISIBILITIES.PUBLIC,
      status: POST_STATUSES.PUBLISHED,
      publishedAt: new Date(),
      deletedAt: null,
    });

    const result = await postService.getFollowingFeed(viewerTouristId, { limit: 20 });
    assert.equal(result.items.length, 0);
  });

  it('15. should return an empty result immediately when tourist follows nobody', async () => {
    // Clear all follows for viewer
    storedFollows = [];

    const result = await postService.getFollowingFeed(viewerTouristId, { limit: 20 });
    assert.deepEqual(result.items, []);
    assert.equal(result.pagination.nextCursor, null);
    assert.equal(result.pagination.hasMore, false);
  });

  // ==========================================
  // SECTION 4: CURSOR-BASED PAGINATION
  // ==========================================

  it('16. should paginate cleanly across pages without duplicate posts', async () => {
    const baseTime = 1731750000000;
    // Create 5 posts with descending timestamps
    for (let i = 0; i < 5; i++) {
      storedPosts.push({
        _id: new mongoose.Types.ObjectId(),
        authorId: new mongoose.Types.ObjectId(followedTourist1Id),
        content: `Post #${i + 1}`,
        visibility: POST_VISIBILITIES.PUBLIC,
        status: POST_STATUSES.PUBLISHED,
        publishedAt: new Date(baseTime + (5 - i) * 10000),
        deletedAt: null,
      });
    }

    // Page 1: limit 2
    const page1 = await postService.getFollowingFeed(viewerTouristId, { limit: 2 });
    assert.equal(page1.items.length, 2);
    assert.equal(page1.items[0]?.content, 'Post #1');
    assert.equal(page1.items[1]?.content, 'Post #2');
    assert.equal(page1.pagination.hasMore, true);
    assert.ok(page1.pagination.nextCursor);

    // Page 2: limit 2 using cursor
    const page2 = await postService.getFollowingFeed(viewerTouristId, {
      limit: 2,
      cursor: page1.pagination.nextCursor!,
    });
    assert.equal(page2.items.length, 2);
    assert.equal(page2.items[0]?.content, 'Post #3');
    assert.equal(page2.items[1]?.content, 'Post #4');
    assert.equal(page2.pagination.hasMore, true);
    assert.ok(page2.pagination.nextCursor);

    // Page 3: limit 2 using cursor (last post)
    const page3 = await postService.getFollowingFeed(viewerTouristId, {
      limit: 2,
      cursor: page2.pagination.nextCursor!,
    });
    assert.equal(page3.items.length, 1);
    assert.equal(page3.items[0]?.content, 'Post #5');
    assert.equal(page3.pagination.hasMore, false);
    assert.equal(page3.pagination.nextCursor, null);

    // Verify zero intersection between page1 and page2
    const page1Ids = page1.items.map((i) => i.id);
    const page2Ids = page2.items.map((i) => i.id);
    for (const id of page2Ids) {
      assert.equal(page1Ids.includes(id), false);
    }
  });

  it('17. should handle posts with identical publishedAt timestamps using _id tie-breaker without skips or duplicates', async () => {
    const identicalTime = new Date('2026-11-16T12:00:00.000Z');
    const id1 = new mongoose.Types.ObjectId('673752e22a4c140cb0321a01');
    const id2 = new mongoose.Types.ObjectId('673752e22a4c140cb0321a02');
    const id3 = new mongoose.Types.ObjectId('673752e22a4c140cb0321a03');

    storedPosts.push({
      _id: id1,
      authorId: new mongoose.Types.ObjectId(followedTourist1Id),
      content: 'Post A',
      visibility: POST_VISIBILITIES.PUBLIC,
      status: POST_STATUSES.PUBLISHED,
      publishedAt: identicalTime,
      deletedAt: null,
    });
    storedPosts.push({
      _id: id2,
      authorId: new mongoose.Types.ObjectId(followedTourist1Id),
      content: 'Post B',
      visibility: POST_VISIBILITIES.PUBLIC,
      status: POST_STATUSES.PUBLISHED,
      publishedAt: identicalTime,
      deletedAt: null,
    });
    storedPosts.push({
      _id: id3,
      authorId: new mongoose.Types.ObjectId(followedTourist1Id),
      content: 'Post C',
      visibility: POST_VISIBILITIES.PUBLIC,
      status: POST_STATUSES.PUBLISHED,
      publishedAt: identicalTime,
      deletedAt: null,
    });

    // Page 1: limit 2
    const page1 = await postService.getFollowingFeed(viewerTouristId, { limit: 2 });
    assert.equal(page1.items.length, 2);
    assert.equal(page1.pagination.hasMore, true);
    assert.ok(page1.pagination.nextCursor);

    // Page 2: limit 2 with cursor
    const page2 = await postService.getFollowingFeed(viewerTouristId, {
      limit: 2,
      cursor: page1.pagination.nextCursor!,
    });
    assert.equal(page2.items.length, 1);
    assert.equal(page2.pagination.hasMore, false);

    // Verify all 3 posts are accounted for with no duplicates
    const allIds = [...page1.items.map((i) => i.id), ...page2.items.map((i) => i.id)];
    assert.equal(allIds.length, 3);
    const uniqueIds = new Set(allIds);
    assert.equal(uniqueIds.size, 3);
  });

  it('18. should reject invalid/malformed cursors with HTTP 400 (ValidationError)', async () => {
    await assert.rejects(
      async () => {
        await postService.getFollowingFeed(viewerTouristId, {
          cursor: 'invalid_base64_not_json_%%%',
        });
      },
      (err: any) => {
        assert.ok(err instanceof ValidationError);
        assert.equal(err.message, 'Invalid pagination cursor');
        return true;
      }
    );
  });

  it('19. should validate query parameters and reject invalid limits via FollowingFeedQuerySchema', () => {
    // Valid defaults
    const validDefault = FollowingFeedQuerySchema.parse({});
    assert.equal(validDefault.limit, 20);

    // Valid explicit limit
    const validCustom = FollowingFeedQuerySchema.parse({ limit: '35' });
    assert.equal(validCustom.limit, 35);

    // Invalid negative limit
    const negResult = FollowingFeedQuerySchema.safeParse({ limit: '-5' });
    assert.equal(negResult.success, false);

    // Invalid zero limit
    const zeroResult = FollowingFeedQuerySchema.safeParse({ limit: '0' });
    assert.equal(zeroResult.success, false);

    // Exceeding maximum 50 limit
    const maxResult = FollowingFeedQuerySchema.safeParse({ limit: '100' });
    assert.equal(maxResult.success, false);
  });

  // ==========================================
  // SECTION 5: DYNAMIC RELATIONSHIP REFLECTION
  // ==========================================

  it('20. should immediately remove an authors posts when the tourist unfollows that author', async () => {
    storedPosts.push({
      _id: new mongoose.Types.ObjectId(),
      authorId: new mongoose.Types.ObjectId(followedTourist1Id),
      content: 'Post by followed 1',
      visibility: POST_VISIBILITIES.PUBLIC,
      status: POST_STATUSES.PUBLISHED,
      publishedAt: new Date(),
      deletedAt: null,
    });

    // First request: post appears
    const feed1 = await postService.getFollowingFeed(viewerTouristId, { limit: 20 });
    assert.equal(feed1.items.length, 1);

    // Unfollow followedTourist1
    storedFollows = storedFollows.filter(
      (f) => f.followingId.toString() !== followedTourist1Id
    );

    // Second request: post no longer appears
    const feed2 = await postService.getFollowingFeed(viewerTouristId, { limit: 20 });
    assert.equal(feed2.items.length, 0);
  });

  // ==========================================
  // SECTION 6: DATABASE INDEX & SECURITY INTEGRITY
  // ==========================================

  it('21. should verify that the compound index idx_posts_following_feed is defined on PostSchema', () => {
    const indexes = PostModel.schema.indexes();
    const followingFeedIndex = indexes.find(
      (idx) => (idx[1] as any)?.name === 'idx_posts_following_feed'
    );

    assert.ok(followingFeedIndex, 'idx_posts_following_feed index should exist');
    const indexSpec = followingFeedIndex[0] as any;
    assert.equal(indexSpec.authorId, 1);
    assert.equal(indexSpec.status, 1);
    assert.equal(indexSpec.deletedAt, 1);
    assert.equal(indexSpec.publishedAt, -1);
    assert.equal(indexSpec._id, -1);
  });

  it('22. should return clean DTO without sensitive fields (password, email, role, status)', async () => {
    storedPosts.push({
      _id: new mongoose.Types.ObjectId(),
      authorId: new mongoose.Types.ObjectId(followedTourist1Id),
      content: 'Public post checking field sanitization',
      visibility: POST_VISIBILITIES.PUBLIC,
      status: POST_STATUSES.PUBLISHED,
      publishedAt: new Date(),
      deletedAt: null,
      likesCount: 10,
      commentsCount: 4,
      repostsCount: 2,
    });

    const result = await postService.getFollowingFeed(viewerTouristId, { limit: 20 });
    const item = result.items[0];

    assert.ok(item);
    assert.equal(typeof item.id, 'string');
    assert.equal(item.content, 'Public post checking field sanitization');
    assert.equal(item.author.id, followedTourist1Id);
    assert.equal(item.author.name, 'Arun Kumar');
    assert.equal(item.likesCount, 10);
    assert.equal(item.commentsCount, 4);
    assert.equal(item.repostsCount, 2);

    // Verify sensitive properties are strictly undefined
    assert.equal((item as any).passwordHash, undefined);
    assert.equal((item.author as any).passwordHash, undefined);
    assert.equal((item.author as any).email, undefined);
    assert.equal((item.author as any).status, undefined);
    assert.equal((item.author as any).accountType, undefined);
    assert.equal((item as any).deletedAt, undefined);
  });
});
