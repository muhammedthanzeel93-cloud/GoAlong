import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { logger, sanitizeUrlPath } from '../shared/observability/logger.js';

export interface RequestTraceContext {
  requestId: string;
  correlationId: string;
}

const TRACE_ID_SAFE_REGEX = /^[A-Za-z0-9._:-]{1,64}$/;

function resolveSafeTraceHeader(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  return TRACE_ID_SAFE_REGEX.test(trimmed) ? trimmed : fallback;
}

export const requestLogger = (req: Request, res: Response, next: NextFunction): void => {
  const startTime = Date.now();
  const generatedId = crypto.randomUUID();
  const requestId = resolveSafeTraceHeader(req.get('x-request-id'), generatedId);
  const correlationId = resolveSafeTraceHeader(req.get('x-correlation-id'), requestId);

  const traceReq = req as Request & Partial<RequestTraceContext>;
  traceReq.requestId = requestId;
  traceReq.correlationId = correlationId;

  res.setHeader('X-Request-Id', requestId);
  res.setHeader('X-Correlation-Id', correlationId);

  const { method, originalUrl } = req;

  res.on('finish', () => {
    const durationMs = Date.now() - startTime;
    const { statusCode } = res;
    const userId = (req as Request & { user?: { id?: string } }).user?.id;
    const level = statusCode >= 500 ? 'error' : statusCode >= 400 ? 'warn' : 'info';

    logger.log(level, 'http_request_completed', {
      requestId,
      correlationId,
      method,
      path: sanitizeUrlPath(originalUrl),
      statusCode,
      durationMs,
      ...(userId ? { accountId: userId } : {}),
    });
  });

  next();
};
