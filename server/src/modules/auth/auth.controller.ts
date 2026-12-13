import type { Request, Response, NextFunction } from 'express';
import { authService, AuthService } from './auth.service.js';
import { HTTP_STATUS } from '@keram/constants';
import { config } from '../../config/env.config.js';
import type { IDeviceInformation } from '@keram/shared-types';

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

  /**
   * POST /api/v1/auth/register/tourist
   */
  public registerTourist = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const result = await this.service.registerTourist(req.body);
      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Tourist registration successful',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/v1/auth/register/business
   */
  public registerBusiness = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const result = await this.service.registerBusiness(req.body);
      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Business registration successful',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/v1/auth/login
   */
  public login = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const deviceInfo = this.extractDeviceInfo(req);
      const result = await this.service.login(req.body, deviceInfo);

      // Set HttpOnly, Secure, SameSite=Strict cookie for web clients
      res.cookie('refreshToken', result.tokens.refreshToken, {
        httpOnly: true,
        secure: config.isProduction,
        sameSite: 'strict',
        path: '/api/v1/auth',
        maxAge: config.jwt.refreshExpiresInDays * 24 * 60 * 60 * 1000,
      });

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Login successful',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/v1/auth/refresh
   */
  public refresh = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const rawToken =
        req.cookies?.refreshToken || req.body?.refreshToken;
      const deviceInfo = this.extractDeviceInfo(req);
      const result = await this.service.refreshSession(rawToken, deviceInfo);

      // Update HttpOnly cookie with rotated refresh token
      res.cookie('refreshToken', result.tokens.refreshToken, {
        httpOnly: true,
        secure: config.isProduction,
        sameSite: 'strict',
        path: '/api/v1/auth',
        maxAge: config.jwt.refreshExpiresInDays * 24 * 60 * 60 * 1000,
      });

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Session refreshed successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/v1/auth/logout
   */
  public logout = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const rawToken =
        req.cookies?.refreshToken || req.body?.refreshToken;
      await this.service.logout(rawToken);

      res.clearCookie('refreshToken', {
        httpOnly: true,
        secure: config.isProduction,
        sameSite: 'strict',
        path: '/api/v1/auth',
      });

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Logout successful',
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * POST /api/v1/auth/logout-all
   */
  public logoutAll = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      await this.service.logoutAll(req.user!.id);

      res.clearCookie('refreshToken', {
        httpOnly: true,
        secure: config.isProduction,
        sameSite: 'strict',
        path: '/api/v1/auth',
      });

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Logged out from all devices successfully',
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  /**
   * GET /api/v1/auth/me
   */
  public getCurrentAccount = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const result = await this.service.getCurrentAccount(req.user!.id);
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Current account profile retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  private extractDeviceInfo(req: Request): IDeviceInformation {
    const rawPlatform = req.headers['sec-ch-ua-platform'];
    return {
      userAgent: req.headers['user-agent'] || '',
      ipAddress: req.ip || req.socket.remoteAddress || '',
      platform: rawPlatform ? String(rawPlatform).replace(/"/g, '') : undefined,
    };
  }
}

export const authController = new AuthController();
