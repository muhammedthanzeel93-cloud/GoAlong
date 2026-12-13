import mongoose, { Types, type ClientSession, type FilterQuery } from 'mongoose';
import {
  POST_STATUSES,
  POST_COMMENT_STATUSES,
  REPORT_STATUSES,
  type PostStatus,
  type ReportStatus,
  type ReportTargetType,
} from '@keram/constants';
import { DestinationSubmissionModel } from '../destinations/destination-submission.model.js';
import type { IDestinationSubmissionDocument } from '../destinations/destinations.types.js';
import { DestinationModel } from '../destinations/destination.model.js';
import { PostModel } from '../posts/post.model.js';
import type { IPostDocument } from '../posts/post.types.js';
import { PostCommentModel, type IPostCommentDocument } from '../posts/post-comment.model.js';
import { AccountModel } from '../auth/account.model.js';
import { ReportModel, type IReportDocument } from './report.model.js';
import type { CreateReportDTO } from './moderation.types.js';

export class ModerationRepository {
  public async startSession(): Promise<ClientSession> {
    return mongoose.startSession();
  }

  // --- Destination Submissions ---

  public async findSubmissions(
    filter: FilterQuery<IDestinationSubmissionDocument> = {},
    page = 1,
    limit = 20
  ): Promise<{ submissions: IDestinationSubmissionDocument[]; total: number }> {
    const skip = (page - 1) * limit;
    const [submissions, total] = await Promise.all([
      DestinationSubmissionModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('submittedBy', 'email')
        .exec(),
      DestinationSubmissionModel.countDocuments(filter).exec(),
    ]);

    return { submissions, total };
  }

  public async findSubmissionById(id: string): Promise<IDestinationSubmissionDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return DestinationSubmissionModel.findById(id).exec();
  }

  public async updateSubmission(
    id: string,
    update: Partial<IDestinationSubmissionDocument>,
    session?: ClientSession
  ): Promise<IDestinationSubmissionDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return DestinationSubmissionModel.findByIdAndUpdate(
      id,
      { $set: update },
      { new: true, runValidators: true, session }
    ).exec();
  }

  // --- Posts ---

  public async findPosts(
    filter: FilterQuery<IPostDocument> = {},
    page = 1,
    limit = 20
  ): Promise<{ posts: IPostDocument[]; total: number }> {
    const skip = (page - 1) * limit;
    const [posts, total] = await Promise.all([
      PostModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('authorId', 'email')
        .exec(),
      PostModel.countDocuments(filter).exec(),
    ]);

    return { posts, total };
  }

  public async findPostById(id: string): Promise<IPostDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return PostModel.findById(id).exec();
  }

  public async updatePostStatus(
    id: string,
    status: PostStatus,
    deletedAt: Date | null = null,
    session?: ClientSession
  ): Promise<IPostDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    const updateObj: Record<string, unknown> = { status, deletedAt };
    if (status === POST_STATUSES.PUBLISHED) {
      updateObj.publishedAt = new Date();
    }

    return PostModel.findByIdAndUpdate(
      id,
      { $set: updateObj },
      { new: true, runValidators: true, session }
    ).exec();
  }

  // --- Comments ---

  public async findComments(
    filter: FilterQuery<IPostCommentDocument> = {},
    page = 1,
    limit = 20
  ): Promise<{ comments: IPostCommentDocument[]; total: number }> {
    const skip = (page - 1) * limit;
    const [comments, total] = await Promise.all([
      PostCommentModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('authorId', 'email')
        .exec(),
      PostCommentModel.countDocuments(filter).exec(),
    ]);

    return { comments, total };
  }

  public async findCommentById(id: string): Promise<IPostCommentDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return PostCommentModel.findById(id).exec();
  }

  public async removeComment(
    id: string,
    session?: ClientSession
  ): Promise<IPostCommentDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return PostCommentModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), status: POST_COMMENT_STATUSES.ACTIVE },
      { $set: { status: POST_COMMENT_STATUSES.REMOVED, deletedAt: new Date() } },
      { new: true, session }
    ).exec();
  }

  public async restoreComment(
    id: string,
    session?: ClientSession
  ): Promise<IPostCommentDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return PostCommentModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), status: POST_COMMENT_STATUSES.REMOVED },
      { $set: { status: POST_COMMENT_STATUSES.ACTIVE, deletedAt: null } },
      { new: true, session }
    ).exec();
  }

  public async adjustPostCommentsCount(
    postId: Types.ObjectId | string,
    amount: number,
    session?: ClientSession
  ): Promise<void> {
    const filter: Record<string, unknown> = { _id: postId };
    if (amount < 0) {
      filter.commentsCount = { $gt: 0 };
    }

    await PostModel.updateOne(filter, { $inc: { commentsCount: amount } }, { session }).exec();
  }

  // --- Reports ---

  public async createReport(
    reporterId: string,
    data: CreateReportDTO,
    session?: ClientSession
  ): Promise<IReportDocument> {
    const report = new ReportModel({
      reporterId: new Types.ObjectId(reporterId),
      targetType: data.targetType,
      targetId: new Types.ObjectId(data.targetId),
      reason: data.reason,
      description: data.description?.trim(),
      status: REPORT_STATUSES.PENDING,
    });

    return report.save({ session });
  }

  public async findActiveReport(
    reporterId: string,
    targetType: ReportTargetType,
    targetId: string
  ): Promise<IReportDocument | null> {
    if (!Types.ObjectId.isValid(reporterId) || !Types.ObjectId.isValid(targetId)) return null;
    return ReportModel.findOne({
      reporterId: new Types.ObjectId(reporterId),
      targetType,
      targetId: new Types.ObjectId(targetId),
      status: { $in: [REPORT_STATUSES.PENDING, REPORT_STATUSES.UNDER_REVIEW] },
    }).exec();
  }

  public async findReportById(id: string): Promise<IReportDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return ReportModel.findById(id).exec();
  }

  public async findReports(
    filter: FilterQuery<IReportDocument> = {},
    page = 1,
    limit = 20
  ): Promise<{ reports: IReportDocument[]; total: number }> {
    const skip = (page - 1) * limit;
    const [reports, total] = await Promise.all([
      ReportModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('reporterId', 'email')
        .populate('reviewedBy', 'email')
        .exec(),
      ReportModel.countDocuments(filter).exec(),
    ]);

    return { reports, total };
  }

  public async updateReportReview(
    id: string,
    status: ReportStatus,
    adminId: string,
    moderatorNotes?: string,
    session?: ClientSession
  ): Promise<IReportDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return ReportModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(id),
        status: { $in: [REPORT_STATUSES.PENDING, REPORT_STATUSES.UNDER_REVIEW] },
      },
      {
        $set: {
          status,
          reviewedBy: new Types.ObjectId(adminId),
          reviewedAt: new Date(),
          moderatorNotes: moderatorNotes?.trim() || null,
        },
      },
      { new: true, runValidators: true, session }
    ).exec();
  }

  // --- Target Verification Lookups ---

  public async findTargetEntity(
    targetType: ReportTargetType,
    targetId: string
  ): Promise<{ exists: boolean; creatorAccountId: string | null }> {
    if (!Types.ObjectId.isValid(targetId)) {
      return { exists: false, creatorAccountId: null };
    }

    switch (targetType) {
      case 'DESTINATION': {
        const dest = await DestinationModel.findById(targetId).select('createdBy').exec();
        if (!dest) return { exists: false, creatorAccountId: null };
        return { exists: true, creatorAccountId: dest.createdBy?.toString() || null };
      }
      case 'POST': {
        const post = await PostModel.findById(targetId).select('authorId').exec();
        if (!post) return { exists: false, creatorAccountId: null };
        return { exists: true, creatorAccountId: post.authorId.toString() };
      }
      case 'COMMENT': {
        const comment = await PostCommentModel.findById(targetId).select('authorId').exec();
        if (!comment) return { exists: false, creatorAccountId: null };
        return { exists: true, creatorAccountId: comment.authorId.toString() };
      }
      case 'ACCOUNT': {
        const account = await AccountModel.findById(targetId).select('_id').exec();
        if (!account) return { exists: false, creatorAccountId: null };
        return { exists: true, creatorAccountId: account._id.toString() };
      }
      default:
        return { exists: false, creatorAccountId: null };
    }
  }
}

export const moderationRepository = new ModerationRepository();
