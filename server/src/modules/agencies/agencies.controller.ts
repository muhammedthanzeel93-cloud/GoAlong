import type { Request, Response, NextFunction } from 'express';
import { agenciesService, AgenciesService } from './agencies.service.js';
import { HTTP_STATUS } from '@keram/constants';

export class AgenciesController {
  constructor(private readonly service: AgenciesService = agenciesService) {}

  public getStatus = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const data = this.service.getStatus();
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Agencies module operational',
        data,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const agenciesController = new AgenciesController();
