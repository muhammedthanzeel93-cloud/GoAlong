import type { Request, Response, NextFunction } from 'express';
import {
  ModerationService,
  moderationService as defaultModerationService,
} from './moderation.service.js';
import type {
  ModerationQueueQuery,
  ModerateDestinationApproveDTO,
  ModerateDestinationRejectDTO,
  ModeratePostActionDTO,
  ModerateCommentActionDTO,
  CreateReportDTO,
  ReviewReportDTO,
} from './moderation.types.js';

export class ModerationController {
  constructor(
    private readonly service: ModerationService = defaultModerationService
  ) {}

  // --- Queue ---

  public getModerationQueue = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const query = req.query as unknown as ModerationQueueQuery;
      const result = await this.service.getModerationQueue(query);
      res.status(200).json({
        success: true,
        data: result.items,
        pagination: result.pagination,
        timestamp: new Date(),
      });
    } catch (err) {
      next(err);
    }
  };

  // --- Destinations ---

  public getDestinationSubmissions = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const query = req.query as unknown as {
        submissionStatus?: string;
        district?: string;
        page?: number;
        limit?: number;
      };
      const result = await this.service.getDestinationSubmissions(query);
      res.status(200).json({
        success: true,
        data: result.submissions,
        pagination: result.pagination,
        timestamp: new Date(),
      });
    } catch (err) {
      next(err);
    }
  };

  public approveDestinationSubmission = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const adminId = req.user!.id;
      const body = req.body as ModerateDestinationApproveDTO;
      const result = await this.service.approveDestinationSubmission(
        adminId,
        req.params.submissionId,
        body,
        { ipAddress: req.ip, userAgent: req.get('user-agent') }
      );
      res.status(200).json({
        success: true,
        data: result,
        message: 'Destination submission approved successfully',
        timestamp: new Date(),
      });
    } catch (err) {
      next(err);
    }
  };

  public rejectDestinationSubmission = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const adminId = req.user!.id;
      const body = req.body as ModerateDestinationRejectDTO;
      const result = await this.service.rejectDestinationSubmission(
        adminId,
        req.params.submissionId,
        body,
        { ipAddress: req.ip, userAgent: req.get('user-agent') }
      );
      res.status(200).json({
        success: true,
        data: result,
        message: 'Destination submission rejected',
        timestamp: new Date(),
      });
    } catch (err) {
      next(err);
    }
  };

  // --- Posts ---

  public getModerationPosts = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const query = req.query as unknown as { page?: number; limit?: number };
      const result = await this.service.getModerationPosts(query);
      res.status(200).json({
        success: true,
        data: result.posts,
        pagination: result.pagination,
        timestamp: new Date(),
      });
    } catch (err) {
      next(err);
    }
  };

  public approvePost = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const adminId = req.user!.id;
      const post = await this.service.approvePost(adminId, req.params.postId, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(200).json({
        success: true,
        data: post,
        message: 'Post approved successfully',
        timestamp: new Date(),
      });
    } catch (err) {
      next(err);
    }
  };

  public rejectPost = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const adminId = req.user!.id;
      const body = req.body as ModeratePostActionDTO;
      const post = await this.service.rejectPost(adminId, req.params.postId, body, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(200).json({
        success: true,
        data: post,
        message: 'Post rejected',
        timestamp: new Date(),
      });
    } catch (err) {
      next(err);
    }
  };

  public removePost = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const adminId = req.user!.id;
      const body = req.body as ModeratePostActionDTO;
      const post = await this.service.removePost(adminId, req.params.postId, body, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(200).json({
        success: true,
        data: post,
        message: 'Post removed successfully',
        timestamp: new Date(),
      });
    } catch (err) {
      next(err);
    }
  };

  // --- Comments ---

  public getModerationComments = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const query = req.query as unknown as { postId?: string; page?: number; limit?: number };
      const result = await this.service.getModerationComments(query);
      res.status(200).json({
        success: true,
        data: result.comments,
        pagination: result.pagination,
        timestamp: new Date(),
      });
    } catch (err) {
      next(err);
    }
  };

  public removeComment = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const adminId = req.user!.id;
      const body = req.body as ModerateCommentActionDTO;
      const comment = await this.service.removeComment(
        adminId,
        req.params.commentId,
        body,
        { ipAddress: req.ip, userAgent: req.get('user-agent') }
      );
      res.status(200).json({
        success: true,
        data: comment,
        message: 'Comment removed successfully',
        timestamp: new Date(),
      });
    } catch (err) {
      next(err);
    }
  };

  public restoreComment = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const adminId = req.user!.id;
      const comment = await this.service.restoreComment(adminId, req.params.commentId, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.status(200).json({
        success: true,
        data: comment,
        message: 'Comment restored successfully',
        timestamp: new Date(),
      });
    } catch (err) {
      next(err);
    }
  };

  // --- Reports ---

  public createReport = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const reporterId = req.user!.id;
      const body = req.body as CreateReportDTO;
      const report = await this.service.submitReport(reporterId, body);
      res.status(201).json({
        success: true,
        data: report,
        message: 'Report submitted successfully',
        timestamp: new Date(),
      });
    } catch (err) {
      next(err);
    }
  };

  public listTouristReports = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const reporterId = req.user!.id;
      const page = req.query.page ? Number(req.query.page) : 1;
      const limit = req.query.limit ? Number(req.query.limit) : 10;
      const result = await this.service.listTouristReports(reporterId, page, limit);
      res.status(200).json({
        success: true,
        data: result.reports,
        pagination: result.pagination,
        timestamp: new Date(),
      });
    } catch (err) {
      next(err);
    }
  };

  public listAdminReports = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const query = req.query as unknown as { page?: number; limit?: number };
      const result = await this.service.listAdminReports(query);
      res.status(200).json({
        success: true,
        data: result.reports,
        pagination: result.pagination,
        timestamp: new Date(),
      });
    } catch (err) {
      next(err);
    }
  };

  public reviewReport = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const adminId = req.user!.id;
      const body = req.body as ReviewReportDTO;
      const report = await this.service.reviewReport(
        adminId,
        req.params.reportId,
        body,
        { ipAddress: req.ip, userAgent: req.get('user-agent') }
      );
      res.status(200).json({
        success: true,
        data: report,
        message: 'Report reviewed successfully',
        timestamp: new Date(),
      });
    } catch (err) {
      next(err);
    }
  };
}

export const moderationController = new ModerationController();
