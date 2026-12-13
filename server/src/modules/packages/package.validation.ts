import { z } from 'zod';
import {
  KERALA_DISTRICTS,
  PACKAGE_CATEGORIES,
  PACKAGE_PRICING_UNITS,
  PACKAGE_STATUSES,
} from '@keram/constants';

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const ObjectIdSchema = z
  .string()
  .trim()
  .regex(OBJECT_ID_REGEX, { message: 'Must be a valid 24-character ObjectId' });

const PackageCategoryTuple = Object.values(PACKAGE_CATEGORIES) as [string, ...string[]];
const PricingUnitTuple = Object.values(PACKAGE_PRICING_UNITS) as [string, ...string[]];
const PackageStatusTuple = Object.values(PACKAGE_STATUSES) as [string, ...string[]];
const KeralaDistrictTuple = KERALA_DISTRICTS as unknown as [string, ...string[]];

const ItineraryDaySchema = z
  .object({
    dayNumber: z.number().int().min(1).max(30),
    title: z.string().trim().min(3).max(160),
    description: z.string().trim().min(10).max(2000),
    activities: z.array(z.string().trim().min(1).max(160)).max(15).default([]),
    destinationId: ObjectIdSchema.nullable().optional(),
    estimatedDuration: z.string().trim().min(1).max(60).optional(),
  })
  .strict({ message: 'Unrecognized fields in itinerary day' });

const GroupPricingSchema = z
  .object({
    minGroupSize: z.number().int().min(2).max(100),
    maxGroupSize: z.number().int().min(2).max(200).nullable().optional(),
    pricePerPerson: z.number().nonnegative().max(10000000),
  })
  .strict({ message: 'Unrecognized fields in groupPricing' })
  .refine(
    (g) =>
      g.maxGroupSize === undefined ||
      g.maxGroupSize === null ||
      g.maxGroupSize >= g.minGroupSize,
    {
      message: 'maxGroupSize must be greater than or equal to minGroupSize',
      path: ['maxGroupSize'],
    }
  );

const BasePackageBodySchema = z.object({
  title: z
    .string()
    .trim()
    .min(5, 'Title must be at least 5 characters')
    .max(140, 'Title cannot exceed 140 characters'),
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
  packageCategory: z.enum(PackageCategoryTuple, {
    errorMap: () => ({
      message: `Package category must be one of: ${PackageCategoryTuple.join(', ')}`,
    }),
  }),
  tags: z
    .array(z.string().trim().toLowerCase().min(1).max(40))
    .max(15)
    .optional()
    .default([]),
  destinationIds: z
    .array(ObjectIdSchema)
    .min(1, 'At least one destination is required')
    .max(15, 'Cannot reference more than 15 destinations')
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'destinationIds must not contain duplicates',
    }),
  startLocation: z.string().trim().min(2).max(120),
  endLocation: z.string().trim().min(2).max(120),
  itinerary: z
    .array(ItineraryDaySchema)
    .min(1, 'At least 1 itinerary day is required')
    .max(30, 'Itinerary cannot exceed 30 days'),
  durationDays: z.number().int().min(1).max(30),
  durationNights: z.number().int().min(0).max(30),
  inclusions: z
    .array(z.string().trim().min(1).max(200))
    .min(1, 'At least 1 inclusion is required')
    .max(30),
  exclusions: z.array(z.string().trim().min(1).max(200)).max(30).optional().default([]),
  importantInformation: z.string().trim().max(2000).nullable().optional(),
  cancellationPolicy: z.string().trim().min(10).max(2000),
  currency: z.literal('INR').optional().default('INR'),
  basePrice: z.number().nonnegative('Base price cannot be negative').max(10000000),
  childPrice: z
    .number()
    .nonnegative('Child price cannot be negative')
    .max(10000000)
    .nullable()
    .optional(),
  groupPricing: GroupPricingSchema.nullable().optional(),
  pricingUnit: z.enum(PricingUnitTuple).optional().default(PACKAGE_PRICING_UNITS.PER_PERSON),
  coverMediaId: ObjectIdSchema,
  galleryMediaIds: z
    .array(ObjectIdSchema)
    .max(12, 'Gallery cannot exceed 12 media assets')
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'galleryMediaIds must not contain duplicates',
    })
    .optional()
    .default([]),
});

function validateDurationAndItinerary(
  durationDays: number,
  durationNights: number,
  itinerary: Array<{ dayNumber: number }>,
  ctx: z.RefinementCtx
): void {
  if (durationNights > durationDays) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['durationNights'],
      message: 'durationNights cannot exceed durationDays',
    });
  }

  const dayNumbers = itinerary.map((d) => d.dayNumber);
  if (new Set(dayNumbers).size !== dayNumbers.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['itinerary'],
      message: 'Itinerary cannot contain duplicate dayNumber entries',
    });
    return;
  }

  if (itinerary.length > durationDays) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['itinerary'],
      message: 'Itinerary length cannot exceed durationDays',
    });
    return;
  }

  const sorted = [...dayNumbers].sort((a, b) => a - b);
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i] !== i + 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['itinerary'],
        message: 'Itinerary dayNumber values must start at 1 and be sequential without gaps',
      });
      break;
    }
  }
}

export const CreatePackageSchema = BasePackageBodySchema.strict({
  message: 'Unrecognized or unauthorized fields in request body',
}).superRefine((data, ctx) => {
  validateDurationAndItinerary(data.durationDays, data.durationNights, data.itinerary, ctx);
});

export const UpdatePackageSchema = BasePackageBodySchema.partial()
  .strict({ message: 'Unrecognized or unauthorized fields in request body' })
  .superRefine((data, ctx) => {
    if (Object.keys(data).length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'At least one updatable field must be provided',
      });
      return;
    }

    if (
      data.durationDays !== undefined &&
      data.durationNights !== undefined &&
      data.durationNights > data.durationDays
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['durationNights'],
        message: 'durationNights cannot exceed durationDays',
      });
    }

    if (data.durationDays !== undefined && data.itinerary !== undefined) {
      validateDurationAndItinerary(
        data.durationDays,
        data.durationNights ?? 0,
        data.itinerary,
        ctx
      );
    }
  });

export const PackageIdParamSchema = z
  .object({
    packageId: ObjectIdSchema,
  })
  .strict();

export const PackageSlugParamSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(3)
      .max(180)
      .regex(SLUG_REGEX, { message: 'Invalid package slug format' }),
  })
  .strict();

export const BusinessListPackagesQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(50).default(20),
    status: z.enum(PackageStatusTuple).optional(),
    packageCategory: z.enum(PackageCategoryTuple).optional(),
    search: z.string().trim().max(100).optional(),
    sortBy: z.enum(['createdAt', 'updatedAt', 'basePrice']).default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

const BasePublicPackagesQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(20),
  destinationId: ObjectIdSchema.optional(),
  district: z.enum(KeralaDistrictTuple).optional(),
  packageCategory: z.enum(PackageCategoryTuple).optional(),
  minDays: z.coerce.number().int().min(1).max(30).optional(),
  maxDays: z.coerce.number().int().min(1).max(30).optional(),
  minPrice: z.coerce.number().nonnegative().max(10000000).optional(),
  maxPrice: z.coerce.number().nonnegative().max(10000000).optional(),
  sortBy: z
    .enum(['newest', 'price_asc', 'price_desc', 'duration_asc', 'duration_desc'])
    .default('newest'),
});

function validateRangeFilters(
  data: {
    minDays?: number;
    maxDays?: number;
    minPrice?: number;
    maxPrice?: number;
  },
  ctx: z.RefinementCtx
): void {
  if (data.minDays !== undefined && data.maxDays !== undefined && data.minDays > data.maxDays) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['minDays'],
      message: 'minDays cannot exceed maxDays',
    });
  }
  if (data.minPrice !== undefined && data.maxPrice !== undefined && data.minPrice > data.maxPrice) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['minPrice'],
      message: 'minPrice cannot exceed maxPrice',
    });
  }
}

export const PublicPackagesQuerySchema = BasePublicPackagesQuerySchema.strict().superRefine(
  validateRangeFilters
);

export const PublicSearchPackagesQuerySchema = BasePublicPackagesQuerySchema.extend({
  q: z
    .string()
    .trim()
    .min(1, 'Search query must not be empty')
    .max(100, 'Search query cannot exceed 100 characters'),
})
  .strict()
  .superRefine(validateRangeFilters);

export const AdminListPackagesQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
    status: z.enum(PackageStatusTuple).optional(),
    agencyId: ObjectIdSchema.optional(),
    packageCategory: z.enum(PackageCategoryTuple).optional(),
    search: z.string().trim().max(100).optional(),
    sortBy: z.enum(['submittedAt', 'createdAt', 'updatedAt']).default('submittedAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

export const AdminReviewPackageSchema = z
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
        message: 'A meaningful reason (at least 5 characters) is required when rejecting a package',
      });
    }
    if (data.action === 'APPROVE' && data.reason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'reason cannot be provided when approving a package',
      });
    }
  });
