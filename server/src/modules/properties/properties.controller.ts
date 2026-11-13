import type { Request, Response, NextFunction } from 'express';
import { propertiesService, PropertiesService } from './properties.service.js';
import { HTTP_STATUS } from '@keram/constants';

export class PropertiesController {
  constructor(private readonly service: PropertiesService = propertiesService) {}

  public getStatus = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const data = this.service.getStatus();
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Properties module operational',
        data,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const propertiesController = new PropertiesController();
