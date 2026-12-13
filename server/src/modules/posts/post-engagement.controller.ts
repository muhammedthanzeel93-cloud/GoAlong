import type { Request, Response, NextFunction } from 'express';
import { HTTP_STATUS } from '@keram/constants';
import {
  PostEngagementService,
  postEngagementService as defaultEngagementService,
} from './post-engagement.service.js';
import type { z } from 'zod';
import type {
  CreateCommentSchema,
  UpdateCommentSchema,
  CommentsQuerySchema,
} from './post-engagement.validation.js';

export class PostEngagementController {
  constructor(private readonly service: PostEngagementService = defaultEngagementService) {}

  /**
   * POST /api/v1/tourist/posts/:postId/likes - Like a post
   */
  public likePost = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const { postId } = req.params;
      const result = await this.service.likePost(accountId, postId);

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Post liked successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * DELETE /api/v1/tourist/posts/:postId/likes - Unlike a post
   */
  public unlikePost = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const { postId } = req.params;
      const result = await this.service.unlikePost(accountId, postId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Post unliked successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * POST /api/v1/tourist/posts/:postId/comments - Add a comment
   */
  public createComment = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const authorId = req.user!.id;
      const { postId } = req.params;
      const { content } = req.body as z.infer<typeof CreateCommentSchema>;
      const comment = await this.service.createComment(authorId, postId, content);

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Comment added successfully',
        data: comment,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * GET /api/v1/posts/:postId/comments - Retrieve public active comments
   */
  public getPostComments = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { postId } = req.params;
      const query = req.query as unknown as z.infer<typeof CommentsQuerySchema>;
      const result = await this.service.getPostComments(postId, query.page, query.limit);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Comments retrieved successfully',
        data: result.comments,
        meta: result.pagination,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * PATCH /api/v1/tourist/comments/:commentId - Edit comment
   */
  public updateComment = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const authorId = req.user!.id;
      const { commentId } = req.params;
      const { content } = req.body as z.infer<typeof UpdateCommentSchema>;
      const updated = await this.service.updateComment(authorId, commentId, content);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Comment updated successfully',
        data: updated,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * DELETE /api/v1/tourist/comments/:commentId - Delete comment
   */
  public deleteComment = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const authorId = req.user!.id;
      const { commentId } = req.params;
      await this.service.deleteComment(authorId, commentId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Comment deleted successfully',
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * POST /api/v1/tourist/posts/:postId/reposts - Repost a post
   */
  public repostPost = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const { postId } = req.params;
      const result = await this.service.repostPost(accountId, postId);

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Post reposted successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * DELETE /api/v1/tourist/posts/:postId/reposts - Remove a repost
   */
  public unrepostPost = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const { postId } = req.params;
      const result = await this.service.unrepostPost(accountId, postId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Repost removed successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };
}

export const postEngagementController = new PostEngagementController();
