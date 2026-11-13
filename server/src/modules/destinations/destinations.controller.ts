import type { Request, Response, NextFunction } from 'express';
import { destinationsService, DestinationsService } from './destinations.service.js';
import { HTTP_STATUS } from '@keram/constants';

export class DestinationsController {
  constructor(private readonly service: DestinationsService = destinationsService) {}

  public getStatus = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const data = this.service.getStatus();
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Destinations module operational',
        data,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const destinationsController = new DestinationsController();
