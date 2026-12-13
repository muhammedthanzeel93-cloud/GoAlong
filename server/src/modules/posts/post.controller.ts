import type { Request, Response, NextFunction } from 'express';
import { HTTP_STATUS } from '@keram/constants';
import { PostService, postService as defaultPostService } from './post.service.js';
import type { z } from 'zod';
import type {
  CreatePostSchema,
  UpdatePostSchema,
  PublicFeedQuerySchema,
  TouristPostsQuerySchema,
  FollowingFeedQuerySchema,
} from './post.validation.js';

export class PostController {
  constructor(private readonly service: PostService = defaultPostService) {}

  /**
   * POST /api/v1/tourist/posts - Create a post
   */
  public createPost = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const authorId = req.user!.id;
      const body = req.body as z.infer<typeof CreatePostSchema>;
      const post = await this.service.createPost(authorId, body);

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Post created successfully',
        data: post,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * GET /api/v1/posts - Public feed retrieval
   */
  public getPublicFeed = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const query = req.query as unknown as z.infer<typeof PublicFeedQuerySchema>;
      const result = await this.service.getPublicFeed(query);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Public feed retrieved successfully',
        data: result.posts,
        meta: result.pagination,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * GET /api/v1/posts/:postId - Public single post
   */
  public getPublicPostById = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { postId } = req.params;
      const post = await this.service.getPublicPostById(postId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Post retrieved successfully',
        data: post,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * GET /api/v1/tourist/posts - Authenticated tourist's own posts
   */
  public getTouristPosts = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const authorId = req.user!.id;
      const query = req.query as unknown as z.infer<typeof TouristPostsQuerySchema>;
      const result = await this.service.getTouristPosts(authorId, query);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Tourist posts retrieved successfully',
        data: result.posts,
        meta: result.pagination,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * GET /api/v1/tourist/posts/:postId - Authenticated tourist's own single post
   */
  public getTouristPostById = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const authorId = req.user!.id;
      const { postId } = req.params;
      const post = await this.service.getTouristPostById(authorId, postId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Post retrieved successfully',
        data: post,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * PATCH /api/v1/tourist/posts/:postId - Edit post
   */
  public updateTouristPost = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const authorId = req.user!.id;
      const { postId } = req.params;
      const body = req.body as z.infer<typeof UpdatePostSchema>;
      const updatedPost = await this.service.updateTouristPost(authorId, postId, body);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Post updated successfully',
        data: updatedPost,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * DELETE /api/v1/tourist/posts/:postId - Delete post
   */
  public deleteTouristPost = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const authorId = req.user!.id;
      const { postId } = req.params;
      await this.service.deleteTouristPost(authorId, postId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Post deleted successfully',
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * GET /api/v1/tourist/feed/following - Retrieve personalized following feed
   */
  public getFollowingFeed = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const viewerId = req.user!.id;
      const query = req.query as unknown as z.infer<typeof FollowingFeedQuerySchema>;
      const result = await this.service.getFollowingFeed(viewerId, query);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Following feed retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };
}

export const postController = new PostController();
