import type { Request, Response, NextFunction } from 'express';
import { HTTP_STATUS } from '@keram/constants';
import {
  notificationService,
  NotificationService,
} from './notification.service.js';
import type {
  ListNotificationsQueryInput,
  RegisterDeviceInput,
  UpdateNotificationPreferencesInput,
} from './notification.validation.js';
import type { NotificationRequestMeta } from './notification.types.js';

function extractMeta(req: Request): NotificationRequestMeta {
  return {
    ipAddress: req.ip,
    userAgent: req.get('user-agent') || undefined,
  };
}

export class NotificationController {
  constructor(
    private readonly service: NotificationService = notificationService
  ) {}

  // --- Devices ---

  public registerDevice = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const body = req.body as RegisterDeviceInput;
      const device = await this.service.registerDevice(
        accountId,
        {
          deviceToken: body.deviceToken,
          platform: body.platform as 'ANDROID' | 'IOS',
          deviceId: body.deviceId,
        },
        extractMeta(req)
      );

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Device registered for push notifications successfully',
        data: { device },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public listDevices = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const items = await this.service.listRegisteredDevices(req.user!.id);
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Registered devices retrieved successfully',
        data: { items },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public unregisterDevice = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const result = await this.service.unregisterDevice(
        req.user!.id,
        req.params.deviceId,
        extractMeta(req)
      );
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Device unregistered successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  // --- Notifications ---

  public listNotifications = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const query = req.query as unknown as ListNotificationsQueryInput;
      const result = await this.service.listNotifications(req.user!.id, query);
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Notifications retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getUnreadCount = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const result = await this.service.getUnreadCount(req.user!.id);
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Unread notification count retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public markAsRead = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const notification = await this.service.markAsRead(
        req.user!.id,
        req.params.notificationId
      );
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Notification marked as read',
        data: { notification },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public markAllAsRead = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const result = await this.service.markAllAsRead(req.user!.id);
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'All unread notifications marked as read',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public deleteNotification = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const result = await this.service.deleteNotification(
        req.user!.id,
        req.params.notificationId
      );
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Notification deleted successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  // --- Preferences ---

  public getPreferences = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const preferences = await this.service.getPreferences(req.user!.id);
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Notification preferences retrieved successfully',
        data: { preferences },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public updatePreferences = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const body = req.body as UpdateNotificationPreferencesInput;
      const preferences = await this.service.updatePreferences(
        req.user!.id,
        body,
        extractMeta(req)
      );
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Notification preferences updated successfully',
        data: { preferences },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const notificationController = new NotificationController();
