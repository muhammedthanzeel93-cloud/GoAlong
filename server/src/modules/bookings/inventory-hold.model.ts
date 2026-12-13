import mongoose, { Schema, type Model } from 'mongoose';
import { HOLD_STATUSES, MAX_BOOKING_ROOMS_PER_HOLD } from '@keram/constants';
import type { IInventoryHoldDocument } from './booking.types.js';

const InventoryHoldSchema = new Schema<IInventoryHoldDocument>(
  {
    bookingId: {
      type: Schema.Types.ObjectId,
      ref: 'Booking',
      required: [true, 'Booking ID is required'],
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
    },
    stayDates: {
      type: [Date],
      required: [true, 'stayDates array is required'],
      validate: {
        validator: (arr: Date[]) => Array.isArray(arr) && arr.length >= 1 && arr.length <= 30,
        message: 'stayDates must contain between 1 and 30 nights',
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
    status: {
      type: String,
      required: true,
      enum: Object.values(HOLD_STATUSES),
      default: HOLD_STATUSES.ACTIVE,
    },
    expiresAt: {
      type: Date,
      required: [true, 'Hold expiresAt timestamp is required'],
    },
    releasedAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'inventoryHolds',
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

// Unique booking-to-hold relationship
InventoryHoldSchema.index(
  { bookingId: 1 },
  { unique: true, name: 'idx_holds_booking_unique' }
);
// Tourist hold history
InventoryHoldSchema.index(
  { touristAccountId: 1, createdAt: -1 },
  { name: 'idx_holds_tourist_created' }
);
// Expiry worker batch scan for active expired holds
InventoryHoldSchema.index(
  { status: 1, expiresAt: 1 },
  { name: 'idx_holds_expiry_scan' }
);
// Property & room type active hold lookups
InventoryHoldSchema.index(
  { propertyId: 1, roomTypeId: 1, status: 1, checkInDate: 1, checkOutDate: 1 },
  { name: 'idx_holds_property_room_status' }
);
// Safe TTL cleanup: deletes ONLY already processed EXPIRED or RELEASED holds after 7 days.
// ACTIVE holds are NEVER removed by MongoDB TTL; explicit application logic restores inventory first.
InventoryHoldSchema.index(
  { expiresAt: 1 },
  {
    expireAfterSeconds: 7 * 24 * 60 * 60,
    partialFilterExpression: {
      status: { $in: [HOLD_STATUSES.EXPIRED, HOLD_STATUSES.RELEASED] },
    },
    name: 'idx_holds_ttl_cleanup',
  }
);

export const InventoryHoldModel: Model<IInventoryHoldDocument> =
  (mongoose.models.InventoryHold as Model<IInventoryHoldDocument>) ||
  mongoose.model<IInventoryHoldDocument>('InventoryHold', InventoryHoldSchema);
