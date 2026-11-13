import type { Request, Response, NextFunction } from 'express';
import { healthService, HealthService } from '../services/health.service.js';
import { HTTP_STATUS } from '@keram/constants';
import type { ApiResponse, HealthResponseData } from '@keram/shared-types';

export class HealthController {
  constructor(private readonly service: HealthService = healthService) {}

  public getHealth = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const data = this.service.getHealthData();
      const response: ApiResponse<HealthResponseData> = {
        success: true,
        data,
        timestamp: new Date().toISOString(),
      };

      res.status(HTTP_STATUS.OK).json(response);
    } catch (error) {
      next(error);
    }
  };
}

export const healthController = new HealthController();
