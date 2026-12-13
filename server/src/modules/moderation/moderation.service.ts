import { Types, type FilterQuery } from 'mongoose';
import {
  POST_STATUSES,
  POST_COMMENT_STATUSES,
  DESTINATION_SUBMISSION_STATUSES,
  REPORT_STATUSES,
  type PostStatus,
  type PostCommentStatus,
  type ReportStatus,
} from '@keram/constants';
import {
  ModerationRepository,
  moderationRepository as defaultModerationRepo,
} from './moderation.repository.js';
import {
  DestinationsService,
  destinationsService as defaultDestinationsService,
} from '../destinations/destinations.service.js';
import {
  AuditLogService,
  auditLogService as defaultAuditService,
} from '../audit/audit-log.service.js';
import {
  NotFoundError,
  ConflictError,
  ValidationError,
  UnprocessableEntityError,
} from '../../shared/errors/index.js';
import type { IDestinationSubmissionDocument } from '../destinations/destinations.types.js';
import type { IPostDocument } from '../posts/post.types.js';
import type { IPostCommentDocument } from '../posts/post-comment.model.js';
import type { IReportDocument } from './report.model.js';
import type {
  ModerationQueueQuery,
  UnifiedModerationQueueItem,
  PaginatedModerationQueueResult,
  ModerateDestinationApproveDTO,
  ModerateDestinationRejectDTO,
  ModeratePostActionDTO,
  ModerateCommentActionDTO,
  CreateReportDTO,
  ReviewReportDTO,
  ReportDTO,
  PaginatedReportsResult,
} from './moderation.types.js';

export class ModerationService {
  constructor(
    private readonly repository: ModerationRepository = defaultModerationRepo,
    private readonly destinationsService: DestinationsService = defaultDestinationsService,
    private readonly auditService: AuditLogService = defaultAuditService
  ) {}

  // --- 1. Centralized Moderation Queue ---

  public async getModerationQueue(
    query: ModerationQueueQuery
  ): Promise<PaginatedModerationQueueResult> {
    const page = query.page || 1;
    const limit = query.limit || 20;

    if (query.contentType === 'DESTINATION') {
      const filter: FilterQuery<IDestinationSubmissionDocument> = {};
      filter.submissionStatus = query.moderationStatus || DESTINATION_SUBMISSION_STATUSES.PENDING;
      if (query.district) filter.district = query.district;
      if (query.creatorId && Types.ObjectId.isValid(query.creatorId)) {
        filter.submittedBy = new Types.ObjectId(query.creatorId);
      }
      if (query.startDate || query.endDate) {
        filter.createdAt = {};
        if (query.startDate) filter.createdAt.$gte = new Date(query.startDate);
        if (query.endDate) filter.createdAt.$lte = new Date(query.endDate);
      }

      const { submissions, total } = await this.repository.findSubmissions(filter, page, limit);
      const items: UnifiedModerationQueueItem[] = submissions.map((s) => ({
        id: s._id.toString(),
        contentType: 'DESTINATION',
        creator: {
          id: s.submittedBy?._id?.toString() || s.submittedBy?.toString() || '',
          email: (s.submittedBy as { email?: string })?.email,
        },
        previewContent: `${s.name}: ${s.description.slice(0, 150)}...`,
        status: s.submissionStatus,
        district: s.district,
        createdAt: s.createdAt,
      }));

      const totalPages = Math.ceil(total / limit) || 1;
      return {
        items,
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

    if (query.contentType === 'POST') {
      const filter: FilterQuery<IPostDocument> = {};
      filter.status = (query.moderationStatus as PostStatus) || POST_STATUSES.PENDING;
      if (query.creatorId && Types.ObjectId.isValid(query.creatorId)) {
        filter.authorId = new Types.ObjectId(query.creatorId);
      }
      if (query.startDate || query.endDate) {
        filter.createdAt = {};
        if (query.startDate) filter.createdAt.$gte = new Date(query.startDate);
        if (query.endDate) filter.createdAt.$lte = new Date(query.endDate);
      }

      const { posts, total } = await this.repository.findPosts(filter, page, limit);
      const items: UnifiedModerationQueueItem[] = posts.map((p) => ({
        id: p._id.toString(),
        contentType: 'POST',
        creator: {
          id: p.authorId?._id?.toString() || p.authorId?.toString() || '',
          email: (p.authorId as { email?: string })?.email,
        },
        previewContent: p.content.slice(0, 150),
        status: p.status,
        createdAt: p.createdAt,
      }));

      const totalPages = Math.ceil(total / limit) || 1;
      return {
        items,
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

    if (query.contentType === 'COMMENT') {
      const filter: FilterQuery<IPostCommentDocument> = {};
      filter.status = (query.moderationStatus as PostCommentStatus) || POST_COMMENT_STATUSES.ACTIVE;
      if (query.creatorId && Types.ObjectId.isValid(query.creatorId)) {
        filter.authorId = new Types.ObjectId(query.creatorId);
      }
      if (query.startDate || query.endDate) {
        filter.createdAt = {};
        if (query.startDate) filter.createdAt.$gte = new Date(query.startDate);
        if (query.endDate) filter.createdAt.$lte = new Date(query.endDate);
      }

      const { comments, total } = await this.repository.findComments(filter, page, limit);
      const items: UnifiedModerationQueueItem[] = comments.map((c) => ({
        id: c._id.toString(),
        contentType: 'COMMENT',
        creator: {
          id: c.authorId?._id?.toString() || c.authorId?.toString() || '',
          email: (c.authorId as { email?: string })?.email,
        },
        previewContent: c.content.slice(0, 150),
        status: c.status,
        createdAt: c.createdAt,
      }));

      const totalPages = Math.ceil(total / limit) || 1;
      return {
        items,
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

    // Default Unified Queue: bounded query across pending items in each collection
    const subLimit = Math.max(1, Math.ceil(limit / 3));
    const [subResult, postResult, commResult] = await Promise.all([
      this.repository.findSubmissions(
        { submissionStatus: DESTINATION_SUBMISSION_STATUSES.PENDING },
        1,
        subLimit
      ),
      this.repository.findPosts({ status: POST_STATUSES.PENDING }, 1, subLimit),
      this.repository.findComments({ status: POST_COMMENT_STATUSES.ACTIVE }, 1, subLimit),
    ]);

    const unifiedItems: UnifiedModerationQueueItem[] = [
      ...subResult.submissions.map((s) => ({
        id: s._id.toString(),
        contentType: 'DESTINATION' as const,
        creator: {
          id: s.submittedBy?._id?.toString() || s.submittedBy?.toString() || '',
          email: (s.submittedBy as { email?: string })?.email,
        },
        previewContent: `${s.name}: ${s.description.slice(0, 150)}...`,
        status: s.submissionStatus,
        district: s.district,
        createdAt: s.createdAt,
      })),
      ...postResult.posts.map((p) => ({
        id: p._id.toString(),
        contentType: 'POST' as const,
        creator: {
          id: p.authorId?._id?.toString() || p.authorId?.toString() || '',
          email: (p.authorId as { email?: string })?.email,
        },
        previewContent: p.content.slice(0, 150),
        status: p.status,
        createdAt: p.createdAt,
      })),
      ...commResult.comments.map((c) => ({
        id: c._id.toString(),
        contentType: 'COMMENT' as const,
        creator: {
          id: c.authorId?._id?.toString() || c.authorId?.toString() || '',
          email: (c.authorId as { email?: string })?.email,
        },
        previewContent: c.content.slice(0, 150),
        status: c.status,
        createdAt: c.createdAt,
      })),
    ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const total = subResult.total + postResult.total + commResult.total;
    const totalPages = Math.ceil(total / limit) || 1;

    return {
      items: unifiedItems.slice(0, limit),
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

  // --- 2. Destination Submission Moderation ---

  public async getDestinationSubmissions(
    query: { submissionStatus?: string; district?: string; page?: number; limit?: number }
  ) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const filter: FilterQuery<IDestinationSubmissionDocument> = {};
    if (query.submissionStatus) filter.submissionStatus = query.submissionStatus;
    if (query.district) filter.district = query.district;

    const { submissions, total } = await this.repository.findSubmissions(filter, page, limit);
    const totalPages = Math.ceil(total / limit) || 1;

    return {
      submissions,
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

  public async approveDestinationSubmission(
    adminId: string,
    submissionId: string,
    input: ModerateDestinationApproveDTO,
    meta: { ipAddress?: string; userAgent?: string } = {}
  ) {
    if (!Types.ObjectId.isValid(submissionId)) {
      throw new NotFoundError('Destination submission not found');
    }

    const submission = await this.repository.findSubmissionById(submissionId);
    if (!submission) {
      throw new NotFoundError('Destination submission not found');
    }

    if (submission.submissionStatus !== DESTINATION_SUBMISSION_STATUSES.PENDING) {
      throw new ConflictError('Submission has already been reviewed');
    }

    const result = await this.destinationsService.reviewSubmission(adminId, submissionId, {
      action: 'APPROVE',
      publicationStatus: input.publicationStatus,
      notes: input.notes,
      shortDescription: input.shortDescription,
    });

    await this.auditService.createLog({
      adminAccountId: adminId,
      targetAccountId: submission.submittedBy,
      action: 'DESTINATION_SUBMISSION_APPROVED',
      reason: input.notes || 'Destination submission approved by administrator',
      metadata: {
        submissionId,
        destinationId: result.destination?._id?.toString(),
        previousStatus: DESTINATION_SUBMISSION_STATUSES.PENDING,
        newStatus: DESTINATION_SUBMISSION_STATUSES.APPROVED,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    return result;
  }

  public async rejectDestinationSubmission(
    adminId: string,
    submissionId: string,
    input: ModerateDestinationRejectDTO,
    meta: { ipAddress?: string; userAgent?: string } = {}
  ) {
    if (!Types.ObjectId.isValid(submissionId)) {
      throw new NotFoundError('Destination submission not found');
    }

    const submission = await this.repository.findSubmissionById(submissionId);
    if (!submission) {
      throw new NotFoundError('Destination submission not found');
    }

    if (submission.submissionStatus !== DESTINATION_SUBMISSION_STATUSES.PENDING) {
      throw new ConflictError('Submission has already been reviewed');
    }

    const result = await this.destinationsService.reviewSubmission(adminId, submissionId, {
      action: 'REJECT',
      notes: input.notes,
    });

    await this.auditService.createLog({
      adminAccountId: adminId,
      targetAccountId: submission.submittedBy,
      action: 'DESTINATION_SUBMISSION_REJECTED',
      reason: input.notes,
      metadata: {
        submissionId,
        previousStatus: DESTINATION_SUBMISSION_STATUSES.PENDING,
        newStatus: DESTINATION_SUBMISSION_STATUSES.REJECTED,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    return result;
  }

  // --- 3. Social Post Moderation ---

  public async getModerationPosts(query: { status?: PostStatus; page?: number; limit?: number }) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const filter: FilterQuery<IPostDocument> = {};
    if (query.status) {
      filter.status = query.status;
    }

    const { posts, total } = await this.repository.findPosts(filter, page, limit);
    const totalPages = Math.ceil(total / limit) || 1;

    return {
      posts,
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

  public async approvePost(
    adminId: string,
    postId: string,
    meta: { ipAddress?: string; userAgent?: string } = {}
  ) {
    if (!Types.ObjectId.isValid(postId)) {
      throw new NotFoundError('Post not found');
    }

    const post = await this.repository.findPostById(postId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    if (post.status === POST_STATUSES.PUBLISHED) {
      throw new ConflictError('Post is already published');
    }

    if (post.status === POST_STATUSES.REMOVED || Boolean(post.deletedAt)) {
      throw new UnprocessableEntityError('Cannot approve a removed post');
    }

    const previousStatus = post.status;
    const updatedPost = await this.repository.updatePostStatus(
      postId,
      POST_STATUSES.PUBLISHED,
      null
    );

    await this.auditService.createLog({
      adminAccountId: adminId,
      targetAccountId: post.authorId,
      action: 'POST_APPROVED',
      reason: 'Post approved by administrator',
      metadata: {
        postId,
        previousStatus,
        newStatus: POST_STATUSES.PUBLISHED,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    return updatedPost;
  }

  public async rejectPost(
    adminId: string,
    postId: string,
    input: ModeratePostActionDTO,
    meta: { ipAddress?: string; userAgent?: string } = {}
  ) {
    if (!Types.ObjectId.isValid(postId)) {
      throw new NotFoundError('Post not found');
    }

    const post = await this.repository.findPostById(postId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    if (post.status === POST_STATUSES.REJECTED) {
      throw new ConflictError('Post is already rejected');
    }

    if (post.status === POST_STATUSES.REMOVED || Boolean(post.deletedAt)) {
      throw new UnprocessableEntityError('Cannot reject a removed post');
    }

    const previousStatus = post.status;
    const updatedPost = await this.repository.updatePostStatus(postId, POST_STATUSES.REJECTED);

    await this.auditService.createLog({
      adminAccountId: adminId,
      targetAccountId: post.authorId,
      action: 'POST_REJECTED',
      reason: input.reason,
      metadata: {
        postId,
        previousStatus,
        newStatus: POST_STATUSES.REJECTED,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    return updatedPost;
  }

  public async removePost(
    adminId: string,
    postId: string,
    input: ModeratePostActionDTO,
    meta: { ipAddress?: string; userAgent?: string } = {}
  ) {
    if (!Types.ObjectId.isValid(postId)) {
      throw new NotFoundError('Post not found');
    }

    const post = await this.repository.findPostById(postId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    if (post.status === POST_STATUSES.REMOVED && Boolean(post.deletedAt)) {
      throw new ConflictError('Post is already removed');
    }

    const previousStatus = post.status;
    const updatedPost = await this.repository.updatePostStatus(
      postId,
      POST_STATUSES.REMOVED,
      new Date()
    );

    await this.auditService.createLog({
      adminAccountId: adminId,
      targetAccountId: post.authorId,
      action: 'POST_REMOVED',
      reason: input.reason,
      metadata: {
        postId,
        previousStatus,
        newStatus: POST_STATUSES.REMOVED,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    return updatedPost;
  }

  // --- 4. Comment Moderation ---

  public async getModerationComments(
    query: { status?: PostCommentStatus; postId?: string; page?: number; limit?: number }
  ) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const filter: FilterQuery<IPostCommentDocument> = {};
    if (query.status) filter.status = query.status;
    if (query.postId && Types.ObjectId.isValid(query.postId)) {
      filter.postId = new Types.ObjectId(query.postId);
    }

    const { comments, total } = await this.repository.findComments(filter, page, limit);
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

  public async removeComment(
    adminId: string,
    commentId: string,
    input: ModerateCommentActionDTO,
    meta: { ipAddress?: string; userAgent?: string } = {}
  ) {
    if (!Types.ObjectId.isValid(commentId)) {
      throw new NotFoundError('Comment not found');
    }

    const comment = await this.repository.findCommentById(commentId);
    if (!comment) {
      throw new NotFoundError('Comment not found');
    }

    if (comment.status === POST_COMMENT_STATUSES.REMOVED && Boolean(comment.deletedAt)) {
      throw new ConflictError('Comment is already removed');
    }

    const updatedComment = await this.repository.removeComment(commentId);
    if (updatedComment) {
      await this.repository.adjustPostCommentsCount(updatedComment.postId, -1);
    }

    await this.auditService.createLog({
      adminAccountId: adminId,
      targetAccountId: comment.authorId,
      action: 'COMMENT_REMOVED',
      reason: input.reason,
      metadata: {
        commentId,
        postId: comment.postId.toString(),
        previousStatus: comment.status,
        newStatus: POST_COMMENT_STATUSES.REMOVED,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    return updatedComment;
  }

  public async restoreComment(
    adminId: string,
    commentId: string,
    meta: { ipAddress?: string; userAgent?: string } = {}
  ) {
    if (!Types.ObjectId.isValid(commentId)) {
      throw new NotFoundError('Comment not found');
    }

    const comment = await this.repository.findCommentById(commentId);
    if (!comment) {
      throw new NotFoundError('Comment not found');
    }

    if (comment.status === POST_COMMENT_STATUSES.ACTIVE && !comment.deletedAt) {
      throw new ConflictError('Comment is already active');
    }

    const updatedComment = await this.repository.restoreComment(commentId);
    if (updatedComment) {
      await this.repository.adjustPostCommentsCount(updatedComment.postId, 1);
    }

    await this.auditService.createLog({
      adminAccountId: adminId,
      targetAccountId: comment.authorId,
      action: 'COMMENT_RESTORED',
      reason: 'Comment restored by administrator',
      metadata: {
        commentId,
        postId: comment.postId.toString(),
        previousStatus: comment.status,
        newStatus: POST_COMMENT_STATUSES.ACTIVE,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    return updatedComment;
  }

  // --- 5. User Reports System ---

  public async submitReport(reporterId: string, data: CreateReportDTO): Promise<ReportDTO> {
    const target = await this.repository.findTargetEntity(data.targetType, data.targetId);
    if (!target.exists) {
      throw new NotFoundError(`Reported ${data.targetType.toLowerCase()} not found`);
    }

    // Prevent users from reporting their own content or account
    if (target.creatorAccountId && target.creatorAccountId === reporterId) {
      throw new ValidationError('Cannot submit a report against your own content or account');
    }

    // Check for duplicate active reports
    const existingActive = await this.repository.findActiveReport(
      reporterId,
      data.targetType,
      data.targetId
    );
    if (existingActive) {
      throw new ConflictError('You have already submitted an active report for this content');
    }

    const report = await this.repository.createReport(reporterId, data);
    return this.mapReportToDTO(report);
  }

  public async listTouristReports(
    reporterId: string,
    page = 1,
    limit = 10
  ): Promise<PaginatedReportsResult> {
    const { reports, total } = await this.repository.findReports(
      { reporterId: new Types.ObjectId(reporterId) },
      page,
      limit
    );
    const totalPages = Math.ceil(total / limit) || 1;

    return {
      reports: reports.map((r) => this.mapReportToDTO(r)),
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

  public async listAdminReports(query: {
    status?: ReportStatus;
    targetType?: string;
    reason?: string;
    page?: number;
    limit?: number;
  }): Promise<PaginatedReportsResult> {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const filter: FilterQuery<IReportDocument> = {};
    if (query.status) filter.status = query.status;
    if (query.targetType) filter.targetType = query.targetType;
    if (query.reason) filter.reason = query.reason;

    const { reports, total } = await this.repository.findReports(filter, page, limit);
    const totalPages = Math.ceil(total / limit) || 1;

    return {
      reports: reports.map((r) => this.mapReportToDTO(r)),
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

  public async reviewReport(
    adminId: string,
    reportId: string,
    input: ReviewReportDTO,
    meta: { ipAddress?: string; userAgent?: string } = {}
  ): Promise<ReportDTO> {
    if (!Types.ObjectId.isValid(reportId)) {
      throw new NotFoundError('Report not found');
    }

    const report = await this.repository.findReportById(reportId);
    if (!report) {
      throw new NotFoundError('Report not found');
    }

    if (
      report.status === REPORT_STATUSES.RESOLVED ||
      report.status === REPORT_STATUSES.DISMISSED
    ) {
      throw new ConflictError('Report has already been finalized');
    }

    const targetStatus = input.action as ReportStatus;
    const previousStatus = report.status;

    const updatedReport = await this.repository.updateReportReview(
      reportId,
      targetStatus,
      adminId,
      input.notes
    );

    await this.auditService.createLog({
      adminAccountId: adminId,
      targetAccountId: report.reporterId,
      action: 'REPORT_REVIEWED',
      reason: input.notes || `Report transitioned to ${targetStatus}`,
      metadata: {
        reportId,
        targetType: report.targetType,
        targetId: report.targetId.toString(),
        previousStatus,
        newStatus: targetStatus,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    return this.mapReportToDTO(updatedReport!);
  }

  private mapReportToDTO(report: IReportDocument): ReportDTO {
    return {
      id: report._id.toString(),
      reporterId: report.reporterId.toString(),
      targetType: report.targetType,
      targetId: report.targetId.toString(),
      reason: report.reason,
      description: report.description,
      status: report.status,
      reviewedBy: report.reviewedBy?.toString() || null,
      reviewedAt: report.reviewedAt || null,
      moderatorNotes: report.moderatorNotes || null,
      createdAt: report.createdAt,
      updatedAt: report.updatedAt,
    };
  }
}

export const moderationService = new ModerationService();
