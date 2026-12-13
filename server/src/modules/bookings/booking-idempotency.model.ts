import mongoose, { Schema, type Model } from 'mongoose';
import type { IBookingIdempotencyDocument } from './booking.types.js';

const BookingIdempotencySchema = new Schema<IBookingIdempotencyDocument>(
  {
    touristAccountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: true,
    },
    idempotencyKey: {
      type: String,
      required: true,
      trim: true,
      minlength: 8,
      maxlength: 128,
    },
    requestHash: {
      type: String,
      required: true,
      match: /^[a-f0-9]{64}$/,
    },
    status: {
      type: String,
      enum: ['IN_PROGRESS', 'COMPLETED'],
      required: true,
      default: 'IN_PROGRESS',
    },
    bookingId: {
      type: Schema.Types.ObjectId,
      ref: 'Booking',
      default: null,
    },
    holdId: {
      type: Schema.Types.ObjectId,
      ref: 'InventoryHold',
      default: null,
    },
    responseStatus: {
      type: Number,
      default: null,
    },
    responseSnapshot: {
      type: Schema.Types.Mixed,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    collection: 'bookingIdempotencyKeys',
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

BookingIdempotencySchema.index(
  { touristAccountId: 1, idempotencyKey: 1 },
  { unique: true, name: 'idx_booking_idem_tourist_key_unique' }
);
BookingIdempotencySchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0, name: 'idx_booking_idem_ttl' }
);

export const BookingIdempotencyModel: Model<IBookingIdempotencyDocument> =
  (mongoose.models.BookingIdempotency as Model<IBookingIdempotencyDocument>) ||
  mongoose.model<IBookingIdempotencyDocument>('BookingIdempotency', BookingIdempotencySchema);
