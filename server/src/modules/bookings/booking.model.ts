import mongoose, { Schema, type Model } from 'mongoose';
import {
  BOOKING_STATUSES,
  MAX_BOOKING_ROOMS_PER_HOLD,
  MAX_BOOKING_STAY_NIGHTS,
  PAYMENT_STATUSES,
  ROOM_PRICING_UNITS,
} from '@keram/constants';
import type {
  IBookingDocument,
  IGuestDetails,
  IPriceSnapshot,
} from './booking.types.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const E164_PHONE_REGEX = /^\+?[1-9]\d{1,14}$/;

const PriceSnapshotSchema = new Schema<IPriceSnapshot>(
  {
    currency: {
      type: String,
      enum: ['INR'],
      default: 'INR',
      required: true,
    },
    basePricePaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: (v: number) => Number.isInteger(v),
        message: 'basePricePaise must be an integer',
      },
    },
    pricingUnit: {
      type: String,
      enum: Object.values(ROOM_PRICING_UNITS),
      required: true,
    },
    numberOfRooms: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: (v: number) => Number.isInteger(v),
        message: 'numberOfRooms must be an integer',
      },
    },
    nights: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: (v: number) => Number.isInteger(v),
        message: 'nights must be an integer',
      },
    },
    subtotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: (v: number) => Number.isInteger(v),
        message: 'subtotalPaise must be an integer',
      },
    },
    taxPaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: (v: number) => Number.isInteger(v),
        message: 'taxPaise must be an integer',
      },
    },
    taxApplied: {
      type: Boolean,
      required: true,
      default: false,
    },
    grandTotalPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: (v: number) => Number.isInteger(v),
        message: 'grandTotalPaise must be an integer',
      },
    },
    quotedAt: {
      type: Date,
      required: true,
    },
  },
  { _id: false }
);

const GuestDetailsSchema = new Schema<IGuestDetails>(
  {
    primaryGuestName: {
      type: String,
      required: [true, 'Primary guest name is required'],
      trim: true,
      minlength: [2, 'Primary guest name must be at least 2 characters'],
      maxlength: [120, 'Primary guest name cannot exceed 120 characters'],
    },
    contactEmail: {
      type: String,
      required: [true, 'Guest contact email is required'],
      trim: true,
      lowercase: true,
      validate: {
        validator: (val: string) => EMAIL_REGEX.test(val),
        message: 'Guest contact email must be valid',
      },
    },
    contactPhone: {
      type: String,
      required: [true, 'Guest contact phone is required'],
      trim: true,
      validate: {
        validator: (val: string) => E164_PHONE_REGEX.test(val),
        message: 'Guest contact phone must be valid E.164 format',
      },
    },
    specialRequests: {
      type: String,
      trim: true,
      maxlength: [500, 'Special requests cannot exceed 500 characters'],
      default: null,
    },
  },
  { _id: false }
);

const BookingSchema = new Schema<IBookingDocument>(
  {
    bookingReference: {
      type: String,
      required: [true, 'Booking reference is required'],
      trim: true,
      uppercase: true,
    },
    touristAccountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Tourist account ID is required'],
    },
    propertyId: {
      type: Schema.Types.ObjectId,
      ref: 'Property',
      required: [true, 'Property ID is required'],
    },
    roomTypeId: {
      type: Schema.Types.ObjectId,
      ref: 'RoomType',
      required: [true, 'Room type ID is required'],
    },
    businessProfileId: {
      type: Schema.Types.ObjectId,
      ref: 'BusinessProfile',
      required: [true, 'Business profile ID is required'],
    },
    checkInDate: {
      type: Date,
      required: [true, 'checkInDate is required'],
    },
    checkOutDate: {
      type: Date,
      required: [true, 'checkOutDate is required'],
      validate: {
        validator: function (this: IBookingDocument, val: Date) {
          return !this.checkInDate || val.getTime() > this.checkInDate.getTime();
        },
        message: 'checkOutDate must be strictly after checkInDate',
      },
    },
    numberOfRooms: {
      type: Number,
      required: true,
      min: 1,
      max: MAX_BOOKING_ROOMS_PER_HOLD,
      validate: {
        validator: (v: number) => Number.isInteger(v),
        message: 'numberOfRooms must be an integer',
      },
    },
    adults: {
      type: Number,
      required: true,
      min: 1,
      max: 100,
      validate: {
        validator: (v: number) => Number.isInteger(v),
        message: 'adults must be an integer',
      },
    },
    children: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      max: 100,
      validate: {
        validator: (v: number) => Number.isInteger(v),
        message: 'children must be an integer',
      },
    },
    nights: {
      type: Number,
      required: true,
      min: 1,
      max: MAX_BOOKING_STAY_NIGHTS,
      validate: {
        validator: (v: number) => Number.isInteger(v),
        message: 'nights must be an integer',
      },
    },
    status: {
      type: String,
      required: true,
      enum: Object.values(BOOKING_STATUSES),
      default: BOOKING_STATUSES.AWAITING_PAYMENT,
    },
    paymentStatus: {
      type: String,
      required: true,
      enum: Object.values(PAYMENT_STATUSES),
      default: PAYMENT_STATUSES.UNPAID,
    },
    holdId: {
      type: Schema.Types.ObjectId,
      ref: 'InventoryHold',
      required: [true, 'Hold ID is required'],
    },
    priceSnapshot: {
      type: PriceSnapshotSchema,
      required: true,
    },
    guestDetails: {
      type: GuestDetailsSchema,
      required: true,
    },
  },
  {
    collection: 'bookings',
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

BookingSchema.pre('validate', function (next) {
  if (
    this.checkInDate &&
    this.checkOutDate &&
    this.checkOutDate.getTime() <= this.checkInDate.getTime()
  ) {
    this.invalidate('checkOutDate', 'checkOutDate must be strictly after checkInDate');
  }
  next();
});

BookingSchema.index(
  { bookingReference: 1 },
  { unique: true, name: 'idx_bookings_reference_unique' }
);
BookingSchema.index(
  { holdId: 1 },
  { unique: true, name: 'idx_bookings_hold_unique' }
);
BookingSchema.index(
  { touristAccountId: 1, createdAt: -1 },
  { name: 'idx_bookings_tourist_created' }
);
BookingSchema.index(
  { propertyId: 1, status: 1, checkInDate: 1, checkOutDate: 1 },
  { name: 'idx_bookings_property_status_dates' }
);

export const BookingModel: Model<IBookingDocument> =
  (mongoose.models.Booking as Model<IBookingDocument>) ||
  mongoose.model<IBookingDocument>('Booking', BookingSchema);
