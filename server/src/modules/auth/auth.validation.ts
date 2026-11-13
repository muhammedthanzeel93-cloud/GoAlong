import { z } from 'zod';
import { PhoneSchema, OtpSchema } from '@keram/validation';

export const RequestOtpSchema = z.object({
  phone: PhoneSchema,
});

export const VerifyOtpSchema = z.object({
  phone: PhoneSchema,
  otp: OtpSchema,
});
