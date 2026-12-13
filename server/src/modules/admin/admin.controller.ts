import type { Request, Response, NextFunction } from 'express';
import { HTTP_STATUS } from '@keram/constants';
import { AdminService, adminService as defaultAdminService } from './admin.service.js';
import type { z } from 'zod';
import type {
  AdminListUsersQuerySchema,
  SuspendUserSchema,
  ReactivateUserSchema,
} from './admin.validation.js';

export class AdminController {
  constructor(private readonly service: AdminService = defaultAdminService) {}

  /**
   * GET /api/v1/admin/dashboard/overview - Operational system statistics
   */
  public getDashboardOverview = async (
    _req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const data = await this.service.getDashboardOverview();

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Admin dashboard overview retrieved successfully',
        data,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * GET /api/v1/admin/users - List users directory
   */
  public listUsers = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const query = req.query as unknown as z.infer<typeof AdminListUsersQuerySchema>;
      const result = await this.service.listUsers(query);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Users retrieved successfully',
        data: result.users,
        meta: result.pagination,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * GET /api/v1/admin/users/:userId - Get user details
   */
  public getUserDetails = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { userId } = req.params;
      const data = await this.service.getUserDetails(userId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'User details retrieved successfully',
        data,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * PATCH /api/v1/admin/users/:userId/suspend - Suspend a user
   */
  public suspendUser = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const adminId = req.user!.id;
      const { userId } = req.params;
      const body = req.body as z.infer<typeof SuspendUserSchema>;

      const data = await this.service.suspendUser(adminId, userId, body.reason, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'User suspended successfully',
        data,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };

  /**
   * PATCH /api/v1/admin/users/:userId/reactivate - Reactivate a suspended user
   */
  public reactivateUser = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const adminId = req.user!.id;
      const { userId } = req.params;
      const body = req.body as z.infer<typeof ReactivateUserSchema>;

      const data = await this.service.reactivateUser(adminId, userId, body?.reason, {
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'User reactivated successfully',
        data,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  };
}

export const adminController = new AdminController();
