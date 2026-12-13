import { z } from 'zod';
import {
  ROOM_CATEGORIES,
  ROOM_FACILITIES,
  ROOM_PRICING_UNITS,
  ROOM_SIZE_UNITS,
  ROOM_TYPE_STATUSES,
} from '@keram/constants';
import { isValidIsoDate } from './room-date.util.js';

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;

const ObjectIdSchema = z
  .string()
  .trim()
  .regex(OBJECT_ID_REGEX, { message: 'Must be a valid 24-character ObjectId' });

const IsoDateSchema = z
  .string()
  .trim()
  .refine(isValidIsoDate, { message: 'Date must be a valid YYYY-MM-DD calendar date' });

const RoomCategoryTuple = Object.values(ROOM_CATEGORIES) as [string, ...string[]];
const RoomFacilityTuple = Object.values(ROOM_FACILITIES) as [string, ...string[]];
const RoomSizeUnitTuple = Object.values(ROOM_SIZE_UNITS) as [string, ...string[]];
const RoomPricingUnitTuple = Object.values(ROOM_PRICING_UNITS) as [string, ...string[]];
const RoomStatusTuple = Object.values(ROOM_TYPE_STATUSES) as [string, ...string[]];

const BaseRoomBodySchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, 'Room type name must be at least 3 characters')
    .max(120, 'Room type name cannot exceed 120 characters'),
  description: z
    .string()
    .trim()
    .min(20, 'Room description must be at least 20 characters')
    .max(4000, 'Room description cannot exceed 4000 characters'),
  roomCategory: z.enum(RoomCategoryTuple, {
    errorMap: () => ({
      message: `Room category must be one of: ${RoomCategoryTuple.join(', ')}`,
    }),
  }),
  maxAdults: z.number().int('maxAdults must be an integer').min(1).max(20),
  maxChildren: z.number().int('maxChildren must be an integer').min(0).max(20),
  maxOccupancy: z.number().int('maxOccupancy must be an integer').min(1).max(30),
  bedConfiguration: z.string().trim().min(2).max(120),
  bedCount: z.number().int('bedCount must be an integer').min(1).max(20),
  roomSize: z.number().finite().min(20, 'Room size must be at least 20').max(50000),
  roomSizeUnit: z.enum(RoomSizeUnitTuple).optional().default(ROOM_SIZE_UNITS.SQ_FT),
  facilities: z
    .array(
      z.enum(RoomFacilityTuple, {
        errorMap: () => ({
          message: `Facility must be one of: ${RoomFacilityTuple.join(', ')}`,
        }),
      })
    )
    .max(12, 'Cannot specify more than 12 facilities')
    .refine((arr) => new Set(arr).size === arr.length, {
      message: 'facilities must not contain duplicate entries',
    })
    .optional()
    .default([]),
  basePricePaise: z
    .number()
    .int('basePricePaise must be stored as an integer paise amount')
    .nonnegative('basePricePaise cannot be negative')
    .max(1000000000, 'basePricePaise exceeds maximum supported amount'),
  currency: z.literal('INR').optional().default('INR'),
  pricingUnit: z.enum(RoomPricingUnitTuple).optional().default(ROOM_PRICING_UNITS.PER_NIGHT),
  coverMediaId: ObjectIdSchema.nullable().optional(),
  galleryMediaIds: z
    .array(ObjectIdSchema)
    .max(15, 'Gallery cannot exceed 15 media assets')
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'galleryMediaIds must not contain duplicates',
    })
    .optional()
    .default([]),
  status: z.enum([ROOM_TYPE_STATUSES.ACTIVE, ROOM_TYPE_STATUSES.INACTIVE]).optional(),
});

export const CreateRoomTypeSchema = BaseRoomBodySchema.strict({
  message: 'Unrecognized or unauthorized fields in request body',
}).superRefine((data, ctx) => {
  if (data.maxOccupancy < data.maxAdults) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['maxOccupancy'],
      message: 'maxOccupancy cannot be less than maxAdults',
    });
  }
  if (data.maxOccupancy > data.maxAdults + data.maxChildren) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['maxOccupancy'],
      message: 'maxOccupancy cannot exceed maxAdults + maxChildren',
    });
  }
});

export const UpdateRoomTypeSchema = BaseRoomBodySchema.partial()
  .strict({ message: 'Unrecognized or unauthorized fields in request body' })
  .superRefine((data, ctx) => {
    if (Object.keys(data).length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'At least one updatable field must be provided',
      });
    }
    if (
      data.maxAdults !== undefined &&
      data.maxOccupancy !== undefined &&
      data.maxOccupancy < data.maxAdults
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxOccupancy'],
        message: 'maxOccupancy cannot be less than maxAdults',
      });
    }
    if (
      data.maxAdults !== undefined &&
      data.maxChildren !== undefined &&
      data.maxOccupancy !== undefined &&
      data.maxOccupancy > data.maxAdults + data.maxChildren
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxOccupancy'],
        message: 'maxOccupancy cannot exceed maxAdults + maxChildren',
      });
    }
  });

export const RoomPropertyIdParamSchema = z.object({ propertyId: ObjectIdSchema }).strict();
export const RoomTypeIdParamSchema = z.object({ roomTypeId: ObjectIdSchema }).strict();
export const InventoryIdParamSchema = z
  .object({
    roomTypeId: ObjectIdSchema,
    inventoryId: ObjectIdSchema,
  })
  .strict();

export const BusinessListRoomsQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(50).default(20),
    status: z.enum(RoomStatusTuple).optional(),
    roomCategory: z.enum(RoomCategoryTuple).optional(),
    sortBy: z.enum(['createdAt', 'updatedAt', 'basePricePaise', 'name']).default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

export const PublicListPropertyRoomsQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(50).default(20),
    roomCategory: z.enum(RoomCategoryTuple).optional(),
    minOccupancy: z.coerce.number().int().min(1).max(30).optional(),
    sortBy: z.enum(['price_asc', 'price_desc', 'occupancy_desc', 'newest']).default('price_asc'),
  })
  .strict();

export const GetBusinessInventoryQuerySchema = z
  .object({
    startDate: IsoDateSchema,
    endDate: IsoDateSchema,
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(90).default(31),
  })
  .strict();

export const BulkUpsertInventorySchema = z
  .object({
    startDate: IsoDateSchema,
    endDate: IsoDateSchema,
    totalUnits: z.number().int().min(1).max(500),
    blockedUnits: z.number().int().min(0).max(500).optional().default(0),
    maintenanceUnits: z.number().int().min(0).max(500).optional().default(0),
  })
  .strict({ message: 'Unrecognized or unauthorized fields in request body' })
  .superRefine((data, ctx) => {
    if (data.blockedUnits + data.maintenanceUnits > data.totalUnits) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['blockedUnits'],
        message: 'blockedUnits + maintenanceUnits cannot exceed totalUnits',
      });
    }
  });

export const PatchInventorySchema = z
  .object({
    totalUnits: z.number().int().min(1).max(500).optional(),
    availableUnits: z.number().int().min(0).max(500).optional(),
    blockedUnits: z.number().int().min(0).max(500).optional(),
    maintenanceUnits: z.number().int().min(0).max(500).optional(),
  })
  .strict({ message: 'Unrecognized or unauthorized fields in request body' })
  .superRefine((data, ctx) => {
    if (Object.keys(data).length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'At least one inventory quantity must be provided',
      });
    }
  });

export const BlockDatesSchema = z
  .object({
    startDate: IsoDateSchema,
    endDate: IsoDateSchema,
    units: z.number().int().min(1).max(500),
    blockType: z.enum(['MAINTENANCE', 'OWNER_BLOCK']).default('MAINTENANCE'),
    reason: z.string().trim().min(3, 'Reason must be at least 3 characters').max(500),
  })
  .strict({ message: 'Unrecognized or unauthorized fields in request body' });

export const UnblockDatesSchema = z
  .object({
    startDate: IsoDateSchema,
    endDate: IsoDateSchema,
    units: z.number().int().min(1).max(500),
    blockType: z.enum(['MAINTENANCE', 'OWNER_BLOCK']).default('MAINTENANCE'),
    reason: z.string().trim().max(500).optional(),
  })
  .strict({ message: 'Unrecognized or unauthorized fields in request body' });

export const PublicAvailabilityQuerySchema = z
  .object({
    startDate: IsoDateSchema,
    endDate: IsoDateSchema,
    roomTypeId: ObjectIdSchema.optional(),
    adults: z.coerce.number().int().min(1).max(20).optional(),
    children: z.coerce.number().int().min(0).max(20).optional(),
  })
  .strict();
