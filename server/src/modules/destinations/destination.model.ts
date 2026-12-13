import mongoose, { Schema } from 'mongoose';
import {
  KERALA_DISTRICTS,
  DESTINATION_VERIFICATION_STATUSES,
  DESTINATION_PUBLICATION_STATUSES,
} from '@keram/constants';
import type { IDestinationDocument } from './destinations.types.js';

const DestinationImageSchema = new Schema(
  {
    url: {
      type: String,
      required: [true, 'Image URL is required'],
      trim: true,
    },
    caption: {
      type: String,
      trim: true,
      maxlength: [200, 'Caption cannot exceed 200 characters'],
    },
    isCover: {
      type: Boolean,
      default: false,
    },
  },
  { _id: false }
);

const EntryFeeSchema = new Schema(
  {
    amount: {
      type: Number,
      default: 0,
      min: [0, 'Amount cannot be negative'],
    },
    currency: {
      type: String,
      default: 'INR',
      trim: true,
    },
    isFree: {
      type: Boolean,
      default: true,
    },
  },
  { _id: false }
);

const GeoPointSchema = new Schema(
  {
    type: {
      type: String,
      enum: ['Point'],
      default: 'Point',
      required: true,
    },
    coordinates: {
      type: [Number],
      required: [true, 'Coordinates are required'],
      validate: {
        validator: function (val: number[]): boolean {
          return (
            Array.isArray(val) &&
            val.length === 2 &&
            typeof val[0] === 'number' &&
            typeof val[1] === 'number' &&
            !isNaN(val[0]) &&
            !isNaN(val[1]) &&
            val[0] >= -180 &&
            val[0] <= 180 &&
            val[1] >= -90 &&
            val[1] <= 90
          );
        },
        message: 'Coordinates must be valid [longitude, latitude] within [-180..180, -90..90]',
      },
    },
  },
  { _id: false }
);

const DestinationSchema = new Schema<IDestinationDocument>(
  {
    name: {
      type: String,
      required: [true, 'Destination name is required'],
      trim: true,
      maxlength: [200, 'Destination name cannot exceed 200 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Destination slug is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      maxlength: [5000, 'Description cannot exceed 5000 characters'],
    },
    shortDescription: {
      type: String,
      required: [true, 'Short description is required'],
      trim: true,
      maxlength: [300, 'Short description cannot exceed 300 characters'],
    },
    categoryIds: [
      {
        type: Schema.Types.ObjectId,
        ref: 'DestinationCategory',
        index: true,
      },
    ],
    location: {
      type: GeoPointSchema,
      required: [true, 'Location is required'],
    },
    address: {
      type: String,
      required: [true, 'Address is required'],
      trim: true,
      maxlength: [500, 'Address cannot exceed 500 characters'],
    },
    district: {
      type: String,
      required: [true, 'District is required'],
      enum: {
        values: KERALA_DISTRICTS,
        message: '{VALUE} is not a valid Kerala district',
      },
      index: true,
    },
    locality: {
      type: String,
      trim: true,
      maxlength: [100, 'Locality cannot exceed 100 characters'],
    },
    images: {
      type: [DestinationImageSchema],
      default: [],
    },
    facilities: {
      type: [String],
      default: [],
    },
    bestTimeToVisit: {
      type: String,
      trim: true,
      maxlength: [200, 'Best time to visit cannot exceed 200 characters'],
    },
    entryFee: {
      type: EntryFeeSchema,
      default: () => ({ amount: 0, currency: 'INR', isFree: true }),
    },
    verificationStatus: {
      type: String,
      enum: Object.values(DESTINATION_VERIFICATION_STATUSES),
      default: DESTINATION_VERIFICATION_STATUSES.PENDING,
      index: true,
    },
    publicationStatus: {
      type: String,
      enum: Object.values(DESTINATION_PUBLICATION_STATUSES),
      default: DESTINATION_PUBLICATION_STATUSES.DRAFT,
      index: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Creator account ID is required'],
      index: true,
    },
    verifiedBy: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
    },
    publishedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
    collection: 'destinations',
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Publication Guard: Cannot publish unverified destinations
DestinationSchema.pre('validate', function (next) {
  if (
    this.publicationStatus === DESTINATION_PUBLICATION_STATUSES.PUBLISHED &&
    this.verificationStatus !== DESTINATION_VERIFICATION_STATUSES.VERIFIED
  ) {
    this.invalidate('publicationStatus', 'Unverified destinations cannot be published');
  }
  next();
});

// Geospatial index for distance and proximity queries
DestinationSchema.index({ location: '2dsphere' });

// Compound indexes for public discovery and filtering
DestinationSchema.index({ verificationStatus: 1, publicationStatus: 1, district: 1 });
DestinationSchema.index({ verificationStatus: 1, publicationStatus: 1, categoryIds: 1 });
DestinationSchema.index({ verificationStatus: 1, publicationStatus: 1, createdAt: -1 });

export const DestinationModel =
  mongoose.models.Destination ||
  mongoose.model<IDestinationDocument>('Destination', DestinationSchema);
