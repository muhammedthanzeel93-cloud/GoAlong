import { z } from 'zod';
import { VERIFICATION_STATUSES } from '@keram/constants';

export const UsersQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().default(20),
});

const E164PhoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[1-9]\d{1,14}$/, {
    message: 'Phone number must be a valid E.164 international format',
  });

/**
 * Strict schema for tourist profile updates
 * Prevents accountId, accountType, or privilege injection
 */
export const UpdateTouristProfileSchema = z
  .object({
    firstName: z.string().trim().min(1).max(50).optional(),
    lastName: z.string().trim().min(1).max(50).optional(),
    bio: z.string().trim().max(500).optional(),
    profileImage: z.string().trim().optional(),
    preferredLanguage: z.string().trim().min(2).max(10).optional(),
  })
  .strict({ message: 'Unrecognized or unauthorized fields in request body' });

export type UpdateTouristProfileInput = z.infer<typeof UpdateTouristProfileSchema>;

/**
 * Strict schema for business profile updates
 * Prevents verificationStatus, accountId, or accountType tampering
 */
export const UpdateBusinessProfileSchema = z
  .object({
    businessName: z.string().trim().min(2).max(100).optional(),
    contactNumber: E164PhoneSchema.optional(),
  })
  .strict({ message: 'Unrecognized or unauthorized fields in request body' });

export type UpdateBusinessProfileInput = z.infer<typeof UpdateBusinessProfileSchema>;

/**
 * Admin business verification schema
 */
export const VerifyBusinessSchema = z
  .object({
    status: z.enum([
      VERIFICATION_STATUSES.VERIFIED,
      VERIFICATION_STATUSES.REJECTED,
      VERIFICATION_STATUSES.UNDER_REVIEW,
    ]),
    reason: z.string().trim().max(500).optional(),
  })
  .strict({ message: 'Unrecognized or unauthorized fields in request body' });

export type VerifyBusinessInput = z.infer<typeof VerifyBusinessSchema>;

