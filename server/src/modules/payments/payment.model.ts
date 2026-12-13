import mongoose, { Schema, type Model } from 'mongoose';
import {
  PAYMENT_PROVIDERS,
  PAYMENT_RECONCILIATION_STATES,
  PAYMENT_TRANSACTION_STATUSES,
} from '@keram/constants';
import type { IPaymentDocument } from './payment.types.js';

const PaymentSchema = new Schema<IPaymentDocument>(
  {
    paymentReference: {
      type: String,
      required: true,
      trim: true,
      maxlength: 40,
    },
    bookingId: {
      type: Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
    },
    holdId: {
      type: Schema.Types.ObjectId,
      ref: 'InventoryHold',
      required: true,
    },
    touristAccountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: true,
    },
    businessProfileId: {
      type: Schema.Types.ObjectId,
      ref: 'BusinessProfile',
      required: true,
    },
    provider: {
      type: String,
      enum: Object.values(PAYMENT_PROVIDERS),
      default: PAYMENT_PROVIDERS.RAZORPAY,
      required: true,
    },
    providerOrderId: {
      type: String,
      default: null,
      trim: true,
      maxlength: 120,
    },
    providerPaymentId: {
      type: String,
      default: null,
      trim: true,
      maxlength: 120,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: (value: number) => Number.isInteger(value) && value >= 1,
        message: 'amountPaise must be a positive integer',
      },
    },
    currency: {
      type: String,
      enum: ['INR'],
      default: 'INR',
      required: true,
    },
    status: {
      type: String,
      enum: Object.values(PAYMENT_TRANSACTION_STATUSES),
      default: PAYMENT_TRANSACTION_STATUSES.CREATED,
      required: true,
    },
    reconciliationState: {
      type: String,
      enum: Object.values(PAYMENT_RECONCILIATION_STATES),
      default: PAYMENT_RECONCILIATION_STATES.NONE,
      required: true,
    },
    requiresManualReconciliation: {
      type: Boolean,
      default: false,
      required: true,
    },
    failureCode: {
      type: String,
      default: null,
      trim: true,
      maxlength: 80,
    },
    failureDescription: {
      type: String,
      default: null,
      trim: true,
      maxlength: 300,
    },
    paidAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'payments',
  }
);

PaymentSchema.index(
  { paymentReference: 1 },
  { unique: true, name: 'idx_payment_reference_unique' }
);

PaymentSchema.index(
  { provider: 1, providerOrderId: 1 },
  {
    unique: true,
    partialFilterExpression: { providerOrderId: { $type: 'string' } },
    name: 'idx_payment_provider_order_unique',
  }
);

PaymentSchema.index(
  { provider: 1, providerPaymentId: 1 },
  {
    unique: true,
    partialFilterExpression: { providerPaymentId: { $type: 'string' } },
    name: 'idx_payment_provider_payment_unique',
  }
);

PaymentSchema.index(
  { bookingId: 1, createdAt: -1 },
  { name: 'idx_payment_booking_created' }
);

PaymentSchema.index(
  { touristAccountId: 1, createdAt: -1 },
  { name: 'idx_payment_tourist_created' }
);

export const PaymentModel: Model<IPaymentDocument> =
  mongoose.models.Payment ||
  mongoose.model<IPaymentDocument>('Payment', PaymentSchema);
