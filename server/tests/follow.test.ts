/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  ACCOUNT_TYPES,
  ACCOUNT_STATUSES,
} from '@keram/constants';
import { FollowRepository } from '../src/modules/users/follow.repository.js';
import { FollowService } from '../src/modules/users/follow.service.js';
import {
  UserIdParamSchema,
  FollowQuerySchema,
} from '../src/modules/users/follow.validation.js';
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
  ValidationError,
} from '../src/shared/errors/index.js';
import type {
  IFollowDocument,
  PaginatedFollowsResult,
  FollowUserSummary,
} from '../src/modules/users/follow.types.js';

describe('Day 15: Secure, Scalable Follow & Unfollow System Test Suite', () => {
  let storedAccounts: any[];
  let storedProfiles: any[];
  let storedFollows: any[];

  class MockFollowRepository extends FollowRepository {
    public override async followUser(
      followerId: string,
      followingId: string
    ): Promise<{ follow: IFollowDocument; targetFollowersCount: number; myFollowingCount: number }> {
      const existing = storedFollows.find(
        (f) => f.followerId.toString() === followerId && f.followingId.toString() === followingId
      );
      if (existing) {
        throw new ConflictError('You are already following this user');
      }

      const followDoc: any = {
        _id: new mongoose.Types.ObjectId(),
        followerId: new mongoose.Types.ObjectId(followerId),
        followingId: new mongoose.Types.ObjectId(followingId),
        createdAt: new Date(),
      };
      storedFollows.push(followDoc);

      const targetProfile = storedProfiles.find((p) => p.accountId.toString() === followingId);
      if (targetProfile) {
        targetProfile.followersCount = (targetProfile.followersCount || 0) + 1;
      }

      const followerProfile = storedProfiles.find((p) => p.accountId.toString() === followerId);
      if (followerProfile) {
        followerProfile.followingCount = (followerProfile.followingCount || 0) + 1;
      }

      return {
        follow: followDoc as IFollowDocument,
        targetFollowersCount: targetProfile?.followersCount ?? 1,
        myFollowingCount: followerProfile?.followingCount ?? 1,
      };
    }

    public override async unfollowUser(
      followerId: string,
      followingId: string
    ): Promise<{ unfollowed: boolean; targetFollowersCount: number; myFollowingCount: number }> {
      const index = storedFollows.findIndex(
        (f) => f.followerId.toString() === followerId && f.followingId.toString() === followingId
      );

      const targetProfile = storedProfiles.find((p) => p.accountId.toString() === followingId);
      const followerProfile = storedProfiles.find((p) => p.accountId.toString() === followerId);

      if (index === -1) {
        return {
          unfollowed: false,
          targetFollowersCount: targetProfile?.followersCount ?? 0,
          myFollowingCount: followerProfile?.followingCount ?? 0,
        };
      }

      storedFollows.splice(index, 1);

      if (targetProfile && targetProfile.followersCount > 0) {
        targetProfile.followersCount -= 1;
      }
      if (followerProfile && followerProfile.followingCount > 0) {
        followerProfile.followingCount -= 1;
      }

      return {
        unfollowed: true,
        targetFollowersCount: targetProfile?.followersCount ?? 0,
        myFollowingCount: followerProfile?.followingCount ?? 0,
      };
    }

    public override async isFollowing(followerId: string, followingId: string): Promise<boolean> {
      return storedFollows.some(
        (f) => f.followerId.toString() === followerId && f.followingId.toString() === followingId
      );
    }

    public override async findFollowers(
      targetUserId: string,
      page = 1,
      limit = 10
    ): Promise<PaginatedFollowsResult> {
      // Find all follows where followingId === targetUserId
      const matched = storedFollows.filter((f) => f.followingId.toString() === targetUserId);

      // Filter followers whose account is active
      const activeFollowers: FollowUserSummary[] = [];
      for (const rel of matched) {
        const acc = storedAccounts.find((a) => a._id.toString() === rel.followerId.toString());
        if (acc && acc.status === ACCOUNT_STATUSES.ACTIVE) {
          const prof = storedProfiles.find((p) => p.accountId.toString() === acc._id.toString());
          activeFollowers.push({
            _id: acc._id.toString(),
            fullName: prof?.fullName ?? 'Anonymous',
            profileImage: prof?.profileImage ?? null,
            bio: prof?.bio ?? null,
            followedAt: rel.createdAt,
          });
        }
      }

      const total = activeFollowers.length;
      const totalPages = Math.ceil(total / limit) || 1;
      const skip = (page - 1) * limit;
      const paged = activeFollowers.slice(skip, skip + limit);

      return {
        users: paged,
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

    public override async findFollowing(
      followerId: string,
      page = 1,
      limit = 10
    ): Promise<PaginatedFollowsResult> {
      // Find all follows where followerId === followerId
      const matched = storedFollows.filter((f) => f.followerId.toString() === followerId);

      // Filter accounts whose status is active
      const activeFollowing: FollowUserSummary[] = [];
      for (const rel of matched) {
        const acc = storedAccounts.find((a) => a._id.toString() === rel.followingId.toString());
        if (acc && acc.status === ACCOUNT_STATUSES.ACTIVE) {
          const prof = storedProfiles.find((p) => p.accountId.toString() === acc._id.toString());
          activeFollowing.push({
            _id: acc._id.toString(),
            fullName: prof?.fullName ?? 'Anonymous',
            profileImage: prof?.profileImage ?? null,
            bio: prof?.bio ?? null,
            followedAt: rel.createdAt,
          });
        }
      }

      const total = activeFollowing.length;
      const totalPages = Math.ceil(total / limit) || 1;
      const skip = (page - 1) * limit;
      const paged = activeFollowing.slice(skip, skip + limit);

      return {
        users: paged,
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
  }

  let mockRepo: MockFollowRepository;
  let mockAccountModel: any;
  let followService: FollowService;

  let tourist1Id: string;
  let tourist2Id: string;
  let tourist3Id: string;
  let businessAccountId: string;
  let suspendedTouristId: string;

  beforeEach(() => {
    tourist1Id = new mongoose.Types.ObjectId().toString();
    tourist2Id = new mongoose.Types.ObjectId().toString();
    tourist3Id = new mongoose.Types.ObjectId().toString();
    businessAccountId = new mongoose.Types.ObjectId().toString();
    suspendedTouristId = new mongoose.Types.ObjectId().toString();

    storedAccounts = [
      {
        _id: new mongoose.Types.ObjectId(tourist1Id),
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.ACTIVE,
        email: 'tourist1@example.com',
        passwordHash: 'secret_hash_1',
      },
      {
        _id: new mongoose.Types.ObjectId(tourist2Id),
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.ACTIVE,
        email: 'tourist2@example.com',
        passwordHash: 'secret_hash_2',
      },
      {
        _id: new mongoose.Types.ObjectId(tourist3Id),
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.ACTIVE,
        email: 'tourist3@example.com',
        passwordHash: 'secret_hash_3',
      },
      {
        _id: new mongoose.Types.ObjectId(businessAccountId),
        accountType: ACCOUNT_TYPES.BUSINESS,
        status: ACCOUNT_STATUSES.ACTIVE,
        email: 'business@example.com',
        passwordHash: 'secret_hash_biz',
      },
      {
        _id: new mongoose.Types.ObjectId(suspendedTouristId),
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.SUSPENDED,
        email: 'suspended@example.com',
        passwordHash: 'secret_hash_susp',
      },
    ];

    storedProfiles = [
      {
        _id: new mongoose.Types.ObjectId(),
        accountId: new mongoose.Types.ObjectId(tourist1Id),
        fullName: 'Arun Kumar',
        profileImage: 'https://cdn.example.com/arun.jpg',
        bio: 'Explorer of God’s Own Country',
        followersCount: 0,
        followingCount: 0,
      },
      {
        _id: new mongoose.Types.ObjectId(),
        accountId: new mongoose.Types.ObjectId(tourist2Id),
        fullName: 'Meera Nair',
        profileImage: 'https://cdn.example.com/meera.jpg',
        bio: 'Tea garden and backwaters lover',
        followersCount: 0,
        followingCount: 0,
      },
      {
        _id: new mongoose.Types.ObjectId(),
        accountId: new mongoose.Types.ObjectId(tourist3Id),
        fullName: 'Rahul Varma',
        profileImage: null,
        bio: 'Wayanad trekking enthusiast',
        followersCount: 0,
        followingCount: 0,
      },
      {
        _id: new mongoose.Types.ObjectId(),
        accountId: new mongoose.Types.ObjectId(suspendedTouristId),
        fullName: 'Suspended User',
        profileImage: null,
        bio: 'Account on hold',
        followersCount: 0,
        followingCount: 0,
      },
    ];

    storedFollows = [];

    mockRepo = new MockFollowRepository();

    mockAccountModel = {
      findById: (id: string | mongoose.Types.ObjectId) => {
        const idStr = id.toString();
        const found = storedAccounts.find((a) => a._id.toString() === idStr);
        return {
          exec: async () => found || null,
        };
      },
    };

    followService = new FollowService(mockRepo, mockAccountModel as any);
  });

  // ==========================================
  // SECTION 1: FOLLOW FUNCTIONALITY
  // ==========================================

  it('1. should successfully follow an active tourist and atomically update follower/following counts', async () => {
    const result = await followService.followUser(tourist1Id, tourist2Id);

    assert.equal(result.following, true);
    assert.equal(result.targetUserId, tourist2Id);
    assert.equal(result.targetFollowersCount, 1);
    assert.equal(result.myFollowingCount, 1);

    const isRel = await mockRepo.isFollowing(tourist1Id, tourist2Id);
    assert.equal(isRel, true);
  });

  it('2. should reject self-following attempt with ValidationError', async () => {
    await assert.rejects(
      async () => {
        await followService.followUser(tourist1Id, tourist1Id);
      },
      (err: any) => {
        assert.ok(err instanceof ValidationError);
        assert.equal(err.message, 'Cannot follow yourself');
        return true;
      }
    );
  });

  it('3. should reject duplicate follow attempt with ConflictError (409)', async () => {
    await followService.followUser(tourist1Id, tourist2Id);

    await assert.rejects(
      async () => {
        await followService.followUser(tourist1Id, tourist2Id);
      },
      (err: any) => {
        assert.ok(err instanceof ConflictError);
        assert.equal(err.statusCode, 409);
        assert.equal(err.message, 'You are already following this user');
        return true;
      }
    );
  });

  it('4. should reject following a non-existent account with NotFoundError (404)', async () => {
    const nonExistentId = new mongoose.Types.ObjectId().toString();

    await assert.rejects(
      async () => {
        await followService.followUser(tourist1Id, nonExistentId);
      },
      (err: any) => {
        assert.ok(err instanceof NotFoundError);
        assert.equal(err.statusCode, 404);
        assert.equal(err.message, 'Target user not found');
        return true;
      }
    );
  });

  it('5. should reject following a business account with ForbiddenError (403)', async () => {
    await assert.rejects(
      async () => {
        await followService.followUser(tourist1Id, businessAccountId);
      },
      (err: any) => {
        assert.ok(err instanceof ForbiddenError);
        assert.equal(err.statusCode, 403);
        assert.equal(err.message, 'Only tourist accounts can be followed');
        return true;
      }
    );
  });

  it('6. should reject following a suspended/inactive account with UnprocessableEntityError (422)', async () => {
    await assert.rejects(
      async () => {
        await followService.followUser(tourist1Id, suspendedTouristId);
      },
      (err: any) => {
        assert.ok(err instanceof UnprocessableEntityError);
        assert.equal(err.statusCode, 422);
        assert.match(err.message, /Cannot follow a suspended account/i);
        return true;
      }
    );
  });

  it('7. should validate target userId format via UserIdParamSchema', () => {
    const valid = UserIdParamSchema.safeParse({ userId: tourist1Id });
    assert.equal(valid.success, true);

    const invalid = UserIdParamSchema.safeParse({ userId: 'invalid-object-id' });
    assert.equal(invalid.success, false);
    if (!invalid.success) {
      assert.equal(invalid.error.issues[0]?.message, 'Invalid user ID format');
    }
  });

  it('8. should reject unauthenticated follow request via middleware', () => {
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

  it('9. should reject follow request from business account via requireAccountType middleware', () => {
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

  it('10. should reject follow request from suspended tourist via requireActiveAccount middleware', () => {
    const req: any = {
      user: {
        id: suspendedTouristId,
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
  // SECTION 2: UNFOLLOW FUNCTIONALITY
  // ==========================================

  it('11. should successfully unfollow a previously followed tourist and decrement counters', async () => {
    await followService.followUser(tourist1Id, tourist2Id);

    const unfollowResult = await followService.unfollowUser(tourist1Id, tourist2Id);
    assert.equal(unfollowResult.following, false);
    assert.equal(unfollowResult.targetUserId, tourist2Id);
    assert.equal(unfollowResult.targetFollowersCount, 0);
    assert.equal(unfollowResult.myFollowingCount, 0);

    const isRel = await mockRepo.isFollowing(tourist1Id, tourist2Id);
    assert.equal(isRel, false);
  });

  it('12. should return NotFoundError (404) when attempting to unfollow a non-followed user', async () => {
    await assert.rejects(
      async () => {
        await followService.unfollowUser(tourist1Id, tourist2Id);
      },
      (err: any) => {
        assert.ok(err instanceof NotFoundError);
        assert.equal(err.statusCode, 404);
        assert.equal(err.message, 'Follow relationship not found');
        return true;
      }
    );
  });

  it('13. should return NotFoundError (404) when unfollowing an invalid ObjectId format', async () => {
    await assert.rejects(
      async () => {
        await followService.unfollowUser(tourist1Id, 'not-a-valid-id');
      },
      (err: any) => {
        assert.ok(err instanceof NotFoundError);
        assert.equal(err.statusCode, 404);
        return true;
      }
    );
  });

  it('14. should ensure counters never drop below zero even after multiple unfollows', async () => {
    const prof = storedProfiles.find((p) => p.accountId.toString() === tourist2Id);
    prof.followersCount = 0;

    const unfollowResult = await mockRepo.unfollowUser(tourist1Id, tourist2Id);
    assert.equal(unfollowResult.unfollowed, false);
    assert.equal(unfollowResult.targetFollowersCount, 0);
    assert.equal(unfollowResult.myFollowingCount, 0);
  });

  // ==========================================
  // SECTION 3: PUBLIC FOLLOWERS LISTING
  // ==========================================

  it('15. should retrieve public followers of an active tourist user with pagination', async () => {
    await followService.followUser(tourist1Id, tourist2Id);
    await followService.followUser(tourist3Id, tourist2Id);

    const result = await followService.getFollowers(tourist2Id, 1, 10);

    assert.equal(result.users.length, 2);
    assert.equal(result.pagination.total, 2);
    assert.equal(result.pagination.page, 1);
    assert.equal(result.pagination.limit, 10);
    assert.equal(result.pagination.totalPages, 1);
    assert.equal(result.pagination.hasNextPage, false);
    assert.equal(result.pagination.hasPrevPage, false);

    const followerIds = result.users.map((u) => u._id);
    assert.ok(followerIds.includes(tourist1Id));
    assert.ok(followerIds.includes(tourist3Id));
  });

  it('16. should correctly calculate pagination metadata across multiple pages', async () => {
    await followService.followUser(tourist1Id, tourist2Id);
    await followService.followUser(tourist3Id, tourist2Id);

    const page1 = await followService.getFollowers(tourist2Id, 1, 1);
    assert.equal(page1.users.length, 1);
    assert.equal(page1.pagination.page, 1);
    assert.equal(page1.pagination.limit, 1);
    assert.equal(page1.pagination.total, 2);
    assert.equal(page1.pagination.totalPages, 2);
    assert.equal(page1.pagination.hasNextPage, true);
    assert.equal(page1.pagination.hasPrevPage, false);

    const page2 = await followService.getFollowers(tourist2Id, 2, 1);
    assert.equal(page2.users.length, 1);
    assert.equal(page2.pagination.page, 2);
    assert.equal(page2.pagination.hasNextPage, false);
    assert.equal(page2.pagination.hasPrevPage, true);
  });

  it('17. should strictly project safe fields and omit sensitive fields (password, email, role) in followers', async () => {
    await followService.followUser(tourist1Id, tourist2Id);

    const result = await followService.getFollowers(tourist2Id, 1, 10);
    const follower = result.users[0];

    assert.ok(follower);
    assert.equal(follower._id, tourist1Id);
    assert.equal(follower.fullName, 'Arun Kumar');
    assert.equal(follower.profileImage, 'https://cdn.example.com/arun.jpg');
    assert.equal(follower.bio, 'Explorer of God’s Own Country');
    assert.ok(follower.followedAt instanceof Date);

    // Verify sensitive fields are strictly undefined
    assert.equal((follower as any).passwordHash, undefined);
    assert.equal((follower as any).email, undefined);
    assert.equal((follower as any).status, undefined);
    assert.equal((follower as any).accountType, undefined);
  });

  it('18. should exclude inactive/suspended accounts from followers listing', async () => {
    // Manually add follow from suspended user
    storedFollows.push({
      _id: new mongoose.Types.ObjectId(),
      followerId: new mongoose.Types.ObjectId(suspendedTouristId),
      followingId: new mongoose.Types.ObjectId(tourist2Id),
      createdAt: new Date(),
    });

    const result = await followService.getFollowers(tourist2Id, 1, 10);
    const followerIds = result.users.map((u) => u._id);

    assert.equal(followerIds.includes(suspendedTouristId), false);
    assert.equal(result.pagination.total, 0);
  });

  it('19. should return NotFoundError (404) when fetching followers of a non-existent user', async () => {
    const nonExistent = new mongoose.Types.ObjectId().toString();

    await assert.rejects(
      async () => {
        await followService.getFollowers(nonExistent, 1, 10);
      },
      (err: any) => {
        assert.ok(err instanceof NotFoundError);
        assert.equal(err.message, 'User not found');
        return true;
      }
    );
  });

  it('20. should return NotFoundError (404) when fetching followers of a suspended user', async () => {
    await assert.rejects(
      async () => {
        await followService.getFollowers(suspendedTouristId, 1, 10);
      },
      (err: any) => {
        assert.ok(err instanceof NotFoundError);
        assert.equal(err.message, 'User not found');
        return true;
      }
    );
  });

  // ==========================================
  // SECTION 4: PUBLIC FOLLOWING LISTING
  // ==========================================

  it('21. should retrieve accounts followed by a user with pagination', async () => {
    await followService.followUser(tourist1Id, tourist2Id);
    await followService.followUser(tourist1Id, tourist3Id);

    const result = await followService.getFollowing(tourist1Id, 1, 10);

    assert.equal(result.users.length, 2);
    assert.equal(result.pagination.total, 2);
    assert.equal(result.pagination.page, 1);
    assert.equal(result.pagination.limit, 10);

    const followedIds = result.users.map((u) => u._id);
    assert.ok(followedIds.includes(tourist2Id));
    assert.ok(followedIds.includes(tourist3Id));
  });

  it('22. should strictly project safe fields and omit sensitive fields in following list', async () => {
    await followService.followUser(tourist1Id, tourist2Id);

    const result = await followService.getFollowing(tourist1Id, 1, 10);
    const followed = result.users[0];

    assert.ok(followed);
    assert.equal(followed._id, tourist2Id);
    assert.equal(followed.fullName, 'Meera Nair');
    assert.equal(followed.profileImage, 'https://cdn.example.com/meera.jpg');
    assert.equal(followed.bio, 'Tea garden and backwaters lover');
    assert.ok(followed.followedAt instanceof Date);

    // Verify sensitive fields are strictly undefined
    assert.equal((followed as any).passwordHash, undefined);
    assert.equal((followed as any).email, undefined);
    assert.equal((followed as any).status, undefined);
    assert.equal((followed as any).accountType, undefined);
  });

  it('23. should exclude inactive/suspended accounts from following listing', async () => {
    // Manually add follow to suspended user
    storedFollows.push({
      _id: new mongoose.Types.ObjectId(),
      followerId: new mongoose.Types.ObjectId(tourist1Id),
      followingId: new mongoose.Types.ObjectId(suspendedTouristId),
      createdAt: new Date(),
    });

    const result = await followService.getFollowing(tourist1Id, 1, 10);
    const followedIds = result.users.map((u) => u._id);

    assert.equal(followedIds.includes(suspendedTouristId), false);
  });

  it('24. should return NotFoundError (404) when fetching following list of a non-existent user', async () => {
    const nonExistent = new mongoose.Types.ObjectId().toString();

    await assert.rejects(
      async () => {
        await followService.getFollowing(nonExistent, 1, 10);
      },
      (err: any) => {
        assert.ok(err instanceof NotFoundError);
        assert.equal(err.message, 'User not found');
        return true;
      }
    );
  });

  it('25. should return NotFoundError (404) when fetching following list of a suspended user', async () => {
    await assert.rejects(
      async () => {
        await followService.getFollowing(suspendedTouristId, 1, 10);
      },
      (err: any) => {
        assert.ok(err instanceof NotFoundError);
        assert.equal(err.message, 'User not found');
        return true;
      }
    );
  });

  // ==========================================
  // SECTION 5: VALIDATION & QUERY CONSTRAINTS
  // ==========================================

  it('26. should parse valid pagination query parameters via FollowQuerySchema', () => {
    const parsed = FollowQuerySchema.parse({ page: '2', limit: '25' });
    assert.equal(parsed.page, 2);
    assert.equal(parsed.limit, 25);
  });

  it('27. should enforce default pagination parameters when query is empty', () => {
    const parsed = FollowQuerySchema.parse({});
    assert.equal(parsed.page, 1);
    assert.equal(parsed.limit, 10);
  });

  it('28. should reject invalid pagination query parameters (negative or exceeding max 50)', () => {
    const negative = FollowQuerySchema.safeParse({ page: '-1' });
    assert.equal(negative.success, false);

    const zero = FollowQuerySchema.safeParse({ page: '0' });
    assert.equal(zero.success, false);

    const overMax = FollowQuerySchema.safeParse({ limit: '100' });
    assert.equal(overMax.success, false);
  });

  it('29. should clamp invalid page/limit in service to safe defaults (fallback guard)', async () => {
    const result = await followService.getFollowers(tourist2Id, -5, 100);
    assert.equal(result.pagination.page, 1);
    assert.equal(result.pagination.limit, 50);
  });

  // ==========================================
  // SECTION 6: CONCURRENCY & INTEGRITY
  // ==========================================

  it('30. should maintain accurate counters under sequential follows and unfollows', async () => {
    // Tourist 1 follows Tourist 2
    await followService.followUser(tourist1Id, tourist2Id);
    // Tourist 3 follows Tourist 2
    await followService.followUser(tourist3Id, tourist2Id);

    const prof2 = storedProfiles.find((p) => p.accountId.toString() === tourist2Id);
    assert.equal(prof2.followersCount, 2);

    // Tourist 1 unfollows Tourist 2
    await followService.unfollowUser(tourist1Id, tourist2Id);
    assert.equal(prof2.followersCount, 1);

    // Tourist 3 unfollows Tourist 2
    await followService.unfollowUser(tourist3Id, tourist2Id);
    assert.equal(prof2.followersCount, 0);

    // Further unfollow does not make counter negative
    const res = await mockRepo.unfollowUser(tourist1Id, tourist2Id);
    assert.equal(res.unfollowed, false);
    assert.equal(prof2.followersCount, 0);
  });

  it('31. should track followingCount independently for each user', async () => {
    await followService.followUser(tourist1Id, tourist2Id);
    await followService.followUser(tourist1Id, tourist3Id);

    const prof1 = storedProfiles.find((p) => p.accountId.toString() === tourist1Id);
    const prof2 = storedProfiles.find((p) => p.accountId.toString() === tourist2Id);
    const prof3 = storedProfiles.find((p) => p.accountId.toString() === tourist3Id);

    assert.equal(prof1.followingCount, 2);
    assert.equal(prof1.followersCount, 0);
    assert.equal(prof2.followersCount, 1);
    assert.equal(prof2.followingCount, 0);
    assert.equal(prof3.followersCount, 1);
    assert.equal(prof3.followingCount, 0);
  });
});
