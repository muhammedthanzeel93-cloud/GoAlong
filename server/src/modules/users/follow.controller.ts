import type { Request, Response, NextFunction } from 'express';
import { HTTP_STATUS } from '@keram/constants';
import { FollowService, followService as defaultFollowService } from './follow.service.js';
import type { z } from 'zod';
import type { FollowQuerySchema } from './follow.validation.js';

export class FollowController {
  constructor(private readonly service: FollowService = defaultFollowService) {}

  /**
   * POST /api/v1/tourist/users/:userId/follow - Follow a tourist user
   */
  public followUser = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const followerId = req.user!.id;
      const { userId: targetUserId } = req.params;

      const result = await this.service.followUser(followerId, targetUserId);

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'User followed successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * DELETE /api/v1/tourist/users/:userId/follow - Unfollow a tourist user
   */
  public unfollowUser = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const followerId = req.user!.id;
      const { userId: targetUserId } = req.params;

      const result = await this.service.unfollowUser(followerId, targetUserId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'User unfollowed successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * GET /api/v1/users/:userId/followers - List followers of a user
   */
  public getFollowers = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { userId } = req.params;
      const query = req.query as unknown as z.infer<typeof FollowQuerySchema>;
      const page = query?.page ?? 1;
      const limit = query?.limit ?? 10;

      const result = await this.service.getFollowers(userId, page, limit);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Followers retrieved successfully',
        data: result.users,
        meta: result.pagination,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * GET /api/v1/users/:userId/following - List users followed by a user
   */
  public getFollowing = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { userId } = req.params;
      const query = req.query as unknown as z.infer<typeof FollowQuerySchema>;
      const page = query?.page ?? 1;
      const limit = query?.limit ?? 10;

      const result = await this.service.getFollowing(userId, page, limit);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Following accounts retrieved successfully',
        data: result.users,
        meta: result.pagination,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };
}

export const followController = new FollowController();
