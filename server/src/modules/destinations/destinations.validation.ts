import { z } from 'zod';
import {
  KERALA_DISTRICTS,
  type KeralaDistrict,
  DESTINATION_VERIFICATION_STATUSES,
  DESTINATION_PUBLICATION_STATUSES,
} from '@keram/constants';

const keralaDistrictsTuple = KERALA_DISTRICTS as unknown as [KeralaDistrict, ...KeralaDistrict[]];


export const CoordinatesSchema = z.tuple([
  z.number().min(-180, 'Longitude must be between -180 and 180').max(180, 'Longitude must be between -180 and 180'),
  z.number().min(-90, 'Latitude must be between -90 and 90').max(90, 'Latitude must be between -90 and 90'),
]);

export const ObjectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ObjectId format');

export const DestinationIdParamSchema = z
  .object({
    id: ObjectIdSchema,
  })
  .strict();

export const DestinationImageInputSchema = z.object({
  url: z.string().url('Image must be a valid URL'),
  caption: z.string().trim().max(200, 'Caption cannot exceed 200 characters').optional(),
  isCover: z.boolean().optional().default(false),
});

export const EntryFeeInputSchema = z.object({
  amount: z.number().min(0, 'Amount cannot be negative').default(0),
  currency: z.string().trim().default('INR'),
  isFree: z.boolean().default(true),
});

/**
 * Public Query Schemas
 */
export const DestinationsQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
    district: z.enum(keralaDistrictsTuple).optional(),
    categoryId: ObjectIdSchema.optional(),
    search: z.string().trim().max(100).optional(),
    sortBy: z.enum(['name', 'createdAt', 'publishedAt']).default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

export const SearchDestinationsQuerySchema = z
  .object({
    q: z.string().trim().min(2, 'Search query must be at least 2 characters').max(100),
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
    district: z.enum(keralaDistrictsTuple).optional(),
    categoryId: ObjectIdSchema.optional(),
  })
  .strict();

export const NearbyDestinationsQuerySchema = z
  .object({
    latitude: z.coerce
      .number()
      .min(-90, 'Latitude must be between -90 and 90')
      .max(90, 'Latitude must be between -90 and 90'),
    longitude: z.coerce
      .number()
      .min(-180, 'Longitude must be between -180 and 180')
      .max(180, 'Longitude must be between -180 and 180'),
    radiusKm: z.coerce
      .number()
      .positive('Radius must be greater than 0')
      .max(100, 'Search radius cannot exceed 100 km')
      .default(25),
    categoryId: ObjectIdSchema.optional(),
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
  })
  .strict();


/**
 * Tourist Submission Schema
 */
export const CreateDestinationSubmissionSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, 'Name must be at least 3 characters')
      .max(200, 'Name cannot exceed 200 characters'),
    description: z
      .string()
      .trim()
      .min(10, 'Description must be at least 10 characters')
      .max(5000, 'Description cannot exceed 5000 characters'),
    categoryIds: z.array(ObjectIdSchema).optional().default([]),
    coordinates: CoordinatesSchema,
    address: z
      .string()
      .trim()
      .min(5, 'Address must be at least 5 characters')
      .max(500, 'Address cannot exceed 500 characters'),
    district: z.enum(keralaDistrictsTuple),
    imageMediaIds: z.array(z.string().trim()).optional().default([]),
  })
  .strict();

/**
 * Admin Destination Management Schemas
 */
export const AdminCreateDestinationSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(3, 'Name must be at least 3 characters')
      .max(200, 'Name cannot exceed 200 characters'),
    description: z
      .string()
      .trim()
      .min(10, 'Description must be at least 10 characters')
      .max(5000, 'Description cannot exceed 5000 characters'),
    shortDescription: z
      .string()
      .trim()
      .min(5, 'Short description must be at least 5 characters')
      .max(300, 'Short description cannot exceed 300 characters'),
    categoryIds: z.array(ObjectIdSchema).optional().default([]),
    coordinates: CoordinatesSchema,
    address: z
      .string()
      .trim()
      .min(5, 'Address must be at least 5 characters')
      .max(500, 'Address cannot exceed 500 characters'),
    district: z.enum(keralaDistrictsTuple),
    locality: z.string().trim().max(100).optional(),
    images: z.array(DestinationImageInputSchema).optional().default([]),
    facilities: z.array(z.string().trim()).optional().default([]),
    bestTimeToVisit: z.string().trim().max(200).optional(),
    entryFee: EntryFeeInputSchema.optional().default({ amount: 0, currency: 'INR', isFree: true }),
    publicationStatus: z
      .enum([
        DESTINATION_PUBLICATION_STATUSES.DRAFT,
        DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
        DESTINATION_PUBLICATION_STATUSES.ARCHIVED,
      ])
      .optional()
      .default(DESTINATION_PUBLICATION_STATUSES.DRAFT),
    verificationStatus: z
      .enum([
        DESTINATION_VERIFICATION_STATUSES.PENDING,
        DESTINATION_VERIFICATION_STATUSES.VERIFIED,
        DESTINATION_VERIFICATION_STATUSES.REJECTED,
      ])
      .optional()
      .default(DESTINATION_VERIFICATION_STATUSES.VERIFIED),
  })
  .strict();

export const AdminUpdateDestinationSchema = z
  .object({
    name: z.string().trim().min(3).max(200).optional(),
    description: z.string().trim().min(10).max(5000).optional(),
    shortDescription: z.string().trim().min(5).max(300).optional(),
    categoryIds: z.array(ObjectIdSchema).optional(),
    coordinates: CoordinatesSchema.optional(),
    address: z.string().trim().min(5).max(500).optional(),
    district: z.enum(keralaDistrictsTuple).optional(),
    locality: z.string().trim().max(100).optional(),
    images: z.array(DestinationImageInputSchema).optional(),
    facilities: z.array(z.string().trim()).optional(),
    bestTimeToVisit: z.string().trim().max(200).optional(),
    entryFee: EntryFeeInputSchema.optional(),
    publicationStatus: z
      .enum([
        DESTINATION_PUBLICATION_STATUSES.DRAFT,
        DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
        DESTINATION_PUBLICATION_STATUSES.ARCHIVED,
      ])
      .optional(),
    verificationStatus: z
      .enum([
        DESTINATION_VERIFICATION_STATUSES.PENDING,
        DESTINATION_VERIFICATION_STATUSES.VERIFIED,
        DESTINATION_VERIFICATION_STATUSES.REJECTED,
      ])
      .optional(),
  })
  .strict();

export const AdminReviewSubmissionSchema = z
  .object({
    action: z.enum(['APPROVE', 'REJECT']),
    notes: z.string().trim().max(1000).optional(),
    shortDescription: z.string().trim().min(5).max(300).optional(),
    publicationStatus: z
      .enum([DESTINATION_PUBLICATION_STATUSES.DRAFT, DESTINATION_PUBLICATION_STATUSES.PUBLISHED])
      .optional()
      .default(DESTINATION_PUBLICATION_STATUSES.DRAFT),
  })
  .strict();
