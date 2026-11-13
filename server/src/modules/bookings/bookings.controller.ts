import type { Request, Response, NextFunction } from 'express';
import { bookingsService, BookingsService } from './bookings.service.js';
import { HTTP_STATUS } from '@keram/constants';

export class BookingsController {
  constructor(private readonly service: BookingsService = bookingsService) {}

  public getStatus = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const data = this.service.getStatus();
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Bookings module operational',
        data,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const bookingsController = new BookingsController();
