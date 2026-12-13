import type { Request, Response, NextFunction } from 'express';
import { HTTP_STATUS } from '@keram/constants';
import { AppError } from '../shared/errors/app.error.js';
import { config } from '../config/env.config.js';
import { logger, sanitizeUrlPath } from '../shared/observability/logger.js';
import { getErrorTracker } from '../shared/observability/error-tracker.js';
import type { RequestTraceContext } from './logger.middleware.js';

export const errorHandler = (
  err: Error | AppError,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction
): void => {
  const isAppError = err instanceof AppError;
  const parserErr = err as { status?: number; type?: string };
  const isClientParserError =
    !isAppError &&
    typeof parserErr.status === 'number' &&
    parserErr.status >= 400 &&
    parserErr.status < 500;

  const statusCode = isAppError
    ? err.statusCode
    : isClientParserError
      ? parserErr.status!
      : HTTP_STATUS.INTERNAL_SERVER_ERROR;

  const code = isAppError
    ? err.code
    : parserErr.type === 'entity.too.large' || statusCode === 413
      ? 'PAYLOAD_TOO_LARGE'
      : parserErr.type === 'entity.parse.failed'
        ? 'INVALID_JSON_PAYLOAD'
        : isClientParserError
          ? 'BAD_REQUEST'
          : 'INTERNAL_SERVER_ERROR';
  const message = err.message || 'An unexpected internal server error occurred';
  const details = isAppError ? err.details : undefined;

  const traceReq = req as Request &
    Partial<RequestTraceContext> & { user?: { id?: string } };

  // Log redacted server errors and forward to configured error tracker
  if (statusCode >= 500) {
    logger.error('http_server_error', {
      requestId: traceReq.requestId,
      correlationId: traceReq.correlationId,
      method: req.method,
      path: sanitizeUrlPath(req.originalUrl || req.url || ''),
      statusCode,
      code,
      error: err,
    });

    getErrorTracker().captureException(err, {
      requestId: traceReq.requestId,
      correlationId: traceReq.correlationId,
      method: req.method,
      path: sanitizeUrlPath(req.originalUrl || req.url || ''),
      statusCode,
      code,
      accountId: traceReq.user?.id,
    });
  }

  const responseBody: Record<string, unknown> = {
    success: false,
    message,
    code,
    ...(traceReq.requestId ? { requestId: traceReq.requestId } : {}),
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
