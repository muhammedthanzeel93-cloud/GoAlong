import { z } from 'zod';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

export const UserIdParamSchema = z
  .object({
    userId: z
      .string({ required_error: 'User ID is required' })
      .regex(OBJECT_ID_REGEX, { message: 'Invalid user ID format' }),
  })
  .strict();

export const FollowQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(50).default(10),
  })
  .strict();
