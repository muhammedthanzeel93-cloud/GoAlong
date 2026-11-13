import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../shared/errors/app.error.js';
import { HTTP_STATUS } from '@keram/constants';
import { config } from '../config/env.config.js';

export const errorHandler = (
  err: Error | AppError,
  _req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction
): void => {
  const isAppError = err instanceof AppError;
  const statusCode = isAppError ? err.statusCode : HTTP_STATUS.INTERNAL_SERVER_ERROR;
  const code = isAppError ? err.code : 'INTERNAL_SERVER_ERROR';
  const message = err.message || 'An unexpected internal server error occurred';
  const details = isAppError ? err.details : undefined;

  // Log non-operational or server errors
  if (statusCode >= 500) {
    console.error('❌ [Server Error]:', err);
  }

  const responseBody: Record<string, unknown> = {
    success: false,
    message,
    code,
    timestamp: new Date().toISOString(),
  };

  if (details && details.length > 0) {
    responseBody.errors = details;
  }

  // Never expose internal stack traces in production
  if (!config.isProduction && err.stack) {
    responseBody.stack = err.stack;
  }

  res.status(statusCode).json(responseBody);
};
