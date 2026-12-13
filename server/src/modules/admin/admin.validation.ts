import { z } from 'zod';
import { ACCOUNT_TYPES, ACCOUNT_STATUSES } from '@keram/constants';

export const AdminListUsersQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
    search: z.string().trim().max(100).optional(),
    accountType: z.nativeEnum(ACCOUNT_TYPES).optional(),
    status: z.nativeEnum(ACCOUNT_STATUSES).optional(),
    sortBy: z.enum(['createdAt', 'lastLoginAt', 'email']).default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

export const SuspendUserSchema = z
  .object({
    reason: z
      .string({ required_error: 'Suspension reason is required' })
      .trim()
      .min(3, { message: 'Reason must be at least 3 characters long' })
      .max(500, { message: 'Reason cannot exceed 500 characters' }),
  })
  .strict();

export const BusinessIdParamSchema = z
  .object({
    businessId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid business ObjectId format'),
  })
  .strict();

export const ReactivateUserSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(3, { message: 'Reason must be at least 3 characters long' })
      .max(500, { message: 'Reason cannot exceed 500 characters' })
      .optional(),
  })
  .strict();
