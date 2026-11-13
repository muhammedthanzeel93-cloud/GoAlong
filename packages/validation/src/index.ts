import { z } from 'zod';
import { KERALA_DISTRICTS } from '@keram/constants';

/**
 * Phone and Authentication Schemas
 */
export const PhoneSchema = z
  .string()
  .trim()
  .regex(/^[6-9]\d{9}$/, { message: 'Enter a valid 10-digit Indian mobile number' });

export const OtpSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, { message: 'Enter a valid 6-digit numeric OTP' });

export const UserRegistrationSchema = z.object({
  phone: PhoneSchema,
  fullName: z
    .string()
    .trim()
    .min(2, { message: 'Full name must be at least 2 characters' })
    .max(50, { message: 'Full name cannot exceed 50 characters' }),
  email: z.string().trim().email({ message: 'Enter a valid email address' }).optional(),
  rtPledgeSigned: z.literal(true, {
    errorMap: () => ({ message: 'You must agree to the Responsible Tourism Zero-Plastic Charter' }),
  }),
});

/**
 * Kerala District Schema
 */
export const KeralaDistrictSchema = z.enum(KERALA_DISTRICTS, {
  errorMap: () => ({ message: 'Please select a valid Kerala district' }),
});

/**
 * Pagination & Geo Query Schemas
 */
export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export const GeoNearbyQuerySchema = PaginationQuerySchema.extend({
  latitude: z.coerce.number().min(8.0).max(13.0, { message: 'Latitude must be within Kerala bounds' }),
  longitude: z.coerce.number().min(74.5).max(78.0, { message: 'Longitude must be within Kerala bounds' }),
  radiusKm: z.coerce.number().min(1).max(100).default(25),
});

/**
 * Room Booking Request Schemas
 */
export const BookingRequestSchema = z
  .object({
    propertyId: z.string().min(1, { message: 'Property ID is required' }),
    roomId: z.string().min(1, { message: 'Room ID is required' }),
    bookingType: z.enum(['DAILY', 'HOURLY']),
    checkInDate: z.string().datetime({ message: 'Valid ISO check-in date is required' }),
    checkOutDate: z.string().datetime().optional(),
    hourlySlotDuration: z.union([z.literal(3), z.literal(6), z.literal(12)]).optional(),
    guestCount: z.number().int().positive().max(10, { message: 'Guest count must be between 1 and 10' }),
  })
  .refine(
    (data) => {
      if (data.bookingType === 'DAILY') {
        return !!data.checkOutDate;
      }
      if (data.bookingType === 'HOURLY') {
        return !!data.hourlySlotDuration;
      }
      return false;
    },
    {
      message: 'Daily stays require checkOutDate; hourly day-use requires hourlySlotDuration',
      path: ['bookingType'],
    }
  );
