import mongoose, { Schema, type Model, type Types } from 'mongoose';
import {
  KERALA_DISTRICTS,
  PACKAGE_CATEGORIES,
  PACKAGE_PRICING_UNITS,
  PACKAGE_STATUSES,
} from '@keram/constants';
import type {
  ITravelPackageDocument,
  ITravelPackageGroupPricing,
  ITravelPackageItineraryDay,
} from './package.types.js';

const ItineraryDaySchema = new Schema<ITravelPackageItineraryDay>(
  {
    dayNumber: {
      type: Number,
      required: [true, 'Itinerary dayNumber is required'],
      min: [1, 'Itinerary dayNumber must be at least 1'],
      max: [30, 'Itinerary dayNumber cannot exceed 30'],
    },
    title: {
      type: String,
      required: [true, 'Itinerary day title is required'],
      trim: true,
      minlength: [3, 'Itinerary title must be at least 3 characters'],
      maxlength: [160, 'Itinerary title cannot exceed 160 characters'],
    },
    description: {
      type: String,
      required: [true, 'Itinerary day description is required'],
      trim: true,
      minlength: [10, 'Itinerary description must be at least 10 characters'],
      maxlength: [2000, 'Itinerary description cannot exceed 2000 characters'],
    },
    activities: {
      type: [
        {
          type: String,
          trim: true,
          maxlength: [160, 'Activity item cannot exceed 160 characters'],
        },
      ],
      default: [],
      validate: {
        validator: (arr: string[]) => Array.isArray(arr) && arr.length <= 15,
        message: 'Each itinerary day cannot contain more than 15 activities',
      },
    },
    destinationId: {
      type: Schema.Types.ObjectId,
      ref: 'Destination',
      default: null,
    },
    estimatedDuration: {
      type: String,
      trim: true,
      maxlength: [60, 'Estimated duration cannot exceed 60 characters'],
    },
  },
  { _id: false }
);

const GroupPricingSchema = new Schema<ITravelPackageGroupPricing>(
  {
    minGroupSize: {
      type: Number,
      required: [true, 'Minimum group size is required'],
      min: [2, 'Minimum group size must be at least 2'],
      max: [100, 'Minimum group size cannot exceed 100'],
    },
    maxGroupSize: {
      type: Number,
      default: null,
      min: [2, 'Maximum group size must be at least 2'],
      max: [200, 'Maximum group size cannot exceed 200'],
    },
    pricePerPerson: {
      type: Number,
      required: [true, 'Group pricePerPerson is required'],
      min: [0, 'Group price cannot be negative'],
    },
  },
  { _id: false }
);

const TravelPackageSchema = new Schema<ITravelPackageDocument>(
  {
    agencyId: {
      type: Schema.Types.ObjectId,
      ref: 'Agency',
      required: [true, 'Agency ID is required'],
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Creator account ID is required'],
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Updater account ID is required'],
    },
    title: {
      type: String,
      required: [true, 'Package title is required'],
      trim: true,
      minlength: [5, 'Package title must be at least 5 characters'],
      maxlength: [140, 'Package title cannot exceed 140 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Package slug is required'],
      trim: true,
      lowercase: true,
    },
    shortDescription: {
      type: String,
      required: [true, 'Short description is required'],
      trim: true,
      minlength: [15, 'Short description must be at least 15 characters'],
      maxlength: [300, 'Short description cannot exceed 300 characters'],
    },
    description: {
      type: String,
      required: [true, 'Package description is required'],
      trim: true,
      minlength: [30, 'Description must be at least 30 characters'],
      maxlength: [5000, 'Description cannot exceed 5000 characters'],
    },
    packageCategory: {
      type: String,
      required: [true, 'Package category is required'],
      enum: {
        values: Object.values(PACKAGE_CATEGORIES),
        message: 'Package category must be one of: {VALUES}',
      },
    },
    tags: {
      type: [
        {
          type: String,
          trim: true,
          lowercase: true,
          maxlength: [40, 'Tag cannot exceed 40 characters'],
        },
      ],
      default: [],
      validate: {
        validator: (arr: string[]) => Array.isArray(arr) && arr.length <= 15,
        message: 'Cannot specify more than 15 tags per package',
      },
    },
    destinationIds: {
      type: [
        {
          type: Schema.Types.ObjectId,
          ref: 'Destination',
        },
      ],
      required: [true, 'At least one destination ID is required'],
      validate: {
        validator: (arr: Types.ObjectId[]) =>
          Array.isArray(arr) &&
          arr.length >= 1 &&
          arr.length <= 15 &&
          new Set(arr.map((id) => id.toString())).size === arr.length,
        message: 'Package must reference between 1 and 15 unique destinations',
      },
    },
    districts: {
      type: [
        {
          type: String,
          enum: KERALA_DISTRICTS,
        },
      ],
      default: [],
      validate: {
        validator: (arr: string[]) => Array.isArray(arr) && arr.length <= 14,
        message: 'Districts cannot exceed Kerala total of 14 districts',
      },
    },
    startLocation: {
      type: String,
      required: [true, 'Start location is required'],
      trim: true,
      minlength: [2, 'Start location must be at least 2 characters'],
      maxlength: [120, 'Start location cannot exceed 120 characters'],
    },
    endLocation: {
      type: String,
      required: [true, 'End location is required'],
      trim: true,
      minlength: [2, 'End location must be at least 2 characters'],
      maxlength: [120, 'End location cannot exceed 120 characters'],
    },
    itinerary: {
      type: [ItineraryDaySchema],
      required: [true, 'Itinerary is required'],
      validate: {
        validator: (arr: ITravelPackageItineraryDay[]) =>
          Array.isArray(arr) && arr.length >= 1 && arr.length <= 30,
        message: 'Itinerary must contain between 1 and 30 days',
      },
    },
    durationDays: {
      type: Number,
      required: [true, 'Duration in days is required'],
      min: [1, 'Duration days must be at least 1'],
      max: [30, 'Duration days cannot exceed 30'],
    },
    durationNights: {
      type: Number,
      required: [true, 'Duration in nights is required'],
      min: [0, 'Duration nights cannot be negative'],
      max: [30, 'Duration nights cannot exceed 30'],
      validate: {
        validator: function (this: ITravelPackageDocument, val: number) {
          return this.durationDays === undefined || val <= this.durationDays;
        },
        message: 'Duration nights cannot exceed duration days',
      },
    },
    inclusions: {
      type: [
        {
          type: String,
          trim: true,
          maxlength: [200, 'Inclusion item cannot exceed 200 characters'],
        },
      ],
      required: [true, 'Inclusions list is required'],
      validate: {
        validator: (arr: string[]) =>
          Array.isArray(arr) && arr.length >= 1 && arr.length <= 30,
        message: 'Inclusions must have between 1 and 30 items',
      },
    },
    exclusions: {
      type: [
        {
          type: String,
          trim: true,
          maxlength: [200, 'Exclusion item cannot exceed 200 characters'],
        },
      ],
      default: [],
      validate: {
        validator: (arr: string[]) => Array.isArray(arr) && arr.length <= 30,
        message: 'Exclusions cannot exceed 30 items',
      },
    },
    importantInformation: {
      type: String,
      trim: true,
      maxlength: [2000, 'Important information cannot exceed 2000 characters'],
      default: null,
    },
    cancellationPolicy: {
      type: String,
      required: [true, 'Cancellation policy is required'],
      trim: true,
      minlength: [10, 'Cancellation policy must be at least 10 characters'],
      maxlength: [2000, 'Cancellation policy cannot exceed 2000 characters'],
    },
    currency: {
      type: String,
      enum: ['INR'],
      default: 'INR',
      required: true,
    },
    basePrice: {
      type: Number,
      required: [true, 'Base price is required'],
      min: [0, 'Base price cannot be negative'],
    },
    childPrice: {
      type: Number,
      default: null,
      min: [0, 'Child price cannot be negative'],
    },
    groupPricing: {
      type: GroupPricingSchema,
      default: null,
    },
    pricingUnit: {
      type: String,
      enum: Object.values(PACKAGE_PRICING_UNITS),
      default: PACKAGE_PRICING_UNITS.PER_PERSON,
      required: true,
    },
    coverMediaId: {
      type: Schema.Types.ObjectId,
      ref: 'Media',
      required: [true, 'Cover media asset ID is required'],
    },
    galleryMediaIds: {
      type: [
        {
          type: Schema.Types.ObjectId,
          ref: 'Media',
        },
      ],
      default: [],
      validate: {
        validator: (arr: Types.ObjectId[]) =>
          Array.isArray(arr) &&
          arr.length <= 12 &&
          new Set(arr.map((id) => id.toString())).size === arr.length,
        message: 'Gallery media can contain at most 12 unique media assets',
      },
    },
    status: {
      type: String,
      required: true,
      enum: Object.values(PACKAGE_STATUSES),
      default: PACKAGE_STATUSES.DRAFT,
    },
    submittedAt: {
      type: Date,
      default: null,
    },
    publishedAt: {
      type: Date,
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      default: null,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: [1000, 'Rejection reason cannot exceed 1000 characters'],
      default: null,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'travelPackages',
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Schema-level invariants
TravelPackageSchema.pre('validate', function (next) {
  if (this.durationNights > this.durationDays) {
    this.invalidate('durationNights', 'Duration nights cannot exceed duration days');
  }

  if (Array.isArray(this.itinerary)) {
    const dayNumbers = this.itinerary.map((d) => d.dayNumber);
    const uniqueDays = new Set(dayNumbers);
    if (uniqueDays.size !== dayNumbers.length) {
      this.invalidate('itinerary', 'Itinerary cannot contain duplicate dayNumber entries');
    }
    if (dayNumbers.some((d) => d < 1 || d > this.durationDays)) {
      this.invalidate(
        'itinerary',
        'Every itinerary dayNumber must fall between 1 and durationDays'
      );
    }
  }

  if (
    this.groupPricing &&
    this.groupPricing.maxGroupSize !== null &&
    this.groupPricing.maxGroupSize !== undefined &&
    this.groupPricing.maxGroupSize < this.groupPricing.minGroupSize
  ) {
    this.invalidate(
      'groupPricing.maxGroupSize',
      'Maximum group size must be greater than or equal to minimum group size'
    );
  }

  next();
});

// ESR Query Indexes
TravelPackageSchema.index({ slug: 1 }, { unique: true, name: 'idx_packages_slug_unique' });
TravelPackageSchema.index(
  { agencyId: 1, deletedAt: 1, status: 1, createdAt: -1 },
  { name: 'idx_packages_agency_status_created' }
);
TravelPackageSchema.index(
  { status: 1, deletedAt: 1, publishedAt: -1 },
  { name: 'idx_packages_public_newest' }
);
TravelPackageSchema.index(
  { status: 1, deletedAt: 1, packageCategory: 1, publishedAt: -1 },
  { name: 'idx_packages_public_category' }
);
TravelPackageSchema.index(
  { status: 1, deletedAt: 1, districts: 1, publishedAt: -1 },
  { name: 'idx_packages_public_districts' }
);
TravelPackageSchema.index(
  { status: 1, deletedAt: 1, destinationIds: 1, publishedAt: -1 },
  { name: 'idx_packages_public_destinations' }
);
TravelPackageSchema.index(
  { status: 1, deletedAt: 1, basePrice: 1, publishedAt: -1 },
  { name: 'idx_packages_public_price' }
);
TravelPackageSchema.index(
  { status: 1, deletedAt: 1, durationDays: 1, publishedAt: -1 },
  { name: 'idx_packages_public_duration' }
);

export const TravelPackageModel: Model<ITravelPackageDocument> =
  (mongoose.models.TravelPackage as Model<ITravelPackageDocument>) ||
  mongoose.model<ITravelPackageDocument>('TravelPackage', TravelPackageSchema);
