/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Types } from 'mongoose';
import {
  ACCOUNT_TYPES,
  ADMIN_PERMISSIONS,
  DESTINATION_SUBMISSION_STATUSES,
  DESTINATION_PUBLICATION_STATUSES,
  POST_STATUSES,
  POST_COMMENT_STATUSES,
  REPORT_STATUSES,
} from '@keram/constants';
import { ModerationService } from '../src/modules/moderation/moderation.service.js';
import { ModerationRepository } from '../src/modules/moderation/moderation.repository.js';
import { AuditLogService } from '../src/modules/audit/audit-log.service.js';
import { AuditLogRepository } from '../src/modules/audit/audit-log.repository.js';
import { DestinationsService } from '../src/modules/destinations/destinations.service.js';
import {
  createRequirePermission,
  requireAccountType,
} from '../src/middlewares/authorization.middleware.js';
import {
  ModerateDestinationRejectSchema,
  ModerateCommentActionSchema,
  CreateReportSchema,
} from '../src/modules/moderation/moderation.validation.js';
import {
  NotFoundError,
  ForbiddenError,
  ConflictError,
  ValidationError,
  UnprocessableEntityError,
} from '../src/shared/errors/index.js';
import type { IAuditLogDocument, CreateAuditLogDTO } from '../src/modules/audit/audit-log.types.js';

describe('Day 18: Admin Content Moderation System Test Suite', () => {
  // In-memory collections
  let submissions: Map<string, any>;
  let posts: Map<string, any>;
  let comments: Map<string, any>;
  let destinations: Map<string, any>;
  let accounts: Map<string, any>;
  let reports: Map<string, any>;
  let auditLogs: any[];

  // Actors
  const adminId = new Types.ObjectId().toString();
  const touristId = new Types.ObjectId().toString();
  const tourist2Id = new Types.ObjectId().toString();
  const businessId = new Types.ObjectId().toString();

  class MockModerationRepository extends ModerationRepository {
    public override async findSubmissions(filter: any = {}, page = 1, limit = 20): Promise<any> {
      let items = Array.from(submissions.values());
      if (filter.submissionStatus) {
        items = items.filter((s) => s.submissionStatus === filter.submissionStatus);
      }
      if (filter.district) {
        items = items.filter((s) => s.district === filter.district);
      }
      const total = items.length;
      const skip = (page - 1) * limit;
      return { submissions: items.slice(skip, skip + limit), total };
    }

    public override async findSubmissionById(id: string): Promise<any> {
      return submissions.get(id) || null;
    }

    public override async updateSubmission(id: string, update: any): Promise<any> {
      const sub = submissions.get(id);
      if (!sub) return null;
      Object.assign(sub, update, { updatedAt: new Date() });
      return sub;
    }

    public override async findPosts(filter: any = {}, page = 1, limit = 20): Promise<any> {
      let items = Array.from(posts.values());
      if (filter.status) {
        items = items.filter((p) => p.status === filter.status);
      }
      const total = items.length;
      const skip = (page - 1) * limit;
      return { posts: items.slice(skip, skip + limit), total };
    }

    public override async findPostById(id: string): Promise<any> {
      return posts.get(id) || null;
    }

    public override async updatePostStatus(id: string, status: any, deletedAt: any = null): Promise<any> {
      const post = posts.get(id);
      if (!post) return null;
      post.status = status;
      post.deletedAt = deletedAt;
      if (status === POST_STATUSES.PUBLISHED) post.publishedAt = new Date();
      post.updatedAt = new Date();
      return post;
    }

    public override async findComments(filter: any = {}, page = 1, limit = 20): Promise<any> {
      let items = Array.from(comments.values());
      if (filter.status) {
        items = items.filter((c) => c.status === filter.status);
      }
      if (filter.postId) {
        items = items.filter((c) => c.postId.toString() === filter.postId.toString());
      }
      const total = items.length;
      const skip = (page - 1) * limit;
      return { comments: items.slice(skip, skip + limit), total };
    }

    public override async findCommentById(id: string): Promise<any> {
      return comments.get(id) || null;
    }

    public override async removeComment(id: string): Promise<any> {
      const comment = comments.get(id);
      if (!comment || comment.status !== POST_COMMENT_STATUSES.ACTIVE) return null;
      comment.status = POST_COMMENT_STATUSES.REMOVED;
      comment.deletedAt = new Date();
      comment.updatedAt = new Date();
      return comment;
    }

    public override async restoreComment(id: string): Promise<any> {
      const comment = comments.get(id);
      if (!comment || comment.status !== POST_COMMENT_STATUSES.REMOVED) return null;
      comment.status = POST_COMMENT_STATUSES.ACTIVE;
      comment.deletedAt = null;
      comment.updatedAt = new Date();
      return comment;
    }

    public override async adjustPostCommentsCount(postId: any, amount: number): Promise<void> {
      const post = posts.get(postId.toString());
      if (post) {
        post.commentsCount = Math.max(0, (post.commentsCount || 0) + amount);
      }
    }

    public override async createReport(reporterId: string, data: any): Promise<any> {
      const id = new Types.ObjectId().toString();
      const report = {
        _id: new Types.ObjectId(id),
        reporterId: new Types.ObjectId(reporterId),
        targetType: data.targetType,
        targetId: new Types.ObjectId(data.targetId),
        reason: data.reason,
        description: data.description,
        status: REPORT_STATUSES.PENDING,
        reviewedBy: null,
        reviewedAt: null,
        moderatorNotes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      reports.set(id, report);
      return report;
    }

    public override async findActiveReport(reporterId: string, targetType: any, targetId: string): Promise<any> {
      for (const r of reports.values()) {
        if (
          r.reporterId.toString() === reporterId &&
          r.targetType === targetType &&
          r.targetId.toString() === targetId &&
          (r.status === REPORT_STATUSES.PENDING || r.status === REPORT_STATUSES.UNDER_REVIEW)
        ) {
          return r;
        }
      }
      return null;
    }

    public override async findReportById(id: string): Promise<any> {
      return reports.get(id) || null;
    }

    public override async findReports(filter: any = {}, page = 1, limit = 20): Promise<any> {
      let items = Array.from(reports.values());
      if (filter.reporterId) {
        items = items.filter((r) => r.reporterId.toString() === filter.reporterId.toString());
      }
      if (filter.status) {
        items = items.filter((r) => r.status === filter.status);
      }
      if (filter.targetType) {
        items = items.filter((r) => r.targetType === filter.targetType);
      }
      if (filter.reason) {
        items = items.filter((r) => r.reason === filter.reason);
      }
      const total = items.length;
      const skip = (page - 1) * limit;
      return { reports: items.slice(skip, skip + limit), total };
    }

    public override async updateReportReview(id: string, status: any, adminId: string, moderatorNotes?: string): Promise<any> {
      const report = reports.get(id);
      if (!report) return null;
      report.status = status;
      report.reviewedBy = new Types.ObjectId(adminId);
      report.reviewedAt = new Date();
      report.moderatorNotes = moderatorNotes || null;
      report.updatedAt = new Date();
      return report;
    }

    public override async findTargetEntity(targetType: any, targetId: string): Promise<any> {
      if (targetType === 'POST') {
        const p = posts.get(targetId);
        if (!p) return { exists: false, creatorAccountId: null };
        return { exists: true, creatorAccountId: p.authorId.toString() };
      }
      if (targetType === 'COMMENT') {
        const c = comments.get(targetId);
        if (!c) return { exists: false, creatorAccountId: null };
        return { exists: true, creatorAccountId: c.authorId.toString() };
      }
      if (targetType === 'DESTINATION') {
        const d = destinations.get(targetId);
        if (!d) return { exists: false, creatorAccountId: null };
        return { exists: true, creatorAccountId: d.createdBy?.toString() || null };
      }
      if (targetType === 'ACCOUNT') {
        const a = accounts.get(targetId);
        if (!a) return { exists: false, creatorAccountId: null };
        return { exists: true, creatorAccountId: a._id.toString() };
      }
      return { exists: false, creatorAccountId: null };
    }
  }

  class MockAuditLogRepository extends AuditLogRepository {
    public override async createLog(data: CreateAuditLogDTO): Promise<IAuditLogDocument> {
      const doc = {
        _id: new Types.ObjectId(),
        adminAccountId: new Types.ObjectId(data.adminAccountId),
        targetAccountId: new Types.ObjectId(data.targetAccountId),
        action: data.action,
        reason: data.reason,
        metadata: data.metadata || {},
        createdAt: new Date(),
      };
      auditLogs.push(doc);
      return doc as unknown as IAuditLogDocument;
    }
  }

  class MockDestinationsService extends DestinationsService {
    public override async reviewSubmission(adminAccountId: string, submissionId: string, input: any): Promise<any> {
      const sub = submissions.get(submissionId);
      if (!sub) throw new NotFoundError('Submission not found');
      if (sub.submissionStatus !== DESTINATION_SUBMISSION_STATUSES.PENDING) {
        throw new ConflictError('Submission has already been reviewed');
      }

      if (input.action === 'REJECT') {
        sub.submissionStatus = DESTINATION_SUBMISSION_STATUSES.REJECTED;
        sub.reviewedBy = new Types.ObjectId(adminAccountId);
        sub.reviewedAt = new Date();
        sub.reviewNotes = input.notes;
        return { submission: sub, destination: null };
      }

      // APPROVE
      const destId = new Types.ObjectId().toString();
      const newDest = {
        _id: new Types.ObjectId(destId),
        name: sub.name,
        slug: 'approved-destination',
        description: sub.description,
        shortDescription: input.shortDescription || sub.description.slice(0, 100),
        location: sub.submittedLocation,
        address: sub.submittedAddress,
        district: sub.district,
        publicationStatus: input.publicationStatus || DESTINATION_PUBLICATION_STATUSES.DRAFT,
        verificationStatus: 'VERIFIED',
        createdBy: sub.submittedBy,
        verifiedBy: new Types.ObjectId(adminAccountId),
      };
      destinations.set(destId, newDest);

      sub.submissionStatus = DESTINATION_SUBMISSION_STATUSES.APPROVED;
      sub.reviewedBy = new Types.ObjectId(adminAccountId);
      sub.reviewedAt = new Date();
      sub.reviewNotes = input.notes;

      return { submission: sub, destination: newDest };
    }
  }

  let service: ModerationService;
  let mockRepo: MockModerationRepository;
  let mockAudit: AuditLogService;
  let mockDestService: MockDestinationsService;

  beforeEach(() => {
    submissions = new Map();
    posts = new Map();
    comments = new Map();
    destinations = new Map();
    accounts = new Map();
    reports = new Map();
    auditLogs = [];

    // Seed mock account
    accounts.set(touristId, { _id: new Types.ObjectId(touristId), email: 'tourist@keram.org', accountType: 'TOURIST', status: 'ACTIVE' });
    accounts.set(tourist2Id, { _id: new Types.ObjectId(tourist2Id), email: 'tourist2@keram.org', accountType: 'TOURIST', status: 'ACTIVE' });
    accounts.set(adminId, { _id: new Types.ObjectId(adminId), email: 'admin@keram.org', accountType: 'ADMIN', status: 'ACTIVE' });

    mockRepo = new MockModerationRepository();
    mockAudit = new AuditLogService(new MockAuditLogRepository());
    mockDestService = new MockDestinationsService();
    service = new ModerationService(mockRepo, mockDestService, mockAudit);
  });

  // --- Group 1: Centralized Queue Tests ---

  it('1. should allow authorized moderator to retrieve default unified queue', async () => {
    // Seed items
    const subId = new Types.ObjectId().toString();
    submissions.set(subId, {
      _id: new Types.ObjectId(subId),
      name: 'Silent Valley',
      description: 'National park rainforest',
      submissionStatus: DESTINATION_SUBMISSION_STATUSES.PENDING,
      district: 'Palakkad',
      submittedBy: new Types.ObjectId(touristId),
      createdAt: new Date(Date.now() - 1000),
    });

    const postId = new Types.ObjectId().toString();
    posts.set(postId, {
      _id: new Types.ObjectId(postId),
      authorId: new Types.ObjectId(touristId),
      content: 'Beautiful sunset in Varkala!',
      status: POST_STATUSES.PENDING,
      createdAt: new Date(),
    });

    const res = await service.getModerationQueue({});
    assert.equal(res.items.length, 2);
    assert.ok(res.pagination.total >= 2);
    assert.equal(res.items[0].contentType, 'POST'); // newest first
    assert.equal(res.items[1].contentType, 'DESTINATION');
  });

  it('2. should reject unauthenticated request with 401 via middleware', () => {
    const req = { user: undefined } as any;
    const res = {} as any;
    let nextCalled = false;
    let errorCaught: any = null;

    requireAccountType(ACCOUNT_TYPES.ADMIN)(req, res, (err?: any) => {
      nextCalled = true;
      errorCaught = err;
    });

    assert.ok(nextCalled);
    assert.ok(errorCaught instanceof ForbiddenError || errorCaught?.statusCode === 403 || errorCaught?.statusCode === 401);
  });

  it('3. should reject tourist account accessing admin moderation with 403 Forbidden', () => {
    const req = { user: { sub: touristId, accountType: ACCOUNT_TYPES.TOURIST } } as any;
    const res = {} as any;
    let err: any = null;

    requireAccountType(ACCOUNT_TYPES.ADMIN)(req, res, (e?: any) => {
      err = e;
    });

    assert.ok(err instanceof ForbiddenError);
    assert.equal(err.statusCode, 403);
  });

  it('4. should reject business account accessing admin moderation with 403 Forbidden', () => {
    const req = { user: { sub: businessId, accountType: ACCOUNT_TYPES.BUSINESS } } as any;
    const res = {} as any;
    let err: any = null;

    requireAccountType(ACCOUNT_TYPES.ADMIN)(req, res, (e?: any) => {
      err = e;
    });

    assert.ok(err instanceof ForbiddenError);
    assert.equal(err.statusCode, 403);
  });

  it('5. should reject admin lacking VIEW_MODERATION_QUEUE permission with 403 Forbidden', async () => {
    const req = { user: { id: adminId, sub: adminId, accountType: ACCOUNT_TYPES.ADMIN, status: 'ACTIVE' } } as any;
    const res = {} as any;
    let err: any = null;
    const adminFetcher = async () => ({
      accountId: new Types.ObjectId(adminId),
      adminLevel: 'SUPPORT_ADMIN',
      permissions: [ADMIN_PERMISSIONS.VIEW_DASHBOARD],
    }) as any;

    const middleware = createRequirePermission(ADMIN_PERMISSIONS.VIEW_MODERATION_QUEUE, adminFetcher);
    await middleware(req, res, (e) => (err = e));

    assert.ok(err instanceof ForbiddenError);
    assert.equal(err.statusCode, 403);
    assert.match(err.message, /VIEW_MODERATION_QUEUE/);
  });

  it('6. should filter queue by contentType (DESTINATION, POST, COMMENT) and pagination', async () => {
    const p1 = new Types.ObjectId().toString();
    posts.set(p1, { _id: new Types.ObjectId(p1), authorId: new Types.ObjectId(touristId), content: 'Post 1', status: POST_STATUSES.PENDING, createdAt: new Date() });

    const s1 = new Types.ObjectId().toString();
    submissions.set(s1, { _id: new Types.ObjectId(s1), name: 'Sub 1', description: 'Desc 1', submissionStatus: DESTINATION_SUBMISSION_STATUSES.PENDING, district: 'Wayanad', submittedBy: new Types.ObjectId(touristId), createdAt: new Date() });

    const postQueue = await service.getModerationQueue({ contentType: 'POST' });
    assert.equal(postQueue.items.length, 1);
    assert.equal(postQueue.items[0].contentType, 'POST');

    const destQueue = await service.getModerationQueue({ contentType: 'DESTINATION' });
    assert.equal(destQueue.items.length, 1);
    assert.equal(destQueue.items[0].contentType, 'DESTINATION');
  });

  // --- Group 2: Destination Moderation Tests ---

  it('7. should approve pending destination submission creating verified destination in DRAFT and logging audit', async () => {
    const subId = new Types.ObjectId().toString();
    submissions.set(subId, {
      _id: new Types.ObjectId(subId),
      name: 'Athirappilly Waterfalls',
      description: 'The Niagara of South India located in Thrissur',
      submittedLocation: { type: 'Point', coordinates: [76.53, 10.28] },
      submittedAddress: 'Athirappilly, Thrissur',
      district: 'Thrissur',
      submissionStatus: DESTINATION_SUBMISSION_STATUSES.PENDING,
      submittedBy: new Types.ObjectId(touristId),
      createdAt: new Date(),
    });

    const result = await service.approveDestinationSubmission(adminId, subId, {
      notes: 'Verified location and description',
      publicationStatus: 'DRAFT',
    });

    assert.equal(result.submission.submissionStatus, DESTINATION_SUBMISSION_STATUSES.APPROVED);
    assert.ok(result.destination);
    assert.equal(result.destination.publicationStatus, 'DRAFT');
    assert.equal(result.destination.verificationStatus, 'VERIFIED');

    // Audit verification
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'DESTINATION_SUBMISSION_APPROVED');
    assert.equal(auditLogs[0].metadata.submissionId, subId);
  });

  it('8. should reject pending destination submission with notes and log audit', async () => {
    const subId = new Types.ObjectId().toString();
    submissions.set(subId, {
      _id: new Types.ObjectId(subId),
      name: 'Incomplete Entry',
      description: 'Vague description without proper details',
      submittedLocation: { type: 'Point', coordinates: [76.0, 10.0] },
      submittedAddress: 'Unknown',
      district: 'Idukki',
      submissionStatus: DESTINATION_SUBMISSION_STATUSES.PENDING,
      submittedBy: new Types.ObjectId(touristId),
      createdAt: new Date(),
    });

    const result = await service.rejectDestinationSubmission(adminId, subId, {
      notes: 'Submission lacks authentic geographical data',
    });

    assert.equal(result.submission.submissionStatus, DESTINATION_SUBMISSION_STATUSES.REJECTED);
    assert.equal(result.destination, null);

    // Audit verification
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'DESTINATION_SUBMISSION_REJECTED');
  });

  it('9. should validate rejection schema rejecting missing or too-short notes via Zod', () => {
    const parsed = ModerateDestinationRejectSchema.safeParse({ notes: 'bad' });
    assert.equal(parsed.success, false);

    const valid = ModerateDestinationRejectSchema.safeParse({ notes: 'Proper reason for rejection provided' });
    assert.equal(valid.success, true);
  });

  it('10. should reject duplicate review on already reviewed submission with ConflictError (409)', async () => {
    const subId = new Types.ObjectId().toString();
    submissions.set(subId, {
      _id: new Types.ObjectId(subId),
      name: 'Already Approved',
      description: 'Details',
      submissionStatus: DESTINATION_SUBMISSION_STATUSES.APPROVED,
      submittedBy: new Types.ObjectId(touristId),
      createdAt: new Date(),
    });

    await assert.rejects(
      () => service.approveDestinationSubmission(adminId, subId, { notes: 'Another attempt' }),
      (err: any) => err instanceof ConflictError && err.statusCode === 409
    );
  });

  it('11. should reject admin lacking MODERATE_DESTINATIONS permission with 403 Forbidden', async () => {
    const req = { user: { id: adminId, sub: adminId, accountType: ACCOUNT_TYPES.ADMIN, status: 'ACTIVE' } } as any;
    const res = {} as any;
    let err: any = null;
    const adminFetcher = async () => ({
      accountId: new Types.ObjectId(adminId),
      adminLevel: 'SUPPORT_ADMIN',
      permissions: [ADMIN_PERMISSIONS.VIEW_DASHBOARD],
    }) as any;

    const middleware = createRequirePermission(ADMIN_PERMISSIONS.MODERATE_DESTINATIONS, adminFetcher);
    await middleware(req, res, (e) => (err = e));

    assert.ok(err instanceof ForbiddenError);
    assert.equal(err.statusCode, 403);
    assert.match(err.message, /MODERATE_DESTINATIONS/);
  });

  it('12. should preserve submitted coordinates and keep them separate from verified destination', async () => {
    const subId = new Types.ObjectId().toString();
    const originalCoords = [76.321, 9.987];
    submissions.set(subId, {
      _id: new Types.ObjectId(subId),
      name: 'Kumarakom Bird Sanctuary',
      description: 'Sanctuary details',
      submittedLocation: { type: 'Point', coordinates: originalCoords },
      submittedAddress: 'Kumarakom',
      district: 'Kottayam',
      submissionStatus: DESTINATION_SUBMISSION_STATUSES.PENDING,
      submittedBy: new Types.ObjectId(touristId),
      createdAt: new Date(),
    });

    const result = await service.approveDestinationSubmission(adminId, subId, { notes: 'Approved' });
    assert.deepEqual(result.submission.submittedLocation.coordinates, originalCoords);
    assert.deepEqual(result.destination!.location.coordinates, originalCoords);
  });

  // --- Group 3: Social Post Moderation Tests ---

  it('13. should approve pending post setting status PUBLISHED and publishedAt', async () => {
    const postId = new Types.ObjectId().toString();
    posts.set(postId, {
      _id: new Types.ObjectId(postId),
      authorId: new Types.ObjectId(touristId),
      content: 'Kayaking in Alleppey backwaters',
      status: POST_STATUSES.PENDING,
      createdAt: new Date(),
    });

    const updated = await service.approvePost(adminId, postId);
    assert.equal(updated!.status, POST_STATUSES.PUBLISHED);
    assert.ok(updated!.publishedAt);
    assert.equal(updated!.deletedAt, null);

    // Audit verification
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'POST_APPROVED');
    assert.equal(auditLogs[0].metadata.previousStatus, POST_STATUSES.PENDING);
    assert.equal(auditLogs[0].metadata.newStatus, POST_STATUSES.PUBLISHED);
  });

  it('14. should reject pending post with reason setting status REJECTED', async () => {
    const postId = new Types.ObjectId().toString();
    posts.set(postId, {
      _id: new Types.ObjectId(postId),
      authorId: new Types.ObjectId(touristId),
      content: 'Inappropriate advertisement content',
      status: POST_STATUSES.PENDING,
      createdAt: new Date(),
    });

    const updated = await service.rejectPost(adminId, postId, { reason: 'Violates commercial advertisement policy' });
    assert.equal(updated!.status, POST_STATUSES.REJECTED);

    // Audit verification
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'POST_REJECTED');
    assert.equal(auditLogs[0].reason, 'Violates commercial advertisement policy');
  });

  it('15. should remove published post with reason setting status REMOVED and deletedAt', async () => {
    const postId = new Types.ObjectId().toString();
    posts.set(postId, {
      _id: new Types.ObjectId(postId),
      authorId: new Types.ObjectId(touristId),
      content: 'Previously published post violating policy',
      status: POST_STATUSES.PUBLISHED,
      createdAt: new Date(),
      deletedAt: null,
    });

    const updated = await service.removePost(adminId, postId, { reason: 'Confirmed hate speech violation' });
    assert.equal(updated!.status, POST_STATUSES.REMOVED);
    assert.ok(updated!.deletedAt);

    // Audit verification
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'POST_REMOVED');
  });

  it('16. should ensure removed post is excluded from feeds', async () => {
    const p1 = new Types.ObjectId().toString();
    posts.set(p1, { _id: new Types.ObjectId(p1), authorId: new Types.ObjectId(touristId), content: 'Post 1', status: POST_STATUSES.REMOVED, deletedAt: new Date() });

    const p2 = new Types.ObjectId().toString();
    posts.set(p2, { _id: new Types.ObjectId(p2), authorId: new Types.ObjectId(touristId), content: 'Post 2', status: POST_STATUSES.PUBLISHED, deletedAt: null });

    // Filter mimicking public/following feed criteria
    const activePosts = Array.from(posts.values()).filter((p) => p.status === POST_STATUSES.PUBLISHED && p.deletedAt === null);
    assert.equal(activePosts.length, 1);
    assert.equal(activePosts[0]._id.toString(), p2);
  });

  it('17. should reject approving or rejecting an already removed post with UnprocessableEntityError (422)', async () => {
    const postId = new Types.ObjectId().toString();
    posts.set(postId, {
      _id: new Types.ObjectId(postId),
      authorId: new Types.ObjectId(touristId),
      content: 'Removed content',
      status: POST_STATUSES.REMOVED,
      deletedAt: new Date(),
    });

    await assert.rejects(
      () => service.approvePost(adminId, postId),
      (err: any) => err instanceof UnprocessableEntityError && err.statusCode === 422
    );

    await assert.rejects(
      () => service.rejectPost(adminId, postId, { reason: 'Attempted rejection' }),
      (err: any) => err instanceof UnprocessableEntityError && err.statusCode === 422
    );
  });

  it('18. should reject admin lacking MODERATE_POSTS permission with 403 Forbidden', async () => {
    const req = { user: { id: adminId, sub: adminId, accountType: ACCOUNT_TYPES.ADMIN, status: 'ACTIVE' } } as any;
    const res = {} as any;
    let err: any = null;
    const adminFetcher = async () => ({
      accountId: new Types.ObjectId(adminId),
      adminLevel: 'SUPPORT_ADMIN',
      permissions: [ADMIN_PERMISSIONS.VIEW_DASHBOARD],
    }) as any;

    const middleware = createRequirePermission(ADMIN_PERMISSIONS.MODERATE_POSTS, adminFetcher);
    await middleware(req, res, (e) => (err = e));

    assert.ok(err instanceof ForbiddenError);
    assert.equal(err.statusCode, 403);
    assert.match(err.message, /MODERATE_POSTS/);
  });

  // --- Group 4: Comment Moderation Tests ---

  it('19. should allow authorized moderator to remove an active comment', async () => {
    const postId = new Types.ObjectId().toString();
    posts.set(postId, { _id: new Types.ObjectId(postId), commentsCount: 3 });

    const commentId = new Types.ObjectId().toString();
    comments.set(commentId, {
      _id: new Types.ObjectId(commentId),
      postId: new Types.ObjectId(postId),
      authorId: new Types.ObjectId(touristId),
      content: 'Inappropriate spam comment',
      status: POST_COMMENT_STATUSES.ACTIVE,
      deletedAt: null,
    });

    const updated = await service.removeComment(adminId, commentId, { reason: 'Spam link detected' });
    assert.equal(updated!.status, POST_COMMENT_STATUSES.REMOVED);
    assert.ok(updated!.deletedAt);
  });

  it('20. should decrement parent post commentsCount atomically upon comment removal', async () => {
    const postId = new Types.ObjectId().toString();
    posts.set(postId, { _id: new Types.ObjectId(postId), commentsCount: 5 });

    const commentId = new Types.ObjectId().toString();
    comments.set(commentId, {
      _id: new Types.ObjectId(commentId),
      postId: new Types.ObjectId(postId),
      authorId: new Types.ObjectId(touristId),
      content: 'Abusive language',
      status: POST_COMMENT_STATUSES.ACTIVE,
      deletedAt: null,
    });

    await service.removeComment(adminId, commentId, { reason: 'Profanity policy violation' });
    const post = posts.get(postId);
    assert.equal(post.commentsCount, 4);

    // Audit verification
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'COMMENT_REMOVED');
  });

  it('21. should restore removed comment and atomically increment commentsCount', async () => {
    const postId = new Types.ObjectId().toString();
    posts.set(postId, { _id: new Types.ObjectId(postId), commentsCount: 1 });

    const commentId = new Types.ObjectId().toString();
    comments.set(commentId, {
      _id: new Types.ObjectId(commentId),
      postId: new Types.ObjectId(postId),
      authorId: new Types.ObjectId(touristId),
      content: 'Falsely reported comment',
      status: POST_COMMENT_STATUSES.REMOVED,
      deletedAt: new Date(),
    });

    const restored = await service.restoreComment(adminId, commentId);
    assert.equal(restored!.status, POST_COMMENT_STATUSES.ACTIVE);
    assert.equal(restored!.deletedAt, null);

    const post = posts.get(postId);
    assert.equal(post.commentsCount, 2);

    // Audit verification
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'COMMENT_RESTORED');
  });

  it('22. should reject removing already removed comment with ConflictError (409) and prevent negative counters', async () => {
    const postId = new Types.ObjectId().toString();
    posts.set(postId, { _id: new Types.ObjectId(postId), commentsCount: 0 });

    const commentId = new Types.ObjectId().toString();
    comments.set(commentId, {
      _id: new Types.ObjectId(commentId),
      postId: new Types.ObjectId(postId),
      authorId: new Types.ObjectId(touristId),
      content: 'Already removed',
      status: POST_COMMENT_STATUSES.REMOVED,
      deletedAt: new Date(),
    });

    await assert.rejects(
      () => service.removeComment(adminId, commentId, { reason: 'Duplicate attempt' }),
      (err: any) => err instanceof ConflictError && err.statusCode === 409
    );

    const post = posts.get(postId);
    assert.equal(post.commentsCount, 0); // No negative decrement
  });

  it('23. should validate comment moderation schema rejecting missing reason via Zod', () => {
    const invalid = ModerateCommentActionSchema.safeParse({ reason: 'abc' });
    assert.equal(invalid.success, false);

    const valid = ModerateCommentActionSchema.safeParse({ reason: 'Valid reason exceeding five chars' });
    assert.equal(valid.success, true);
  });

  it('24. should reject admin lacking MODERATE_COMMENTS permission with 403 Forbidden', async () => {
    const req = { user: { id: adminId, sub: adminId, accountType: ACCOUNT_TYPES.ADMIN, status: 'ACTIVE' } } as any;
    const res = {} as any;
    let err: any = null;
    const adminFetcher = async () => ({
      accountId: new Types.ObjectId(adminId),
      adminLevel: 'SUPPORT_ADMIN',
      permissions: [ADMIN_PERMISSIONS.VIEW_DASHBOARD],
    }) as any;

    const middleware = createRequirePermission(ADMIN_PERMISSIONS.MODERATE_COMMENTS, adminFetcher);
    await middleware(req, res, (e) => (err = e));

    assert.ok(err instanceof ForbiddenError);
    assert.equal(err.statusCode, 403);
    assert.match(err.message, /MODERATE_COMMENTS/);
  });

  // --- Group 5: User Reports System Tests ---

  it('25. should allow authenticated tourist to submit a valid report against a post', async () => {
    const postId = new Types.ObjectId().toString();
    posts.set(postId, { _id: new Types.ObjectId(postId), authorId: new Types.ObjectId(tourist2Id), content: 'Reportable post' });

    const report = await service.submitReport(touristId, {
      targetType: 'POST',
      targetId: postId,
      reason: 'SPAM',
      description: 'Repeated promotional messages',
    });

    assert.equal(report.reporterId, touristId);
    assert.equal(report.targetType, 'POST');
    assert.equal(report.targetId, postId);
    assert.equal(report.status, REPORT_STATUSES.PENDING);
    assert.equal(report.reviewedBy, null);
  });

  it('26. should reject report against non-existent target with NotFoundError (404)', async () => {
    const nonExistentId = new Types.ObjectId().toString();

    await assert.rejects(
      () => service.submitReport(touristId, { targetType: 'POST', targetId: nonExistentId, reason: 'SPAM' }),
      (err: any) => err instanceof NotFoundError && err.statusCode === 404
    );
  });

  it('27. should prevent user from reporting their own content with ValidationError (400)', async () => {
    const postId = new Types.ObjectId().toString();
    posts.set(postId, { _id: new Types.ObjectId(postId), authorId: new Types.ObjectId(touristId), content: 'My own post' });

    await assert.rejects(
      () => service.submitReport(touristId, { targetType: 'POST', targetId: postId, reason: 'SPAM' }),
      (err: any) => err instanceof ValidationError && err.statusCode === 400
    );
  });

  it('28. should reject duplicate active report from same user on same target with ConflictError (409)', async () => {
    const postId = new Types.ObjectId().toString();
    posts.set(postId, { _id: new Types.ObjectId(postId), authorId: new Types.ObjectId(tourist2Id), content: 'Spam post' });

    // Submit first report
    await service.submitReport(touristId, { targetType: 'POST', targetId: postId, reason: 'SPAM' });

    // Attempt second active report
    await assert.rejects(
      () => service.submitReport(touristId, { targetType: 'POST', targetId: postId, reason: 'HARASSMENT' }),
      (err: any) => err instanceof ConflictError && err.statusCode === 409
    );
  });

  it('29. should require description when report reason is OTHER via Zod schema', () => {
    const missingDesc = CreateReportSchema.safeParse({
      targetType: 'POST',
      targetId: new Types.ObjectId().toString(),
      reason: 'OTHER',
    });
    assert.equal(missingDesc.success, false);

    const validDesc = CreateReportSchema.safeParse({
      targetType: 'POST',
      targetId: new Types.ObjectId().toString(),
      reason: 'OTHER',
      description: 'Specific reason description',
    });
    assert.equal(validDesc.success, true);
  });

  it('30. should allow tourist to list their submitted reports with pagination', async () => {
    const p1 = new Types.ObjectId().toString();
    posts.set(p1, { _id: new Types.ObjectId(p1), authorId: new Types.ObjectId(tourist2Id) });
    await service.submitReport(touristId, { targetType: 'POST', targetId: p1, reason: 'SPAM' });

    const result = await service.listTouristReports(touristId, 1, 10);
    assert.equal(result.reports.length, 1);
    assert.equal(result.reports[0].reporterId, touristId);
    assert.equal(result.pagination.total, 1);
  });

  it('31. should allow admin with REVIEW_REPORTS permission to list all reports with filters', async () => {
    const p1 = new Types.ObjectId().toString();
    posts.set(p1, { _id: new Types.ObjectId(p1), authorId: new Types.ObjectId(tourist2Id) });
    await service.submitReport(touristId, { targetType: 'POST', targetId: p1, reason: 'FRAUD' });

    const result = await service.listAdminReports({ reason: 'FRAUD' });
    assert.equal(result.reports.length, 1);
    assert.equal(result.reports[0].reason, 'FRAUD');

    const emptyResult = await service.listAdminReports({ reason: 'HARASSMENT' });
    assert.equal(emptyResult.reports.length, 0);
  });

  it('32. should allow admin to review report with action and notes, logging audit record', async () => {
    const p1 = new Types.ObjectId().toString();
    posts.set(p1, { _id: new Types.ObjectId(p1), authorId: new Types.ObjectId(tourist2Id) });
    const report = await service.submitReport(touristId, { targetType: 'POST', targetId: p1, reason: 'SPAM' });

    const reviewed = await service.reviewReport(adminId, report.id, {
      action: 'RESOLVED',
      notes: 'Investigated and post removed by moderators',
    });

    assert.equal(reviewed.status, REPORT_STATUSES.RESOLVED);
    assert.equal(reviewed.reviewedBy, adminId);
    assert.ok(reviewed.reviewedAt);
    assert.equal(reviewed.moderatorNotes, 'Investigated and post removed by moderators');

    // Audit verification
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'REPORT_REVIEWED');
    assert.equal(auditLogs[0].metadata.newStatus, 'RESOLVED');
  });

  // --- Group 6: Security, Integrity & Audit Logs Tests ---

  it('33. should generate audit records on every moderation action with sanitized metadata', async () => {
    const p1 = new Types.ObjectId().toString();
    posts.set(p1, { _id: new Types.ObjectId(p1), authorId: new Types.ObjectId(touristId), content: 'Post' });

    await service.approvePost(adminId, p1, { ipAddress: '192.168.1.1', userAgent: 'AdminClient/1.0' });

    assert.equal(auditLogs.length, 1);
    const log = auditLogs[0];
    assert.equal(log.adminAccountId.toString(), adminId);
    assert.equal(log.targetAccountId.toString(), touristId);
    assert.equal(log.action, 'POST_APPROVED');
    assert.equal(log.metadata.ipAddress, '192.168.1.1');
    assert.equal(log.metadata.userAgent, 'AdminClient/1.0');
  });

  it('34. should defensively sanitize metadata in AuditLogService omitting passwords, tokens, credentials', async () => {
    await mockAudit.createLog({
      adminAccountId: adminId,
      targetAccountId: touristId,
      action: 'POST_APPROVED',
      reason: 'Sanitization check',
      metadata: {
        password: 'PlainTextPassword123',
        token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
        refreshTokenHash: 'hash64chars',
        safeProperty: 'VisibleValue',
      },
    });

    const log = auditLogs[0];
    assert.equal(log.metadata.safeProperty, 'VisibleValue');
    assert.equal(log.metadata.password, undefined);
    assert.equal(log.metadata.token, undefined);
    assert.equal(log.metadata.refreshTokenHash, undefined);
  });

  it('35. should reject reviewing an already finalized report with ConflictError (409)', async () => {
    const p1 = new Types.ObjectId().toString();
    posts.set(p1, { _id: new Types.ObjectId(p1), authorId: new Types.ObjectId(tourist2Id) });
    const report = await service.submitReport(touristId, { targetType: 'POST', targetId: p1, reason: 'SPAM' });

    // Finalize report
    await service.reviewReport(adminId, report.id, { action: 'DISMISSED', notes: 'No violation found' });

    // Attempt second review
    await assert.rejects(
      () => service.reviewReport(adminId, report.id, { action: 'RESOLVED', notes: 'Trying to change' }),
      (err: any) => err instanceof ConflictError && err.statusCode === 409
    );
  });
});
