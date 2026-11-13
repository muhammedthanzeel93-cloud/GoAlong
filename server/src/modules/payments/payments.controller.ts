import type { Request, Response, NextFunction } from 'express';
import { paymentsService, PaymentsService } from './payments.service.js';
import { HTTP_STATUS } from '@keram/constants';

export class PaymentsController {
  constructor(private readonly service: PaymentsService = paymentsService) {}

  public getStatus = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const data = this.service.getStatus();
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Payments module operational',
        data,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const paymentsController = new PaymentsController();
