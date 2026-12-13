import { z } from 'zod';
import {
  KERALA_DISTRICTS,
  PROPERTY_FACILITIES,
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
} from '@keram/constants';

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const E164_PHONE_REGEX = /^\+?[1-9]\d{1,14}$/;
const POSTAL_CODE_REGEX = /^[1-9][0-9]{5}$/;

const ObjectIdSchema = z
  .string()
  .trim()
  .regex(OBJECT_ID_REGEX, { message: 'Must be a valid 24-character ObjectId' });

const PropertyTypeTuple = Object.values(PROPERTY_TYPES) as [string, ...string[]];
const PropertyFacilityTuple = Object.values(PROPERTY_FACILITIES) as [string, ...string[]];
const PropertyStatusTuple = Object.values(PROPERTY_STATUSES) as [string, ...string[]];
const KeralaDistrictTuple = KERALA_DISTRICTS as unknown as [string, ...string[]];

export const PropertyLocationSchema = z
  .object({
    type: z.literal('Point', {
      errorMap: () => ({ message: "GeoJSON location type must be 'Point'" }),
    }),
    coordinates: z.tuple([
      z
        .number()
        .finite('Longitude must be a finite number')
        .min(-180, 'Longitude must be between -180 and 180')
        .max(180, 'Longitude must be between -180 and 180'),
      z
        .number()
        .finite('Latitude must be a finite number')
        .min(-90, 'Latitude must be between -90 and 90')
        .max(90, 'Latitude must be between -90 and 90'),
    ]),
  })
  .strict({ message: 'Unrecognized fields in GeoJSON location object' });

const BasePropertyBodySchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, 'Property name must be at least 3 characters')
    .max(140, 'Property name cannot exceed 140 characters'),
  propertyType: z.enum(PropertyTypeTuple, {
    errorMap: () => ({
      message: `Property type must be one of: ${PropertyTypeTuple.join(', ')}`,
    }),
  }),
  shortDescription: z
    .string()
    .trim()
    .min(15, 'Short description must be at least 15 characters')
    .max(300, 'Short description cannot exceed 300 characters'),
  description: z
    .string()
    .trim()
    .min(30, 'Description must be at least 30 characters')
    .max(5000, 'Description cannot exceed 5000 characters'),
  address: z
    .string()
    .trim()
    .min(5, 'Address must be at least 5 characters')
    .max(300, 'Address cannot exceed 300 characters'),
  district: z.enum(KeralaDistrictTuple, {
    errorMap: () => ({ message: 'District must be one of the 14 official Kerala districts' }),
  }),
  city: z
    .string()
    .trim()
    .min(2, 'City must be at least 2 characters')
    .max(100, 'City cannot exceed 100 characters'),
  state: z.string().trim().min(2).max(60).optional().default('Kerala'),
  postalCode: z
    .string()
    .trim()
    .regex(POSTAL_CODE_REGEX, { message: 'Postal code must be a valid 6-digit Indian PIN code' }),
  location: PropertyLocationSchema,
  contactPhone: z
    .string()
    .trim()
    .regex(E164_PHONE_REGEX, { message: 'Contact phone must be a valid E.164 phone number' }),
  contactEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email('Contact email must be a valid email address')
    .max(254),
  website: z
    .string()
    .trim()
    .max(300)
    .url('Website must be a valid URL starting with http:// or https://')
    .refine((val) => /^https?:\/\//i.test(val), {
      message: 'Website must use http:// or https:// protocol',
    })
    .nullable()
    .optional(),
  facilities: z
    .array(
      z.enum(PropertyFacilityTuple, {
        errorMap: () => ({
          message: `Facility must be one of: ${PropertyFacilityTuple.join(', ')}`,
        }),
      })
    )
    .max(18, 'Cannot specify more than 18 facilities')
    .refine((arr) => new Set(arr).size === arr.length, {
      message: 'facilities must not contain duplicate entries',
    })
    .optional()
    .default([]),
  coverMediaId: ObjectIdSchema,
  galleryMediaIds: z
    .array(ObjectIdSchema)
    .max(15, 'Gallery cannot exceed 15 media assets')
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'galleryMediaIds must not contain duplicates',
    })
    .optional()
    .default([]),
});

export const CreatePropertySchema = BasePropertyBodySchema.strict({
  message: 'Unrecognized or unauthorized fields in request body',
});

export const UpdatePropertySchema = BasePropertyBodySchema.partial()
  .strict({ message: 'Unrecognized or unauthorized fields in request body' })
  .superRefine((data, ctx) => {
    if (Object.keys(data).length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'At least one updatable field must be provided',
      });
    }
  });

export const PropertyIdParamSchema = z
  .object({
    propertyId: ObjectIdSchema,
  })
  .strict();

export const PropertySlugParamSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(3)
      .max(180)
      .regex(SLUG_REGEX, { message: 'Invalid property slug format' }),
  })
  .strict();

export const BusinessListPropertiesQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(50).default(20),
    status: z.enum(PropertyStatusTuple).optional(),
    propertyType: z.enum(PropertyTypeTuple).optional(),
    search: z.string().trim().max(100).optional(),
    sortBy: z.enum(['createdAt', 'updatedAt', 'name']).default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

const FacilitiesFilterSchema = z.preprocess(
  (val) => {
    if (val === undefined || val === null || val === '') return undefined;
    if (Array.isArray(val)) {
      return val.flatMap((v) => String(v).split(',').map((s) => s.trim())).filter(Boolean);
    }
    return String(val)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  },
  z
    .array(
      z.enum(PropertyFacilityTuple, {
        errorMap: () => ({
          message: `Facility filter must contain only supported values: ${PropertyFacilityTuple.join(', ')}`,
        }),
      })
    )
    .max(18)
    .optional()
);

export const PublicPropertiesQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(50).default(20),
    district: z.enum(KeralaDistrictTuple).optional(),
    propertyType: z.enum(PropertyTypeTuple).optional(),
    facilities: FacilitiesFilterSchema,
    search: z.string().trim().max(100).optional(),
    sortBy: z.enum(['newest', 'name_asc', 'name_desc']).default('newest'),
  })
  .strict();

export const NearbyPropertiesQuerySchema = z
  .object({
    latitude: z.coerce
      .number()
      .finite('Latitude must be a finite number')
      .min(-90, 'Latitude must be between -90 and 90')
      .max(90, 'Latitude must be between -90 and 90'),
    longitude: z.coerce
      .number()
      .finite('Longitude must be a finite number')
      .min(-180, 'Longitude must be between -180 and 180')
      .max(180, 'Longitude must be between -180 and 180'),
    radius: z.coerce
      .number()
      .finite('Radius must be a finite number')
      .min(0.5, 'Radius must be at least 0.5 km')
      .max(100, 'Search radius cannot exceed 100 km')
      .default(25),
    district: z.enum(KeralaDistrictTuple).optional(),
    propertyType: z.enum(PropertyTypeTuple).optional(),
    facilities: FacilitiesFilterSchema,
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(50).default(20),
  })
  .strict();

export const AdminListPropertiesQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
    status: z.enum(PropertyStatusTuple).optional(),
    businessProfileId: ObjectIdSchema.optional(),
    district: z.enum(KeralaDistrictTuple).optional(),
    propertyType: z.enum(PropertyTypeTuple).optional(),
    search: z.string().trim().max(100).optional(),
    sortBy: z.enum(['submittedAt', 'createdAt', 'updatedAt']).default('submittedAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

export const AdminReviewPropertySchema = z
  .object({
    action: z.enum(['APPROVE', 'REJECT']),
    reason: z
      .string()
      .trim()
      .min(5, 'Reason must be at least 5 characters')
      .max(1000, 'Reason cannot exceed 1000 characters')
      .optional(),
  })
  .strict({ message: 'Unrecognized or unauthorized fields in request body' })
  .superRefine((data, ctx) => {
    if (data.action === 'REJECT' && (!data.reason || data.reason.trim().length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'A meaningful reason (at least 5 characters) is required when rejecting a property',
      });
    }
    if (data.action === 'APPROVE' && data.reason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'reason cannot be provided when approving a property',
      });
    }
  });
