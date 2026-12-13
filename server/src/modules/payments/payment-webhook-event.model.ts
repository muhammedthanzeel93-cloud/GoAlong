import mongoose, { Schema, type Model } from 'mongoose';
import {
  PAYMENT_PROVIDERS,
  WEBHOOK_EVENT_STATUSES,
} from '@keram/constants';
import type { IPaymentWebhookEventDocument } from './payment.types.js';

const PaymentWebhookEventSchema = new Schema<IPaymentWebhookEventDocument>(
  {
    provider: {
      type: String,
      enum: Object.values(PAYMENT_PROVIDERS),
      required: true,
    },
    providerEventId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    eventType: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    paymentId: {
      type: Schema.Types.ObjectId,
      ref: 'Payment',
      default: null,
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
    payloadHash: {
      type: String,
      required: true,
      minlength: 64,
      maxlength: 64,
    },
    processingStatus: {
      type: String,
      enum: Object.values(WEBHOOK_EVENT_STATUSES),
      default: WEBHOOK_EVENT_STATUSES.PROCESSING,
      required: true,
    },
    reasonCode: {
      type: String,
      default: null,
      trim: true,
      maxlength: 80,
    },
    receivedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    processedAt: {
      type: Date,
      default: null,
    },
    failureCode: {
      type: String,
      default: null,
      trim: true,
      maxlength: 80,
    },
  },
  {
    timestamps: true,
    collection: 'paymentWebhookEvents',
  }
);

PaymentWebhookEventSchema.index(
  { provider: 1, providerEventId: 1 },
  { unique: true, name: 'idx_webhook_provider_event_unique' }
);

PaymentWebhookEventSchema.index(
  { providerPaymentId: 1 },
  { name: 'idx_webhook_provider_payment_id' }
);

PaymentWebhookEventSchema.index(
  { processingStatus: 1, receivedAt: -1 },
  { name: 'idx_webhook_status_received' }
);

export const PaymentWebhookEventModel: Model<IPaymentWebhookEventDocument> =
  mongoose.models.PaymentWebhookEvent ||
  mongoose.model<IPaymentWebhookEventDocument>(
    'PaymentWebhookEvent',
    PaymentWebhookEventSchema
  );
