import type { Request, Response, NextFunction } from 'express';
import { config } from '../config/env.config.js';
import { ForbiddenError } from '../shared/errors/index.js';

/**
 * Defense-in-depth CSRF guard for cookie-authenticated auth lifecycle endpoints
 * (/api/v1/auth/refresh, /api/v1/auth/logout).
 *
 * - Native/mobile API clients sending `{ refreshToken }` in JSON without cookies bypass this check.
 * - Browser clients relying on the HttpOnly `refreshToken` cookie MUST present:
 *   1. An allowlisted `Origin` or `Referer` origin (when present), AND
 *   2. A non-empty `X-Requested-With` custom header (blocked on simple cross-site form POSTs).
 */
export const requireCookieCsrfProtection = (
  req: Request,
  _res: Response,
  next: NextFunction
): void => {
  const hasCookieToken =
    typeof req.cookies?.refreshToken === 'string' && req.cookies.refreshToken.length > 0;

  if (!hasCookieToken) {
    next();
    return;
  }

  const rawOrigin = req.get('origin') || req.get('referer');
  if (rawOrigin) {
    let parsedOrigin: string;
    try {
      parsedOrigin = new URL(rawOrigin).origin;
    } catch {
      next(new ForbiddenError('Invalid request origin for cookie session operation'));
      return;
    }

    const isAllowedOrigin =
      config.corsOrigins.includes(parsedOrigin) ||
      (config.isDevelopment && /^http:\/\/localhost:\d+$/.test(parsedOrigin));

    if (!isAllowedOrigin) {
      next(new ForbiddenError('Origin not permitted for cookie session operation'));
      return;
    }
  }

  const requestedWith = req.get('x-requested-with');
  if (!requestedWith || requestedWith.trim().length === 0) {
    next(
      new ForbiddenError(
        'X-Requested-With header is required for cookie-authenticated session mutations'
      )
    );
    return;
  }

  next();
};
