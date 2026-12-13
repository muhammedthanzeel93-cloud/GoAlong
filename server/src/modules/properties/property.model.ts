import mongoose, { Schema, type Model, type Types } from 'mongoose';
import {
  KERALA_DISTRICTS,
  PROPERTY_FACILITIES,
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
} from '@keram/constants';
import type { IPropertyDocument, IPropertyGeoPoint } from './property.types.js';

const PHONE_REGEX = /^\+?[1-9]\d{1,14}$/;
const POSTAL_CODE_REGEX = /^[1-9][0-9]{5}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PropertyGeoPointSchema = new Schema<IPropertyGeoPoint>(
  {
    type: {
      type: String,
      enum: {
        values: ['Point'],
        message: 'GeoJSON location type must be Point',
      },
      required: [true, 'GeoJSON location type is required'],
      default: 'Point',
    },
    coordinates: {
      type: [Number],
      required: [true, 'Location coordinates [longitude, latitude] are required'],
      validate: {
        validator: (coords: number[]) =>
          Array.isArray(coords) &&
          coords.length === 2 &&
          typeof coords[0] === 'number' &&
          typeof coords[1] === 'number' &&
          Number.isFinite(coords[0]) &&
          Number.isFinite(coords[1]) &&
          coords[0] >= -180 &&
          coords[0] <= 180 &&
          coords[1] >= -90 &&
          coords[1] <= 90,
        message:
          'Location coordinates must be valid [longitude, latitude] within [-180..180, -90..90]',
      },
    },
  },
  { _id: false }
);

const PropertySchema = new Schema<IPropertyDocument>(
  {
    businessProfileId: {
      type: Schema.Types.ObjectId,
      ref: 'BusinessProfile',
      required: [true, 'Business profile ID is required'],
    },
    accountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Owner account ID is required'],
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
    name: {
      type: String,
      required: [true, 'Property name is required'],
      trim: true,
      minlength: [3, 'Property name must be at least 3 characters'],
      maxlength: [140, 'Property name cannot exceed 140 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Property slug is required'],
      trim: true,
      lowercase: true,
    },
    propertyType: {
      type: String,
      required: [true, 'Property type is required'],
      enum: {
        values: Object.values(PROPERTY_TYPES),
        message: 'Property type must be one of: {VALUES}',
      },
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
      required: [true, 'Property description is required'],
      trim: true,
      minlength: [30, 'Property description must be at least 30 characters'],
      maxlength: [5000, 'Property description cannot exceed 5000 characters'],
    },
    address: {
      type: String,
      required: [true, 'Street address is required'],
      trim: true,
      minlength: [5, 'Address must be at least 5 characters'],
      maxlength: [300, 'Address cannot exceed 300 characters'],
    },
    district: {
      type: String,
      required: [true, 'Kerala district is required'],
      enum: {
        values: KERALA_DISTRICTS,
        message: 'District must be one of the 14 official Kerala districts',
      },
    },
    city: {
      type: String,
      required: [true, 'City/town is required'],
      trim: true,
      minlength: [2, 'City must be at least 2 characters'],
      maxlength: [100, 'City cannot exceed 100 characters'],
    },
    state: {
      type: String,
      required: true,
      trim: true,
      default: 'Kerala',
      minlength: [2, 'State must be at least 2 characters'],
      maxlength: [60, 'State cannot exceed 60 characters'],
    },
    postalCode: {
      type: String,
      required: [true, 'Postal PIN code is required'],
      trim: true,
      validate: {
        validator: (val: string) => POSTAL_CODE_REGEX.test(val),
        message: 'Postal code must be a valid 6-digit Indian PIN code',
      },
    },
    location: {
      type: PropertyGeoPointSchema,
      required: [true, 'GeoJSON location is required'],
    },
    contactPhone: {
      type: String,
      required: [true, 'Contact phone number is required'],
      trim: true,
      validate: {
        validator: (val: string) => PHONE_REGEX.test(val),
        message: 'Contact phone must be a valid E.164 phone number',
      },
    },
    contactEmail: {
      type: String,
      required: [true, 'Contact email is required'],
      trim: true,
      lowercase: true,
      validate: {
        validator: (val: string) => EMAIL_REGEX.test(val),
        message: 'Contact email must be a valid email address',
      },
    },
    website: {
      type: String,
      trim: true,
      default: null,
      maxlength: [300, 'Website URL cannot exceed 300 characters'],
      validate: {
        validator: (val: string | null) =>
          val === null || val === undefined || /^https?:\/\/.+/i.test(val),
        message: 'Website must start with http:// or https://',
      },
    },
    facilities: {
      type: [
        {
          type: String,
          enum: {
            values: Object.values(PROPERTY_FACILITIES),
            message: 'Facility must be one of: {VALUES}',
          },
        },
      ],
      default: [],
      validate: {
        validator: (arr: string[]) =>
          Array.isArray(arr) && arr.length <= 18 && new Set(arr).size === arr.length,
        message: 'Facilities must contain unique supported constants (max 18)',
      },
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
          arr.length <= 15 &&
          new Set(arr.map((id) => id.toString())).size === arr.length,
        message: 'Gallery media can contain at most 15 unique media assets',
      },
    },
    status: {
      type: String,
      required: true,
      enum: Object.values(PROPERTY_STATUSES),
      default: PROPERTY_STATUSES.DRAFT,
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
    collection: 'properties',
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

// ESR & Geospatial Query Indexes
PropertySchema.index({ slug: 1 }, { unique: true, name: 'idx_properties_slug_unique' });
PropertySchema.index(
  { businessProfileId: 1, deletedAt: 1, status: 1, createdAt: -1 },
  { name: 'idx_properties_business_status_created' }
);
PropertySchema.index(
  { status: 1, deletedAt: 1, publishedAt: -1 },
  { name: 'idx_properties_public_newest' }
);
PropertySchema.index(
  { status: 1, deletedAt: 1, district: 1, propertyType: 1, publishedAt: -1 },
  { name: 'idx_properties_public_district_type' }
);
PropertySchema.index(
  { status: 1, deletedAt: 1, propertyType: 1, publishedAt: -1 },
  { name: 'idx_properties_public_type' }
);
PropertySchema.index(
  { status: 1, deletedAt: 1, facilities: 1, publishedAt: -1 },
  { name: 'idx_properties_public_facilities' }
);
PropertySchema.index(
  { location: '2dsphere' },
  { name: 'idx_properties_location_2dsphere' }
);

export const PropertyModel: Model<IPropertyDocument> =
  (mongoose.models.Property as Model<IPropertyDocument>) ||
  mongoose.model<IPropertyDocument>('Property', PropertySchema);
