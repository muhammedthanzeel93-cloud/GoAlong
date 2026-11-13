import type { Request, Response, NextFunction } from 'express';
import { usersService, UsersService } from './users.service.js';
import { HTTP_STATUS } from '@keram/constants';

export class UsersController {
  constructor(private readonly service: UsersService = usersService) {}

  public getStatus = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const data = this.service.getStatus();
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Users module operational',
        data,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const usersController = new UsersController();
