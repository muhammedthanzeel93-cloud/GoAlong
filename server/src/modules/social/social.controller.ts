import type { Request, Response, NextFunction } from 'express';
import { socialService, SocialService } from './social.service.js';
import { HTTP_STATUS } from '@keram/constants';

export class SocialController {
  constructor(private readonly service: SocialService = socialService) {}

  public getStatus = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const data = this.service.getStatus();
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Social module operational',
        data,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const socialController = new SocialController();
