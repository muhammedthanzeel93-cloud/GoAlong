import type { Request, Response, NextFunction } from 'express';
import { healthService, HealthService } from './health.service.js';
import { HTTP_STATUS } from '@keram/constants';

export class HealthController {
  constructor(private readonly service: HealthService = healthService) {}

  public getHealth = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const data = this.service.getHealthStatus();
      res.status(HTTP_STATUS.OK).json({
        success: true,
        data,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getLive = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      res.status(HTTP_STATUS.OK).json({
        success: true,
        data: {
          status: 'ok',
          service: 'keram-backend-api',
          uptime: Math.floor(process.uptime()),
          timestamp: new Date().toISOString(),
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getReady = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const data = this.service.getHealthStatus();
      const statusCode =
        data.status === 'ok' ? HTTP_STATUS.OK : HTTP_STATUS.SERVICE_UNAVAILABLE;
      res.status(statusCode).json({
        success: data.status === 'ok',
        data,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const healthController = new HealthController();
