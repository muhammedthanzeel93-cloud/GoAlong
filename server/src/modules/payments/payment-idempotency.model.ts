import mongoose, { Schema, type Model } from 'mongoose';
import type { IPaymentIdempotencyDocument } from './payment.types.js';

const PaymentIdempotencySchema = new Schema<IPaymentIdempotencyDocument>(
  {
    touristAccountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: true,
    },
    bookingId: {
      type: Schema.Types.ObjectId,
      ref: 'Booking',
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
      minlength: 64,
      maxlength: 64,
    },
    paymentId: {
      type: Schema.Types.ObjectId,
      ref: 'Payment',
      default: null,
    },
    providerOrderId: {
      type: String,
      default: null,
    },
    responseStatusCode: {
      type: Number,
      default: null,
    },
    responsePayload: {
      type: Schema.Types.Mixed,
      default: null,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
    collection: 'paymentIdempotencyKeys',
  }
);

PaymentIdempotencySchema.index(
  { touristAccountId: 1, bookingId: 1, idempotencyKey: 1 },
  { unique: true, name: 'idx_payment_idempotency_unique' }
);

PaymentIdempotencySchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0, name: 'idx_payment_idempotency_ttl' }
);

export const PaymentIdempotencyModel: Model<IPaymentIdempotencyDocument> =
  mongoose.models.PaymentIdempotency ||
  mongoose.model<IPaymentIdempotencyDocument>(
    'PaymentIdempotency',
    PaymentIdempotencySchema
  );
