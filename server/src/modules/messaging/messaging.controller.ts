import type { Request, Response, NextFunction } from 'express';
import { messagingService, MessagingService } from './messaging.service.js';
import { HTTP_STATUS } from '@keram/constants';

export class MessagingController {
  constructor(private readonly service: MessagingService = messagingService) {}

  public getStatus = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const data = this.service.getStatus();
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Messaging module operational',
        data,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const messagingController = new MessagingController();
