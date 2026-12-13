import { z } from 'zod';
import { PhoneSchema, OtpSchema } from '@keram/validation';
import { BUSINESS_TYPES } from '@keram/constants';

export const RequestOtpSchema = z.object({
  phone: PhoneSchema,
});

export const VerifyOtpSchema = z.object({
  phone: PhoneSchema,
  otp: OtpSchema,
});

/**
 * Password complexity rule:
 * - 8 to 128 characters
 * - At least one uppercase letter
 * - At least one lowercase letter
 * - At least one numeric digit
 * - At least one special symbol
 */
export const PasswordSchema = z
  .string()
  .min(8, { message: 'Password must be at least 8 characters long' })
  .max(128, { message: 'Password cannot exceed 128 characters' })
  .regex(/[A-Z]/, { message: 'Password must contain at least one uppercase letter' })
  .regex(/[a-z]/, { message: 'Password must contain at least one lowercase letter' })
  .regex(/[0-9]/, { message: 'Password must contain at least one numeric digit' })
  .regex(/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/, {
    message: 'Password must contain at least one special character',
  });

export const E164PhoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[1-9]\d{1,14}$/, {
    message: 'Phone number must be a valid E.164 international format',
  });

/**
 * Tourist Registration Schema
 */
export const TouristRegistrationSchema = z
  .object({
    firstName: z
      .string()
      .trim()
      .min(1, { message: 'First name is required' })
      .max(50, { message: 'First name cannot exceed 50 characters' }),
    lastName: z
      .string()
      .trim()
      .min(1, { message: 'Last name is required' })
      .max(50, { message: 'Last name cannot exceed 50 characters' }),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email({ message: 'A valid email address is required' }),
    password: PasswordSchema,
    confirmPassword: z.string(),
  })
  .strict({ message: 'Unrecognized or unauthorized fields in request body' })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Password and password confirmation do not match',
    path: ['confirmPassword'],
  });

export type TouristRegistrationInput = z.infer<typeof TouristRegistrationSchema>;

/**
 * Business Registration Schema
 */
export const BusinessRegistrationSchema = z
  .object({
    businessName: z
      .string()
      .trim()
      .min(2, { message: 'Business name must be at least 2 characters long' })
      .max(100, { message: 'Business name cannot exceed 100 characters' }),
    businessType: z.enum(
      Object.values(BUSINESS_TYPES) as [string, ...string[]],
      {
        errorMap: () => ({
          message: `Business type must be one of: ${Object.values(BUSINESS_TYPES).join(', ')}`,
        }),
      }
    ),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email({ message: 'A valid email address is required' }),
    password: PasswordSchema,
    confirmPassword: z.string(),
    contactNumber: E164PhoneSchema,
  })
  .strict({ message: 'Unrecognized or unauthorized fields in request body' })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Password and password confirmation do not match',
    path: ['confirmPassword'],
  });

export type BusinessRegistrationInput = z.infer<typeof BusinessRegistrationSchema>;

/**
 * Login Schema
 */
export const LoginSchema = z
  .object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email({ message: 'A valid email address is required' }),
    password: z.string().min(1, { message: 'Password is required' }),
  })
  .strict({ message: 'Unrecognized or unauthorized fields in request body' });

export type LoginInput = z.infer<typeof LoginSchema>;

/**
 * Refresh Session Schema (optional in body when using HttpOnly cookie)
 */
export const RefreshSessionSchema = z
  .object({
    refreshToken: z.string().trim().min(1).optional(),
  })
  .strict({ message: 'Unrecognized or unauthorized fields in request body' });

export type RefreshSessionInput = z.infer<typeof RefreshSessionSchema>;

export const LogoutSchema = z
  .object({
    refreshToken: z.string().trim().min(1).max(512).optional(),
  })
  .strict({ message: 'Unrecognized or unauthorized fields in request body' });

export type LogoutInput = z.infer<typeof LogoutSchema>;
