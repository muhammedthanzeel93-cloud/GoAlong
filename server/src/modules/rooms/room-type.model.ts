import mongoose, { Schema, type Model, type Types } from 'mongoose';
import {
  ROOM_CATEGORIES,
  ROOM_FACILITIES,
  ROOM_PRICING_UNITS,
  ROOM_SIZE_UNITS,
  ROOM_TYPE_STATUSES,
} from '@keram/constants';
import type { IRoomTypeDocument } from './room.types.js';

const RoomTypeSchema = new Schema<IRoomTypeDocument>(
  {
    propertyId: {
      type: Schema.Types.ObjectId,
      ref: 'Property',
      required: [true, 'Property ID is required'],
    },
    businessProfileId: {
      type: Schema.Types.ObjectId,
      ref: 'BusinessProfile',
      required: [true, 'Business profile ID is required'],
    },
    accountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Account ID is required'],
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
      required: [true, 'Room type name is required'],
      trim: true,
      minlength: [3, 'Room type name must be at least 3 characters'],
      maxlength: [120, 'Room type name cannot exceed 120 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Room type slug is required'],
      trim: true,
      lowercase: true,
    },
    description: {
      type: String,
      required: [true, 'Room type description is required'],
      trim: true,
      minlength: [20, 'Description must be at least 20 characters'],
      maxlength: [4000, 'Description cannot exceed 4000 characters'],
    },
    roomCategory: {
      type: String,
      required: [true, 'Room category is required'],
      enum: {
        values: Object.values(ROOM_CATEGORIES),
        message: 'Room category must be one of: {VALUES}',
      },
    },
    maxAdults: {
      type: Number,
      required: [true, 'maxAdults is required'],
      min: [1, 'maxAdults must be at least 1'],
      max: [20, 'maxAdults cannot exceed 20'],
      validate: {
        validator: (val: number) => Number.isInteger(val),
        message: 'maxAdults must be an integer',
      },
    },
    maxChildren: {
      type: Number,
      required: [true, 'maxChildren is required'],
      min: [0, 'maxChildren cannot be negative'],
      max: [20, 'maxChildren cannot exceed 20'],
      validate: {
        validator: (val: number) => Number.isInteger(val),
        message: 'maxChildren must be an integer',
      },
    },
    maxOccupancy: {
      type: Number,
      required: [true, 'maxOccupancy is required'],
      min: [1, 'maxOccupancy must be at least 1'],
      max: [30, 'maxOccupancy cannot exceed 30'],
      validate: {
        validator: function (this: IRoomTypeDocument, val: number) {
          if (!Number.isInteger(val)) return false;
          if (this.maxAdults !== undefined && val < this.maxAdults) return false;
          if (
            this.maxAdults !== undefined &&
            this.maxChildren !== undefined &&
            val > this.maxAdults + this.maxChildren
          ) {
            return false;
          }
          return true;
        },
        message:
          'maxOccupancy must be an integer between maxAdults and (maxAdults + maxChildren)',
      },
    },
    bedConfiguration: {
      type: String,
      required: [true, 'Bed configuration is required'],
      trim: true,
      minlength: [2, 'Bed configuration must be at least 2 characters'],
      maxlength: [120, 'Bed configuration cannot exceed 120 characters'],
    },
    bedCount: {
      type: Number,
      required: [true, 'Bed count is required'],
      min: [1, 'bedCount must be at least 1'],
      max: [20, 'bedCount cannot exceed 20'],
      validate: {
        validator: (val: number) => Number.isInteger(val),
        message: 'bedCount must be an integer',
      },
    },
    roomSize: {
      type: Number,
      required: [true, 'Room size is required'],
      min: [20, 'Room size must be at least 20'],
      max: [50000, 'Room size cannot exceed 50000'],
    },
    roomSizeUnit: {
      type: String,
      required: true,
      enum: Object.values(ROOM_SIZE_UNITS),
      default: ROOM_SIZE_UNITS.SQ_FT,
    },
    facilities: {
      type: [
        {
          type: String,
          enum: {
            values: Object.values(ROOM_FACILITIES),
            message: 'Facility must be one of: {VALUES}',
          },
        },
      ],
      default: [],
      validate: {
        validator: (arr: string[]) =>
          Array.isArray(arr) && arr.length <= 12 && new Set(arr).size === arr.length,
        message: 'Facilities must contain unique supported constants (max 12)',
      },
    },
    basePricePaise: {
      type: Number,
      required: [true, 'basePricePaise is required'],
      min: [0, 'basePricePaise cannot be negative'],
      validate: {
        validator: (val: number) => Number.isInteger(val),
        message: 'basePricePaise must be stored as integer paise (no floating-point numbers)',
      },
    },
    currency: {
      type: String,
      enum: ['INR'],
      default: 'INR',
      required: true,
    },
    pricingUnit: {
      type: String,
      enum: Object.values(ROOM_PRICING_UNITS),
      default: ROOM_PRICING_UNITS.PER_NIGHT,
      required: true,
    },
    coverMediaId: {
      type: Schema.Types.ObjectId,
      ref: 'Media',
      default: null,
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
      enum: Object.values(ROOM_TYPE_STATUSES),
      default: ROOM_TYPE_STATUSES.ACTIVE,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'rooms',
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

// ESR Query Indexes
RoomTypeSchema.index(
  { propertyId: 1, slug: 1 },
  { unique: true, name: 'idx_rooms_property_slug_unique' }
);
RoomTypeSchema.index(
  { propertyId: 1, deletedAt: 1, status: 1, createdAt: -1 },
  { name: 'idx_rooms_property_status_created' }
);
RoomTypeSchema.index(
  { businessProfileId: 1, deletedAt: 1, status: 1, createdAt: -1 },
  { name: 'idx_rooms_business_status_created' }
);

export const RoomTypeModel: Model<IRoomTypeDocument> =
  (mongoose.models.RoomType as Model<IRoomTypeDocument>) ||
  mongoose.model<IRoomTypeDocument>('RoomType', RoomTypeSchema);
