import type { Types } from 'mongoose';
import { NotFoundError, ForbiddenError } from '../errors/index.js';

export class OwnershipService {
  /**
   * Asserts that the authenticated account owns the target resource.
   * If not, throws 404 Not Found (default, concealing existence to mitigate BOLA/IDOR)
   * or 403 Forbidden.
   */
  public static assertOwnership(
    authenticatedAccountId: string,
    resourceOwnerAccountId: string | Types.ObjectId,
    concealExistence = true
  ): void {
    if (authenticatedAccountId.toString() !== resourceOwnerAccountId.toString()) {
      if (concealExistence) {
        throw new NotFoundError('Resource not found');
      }
      throw new ForbiddenError('You do not have permission to access or modify this resource');
    }
  }

  /**
   * Strips client-supplied identity, role, or ownership fields to prevent parameter tampering.
   */
  public static sanitizeOwnershipFields<T extends Record<string, unknown>>(
    payload: T,
    protectedKeys: string[] = [
      'accountId',
      'ownerId',
      'accountType',
      'role',
      'permissions',
      'verificationStatus',
      'adminLevel',
    ]
  ): Partial<T> {
    const sanitized = { ...payload };
    for (const key of protectedKeys) {
      if (key in sanitized) {
        delete sanitized[key];
      }
    }
    return sanitized;
  }
}
