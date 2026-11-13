import type { Request, Response, NextFunction } from 'express';
import { authService, AuthService } from './auth.service.js';
import { HTTP_STATUS } from '@keram/constants';

export class AuthController {
  constructor(private readonly service: AuthService = authService) {}

  public getStatus = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const status = this.service.getStatus();
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Auth module operational',
        data: status,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const authController = new AuthController();
