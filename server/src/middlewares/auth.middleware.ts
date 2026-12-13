import type { Request, Response, NextFunction } from 'express';
import { UnauthorizedError, ForbiddenError } from '../shared/errors/index.js';
import { verifyAccessToken } from '../shared/utils/jwt.util.js';
import { authRepository, AuthRepository } from '../modules/auth/auth.repository.js';
import { ACCOUNT_STATUSES } from '@keram/constants';

export const createAuthMiddleware = (repo: AuthRepository = authRepository) => {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw new UnauthorizedError('Missing or malformed authorization header');
      }

      const token = authHeader.substring(7).trim();
      if (!token) {
        throw new UnauthorizedError('Access token is required');
      }

      let payload;
      try {
        payload = verifyAccessToken(token);
      } catch {
        throw new UnauthorizedError('Invalid or expired access token');
      }

      if (payload.type !== 'access') {
        throw new UnauthorizedError('Invalid token type');
      }

      const account = await repo.findAccountById(payload.sub);
      if (!account) {
        throw new UnauthorizedError('Account not found');
      }

      if (account.status !== ACCOUNT_STATUSES.ACTIVE) {
        throw new ForbiddenError(
          `Account is ${account.status.toLowerCase()}`
        );
      }

      req.user = {
        id: account._id.toString(),
        email: account.email,
        accountType: account.accountType,
        status: account.status,
      };

      next();
    } catch (err) {
      next(err);
    }
  };
};

export const authenticate = createAuthMiddleware();
