import { z } from 'zod';
import { BOOKING_STATUSES, MAX_BOOKING_ROOMS_PER_HOLD } from '@keram/constants';
import { isValidIsoDate } from '../rooms/room-date.util.js';

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;
const E164_PHONE_REGEX = /^\+?[1-9]\d{1,14}$/;
const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_.:-]{8,128}$/;

const BookingStatusTuple = Object.values(BOOKING_STATUSES) as [string, ...string[]];

const ObjectIdSchema = z
  .string()
  .trim()
  .regex(OBJECT_ID_REGEX, { message: 'Must be a valid 24-character ObjectId' });

const IsoDateSchema = z
  .string()
  .trim()
  .refine(isValidIsoDate, { message: 'Date must be a valid YYYY-MM-DD calendar date' });

const GuestDetailsInputSchema = z
  .object({
    primaryGuestName: z
      .string()
      .trim()
      .min(2, 'Primary guest name must be at least 2 characters')
      .max(120, 'Primary guest name cannot exceed 120 characters'),
    contactEmail: z
      .string()
      .trim()
      .toLowerCase()
      .email('Guest contact email must be a valid email address')
      .max(254),
    contactPhone: z
      .string()
      .trim()
      .regex(E164_PHONE_REGEX, { message: 'Guest contact phone must be valid E.164 format' }),
    specialRequests: z
      .string()
      .trim()
      .max(500, 'Special requests cannot exceed 500 characters')
      .nullable()
      .optional(),
  })
  .strict({ message: 'Unrecognized fields in guestDetails' });

export const CreateBookingHoldSchema = z
  .object({
    propertyId: ObjectIdSchema,
    roomTypeId: ObjectIdSchema,
    checkInDate: IsoDateSchema,
    checkOutDate: IsoDateSchema,
    numberOfRooms: z
      .number()
      .int('numberOfRooms must be an integer')
      .min(1, 'At least 1 room must be requested')
      .max(
        MAX_BOOKING_ROOMS_PER_HOLD,
        `Cannot hold more than ${MAX_BOOKING_ROOMS_PER_HOLD} rooms per booking`
      ),
    adults: z.number().int('adults must be an integer').min(1, 'At least 1 adult is required').max(100),
    children: z.number().int('children must be an integer').min(0).max(100).default(0),
    guestDetails: GuestDetailsInputSchema,
  })
  .strict({ message: 'Unrecognized or unauthorized fields in request body' });

export const HoldIdParamSchema = z
  .object({
    holdId: ObjectIdSchema,
  })
  .strict();

export const TouristBookingIdParamSchema = z
  .object({
    bookingId: ObjectIdSchema,
  })
  .strict();

export const ListTouristBookingsQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(50).default(20),
    scope: z.enum(['upcoming', 'past', 'all']).default('all'),
    status: z.enum(BookingStatusTuple).optional(),
  })
  .strict();

export const IdempotencyKeyHeaderSchema = z
  .string()
  .trim()
  .regex(IDEMPOTENCY_KEY_REGEX, {
    message:
      'Idempotency-Key header is required and must be 8–128 characters using letters, digits, or _ . : -',
  });
