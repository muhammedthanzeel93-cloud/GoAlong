import mongoose, { Schema, type Model } from 'mongoose';
import {
  MAX_NOTIFICATION_DELIVERY_ATTEMPTS,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_RESOURCE_TYPES,
  NOTIFICATION_TYPES,
  OUTBOX_EVENT_STATUSES,
} from '@keram/constants';
import type {
  INotificationOutboxDocument,
  INotificationRoutingPayload,
} from './notification.types.js';

const OutboxRoutingPayloadSchema = new Schema<INotificationRoutingPayload>(
  {
    type: {
      type: String,
      enum: Object.values(NOTIFICATION_TYPES),
      required: true,
    },
    category: {
      type: String,
      enum: Object.values(NOTIFICATION_CATEGORIES),
      required: true,
    },
    relatedResourceType: {
      type: String,
      enum: Object.values(NOTIFICATION_RESOURCE_TYPES),
      required: true,
    },
    relatedResourceId: {
      type: String,
      required: true,
      maxlength: 120,
    },
    bookingId: {
      type: String,
      required: false,
      maxlength: 120,
    },
  },
  { _id: false }
);

const NotificationOutboxSchema = new Schema<INotificationOutboxDocument>(
  {
    dedupKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 180,
    },
    recipientAccountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: true,
    },
    actorAccountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      default: null,
    },
    notificationType: {
      type: String,
      enum: Object.values(NOTIFICATION_TYPES),
      required: true,
    },
    category: {
      type: String,
      enum: Object.values(NOTIFICATION_CATEGORIES),
      required: true,
    },
    isEssential: {
      type: Boolean,
      default: false,
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    dataPayload: {
      type: OutboxRoutingPayloadSchema,
      required: true,
    },
    relatedResourceType: {
      type: String,
      enum: Object.values(NOTIFICATION_RESOURCE_TYPES),
      required: true,
    },
    relatedResourceId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    status: {
      type: String,
      enum: Object.values(OUTBOX_EVENT_STATUSES),
      default: OUTBOX_EVENT_STATUSES.PENDING,
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    maxAttempts: {
      type: Number,
      default: MAX_NOTIFICATION_DELIVERY_ATTEMPTS,
      min: 1,
      required: true,
    },
    deadLettered: {
      type: Boolean,
      default: false,
      required: true,
    },
    nextAttemptAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
    lockedAt: {
      type: Date,
      default: null,
    },
    lastErrorCode: {
      type: String,
      default: null,
      trim: true,
      maxlength: 80,
    },
    notificationId: {
      type: Schema.Types.ObjectId,
      ref: 'Notification',
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'notificationOutbox',
  }
);

NotificationOutboxSchema.index(
  { dedupKey: 1 },
  { unique: true, name: 'idx_outbox_dedup_unique' }
);

NotificationOutboxSchema.index(
  { deadLettered: 1, status: 1, nextAttemptAt: 1 },
  {
    partialFilterExpression: { deadLettered: false },
    name: 'idx_outbox_worker_poll',
  }
);

NotificationOutboxSchema.index(
  { status: 1, lockedAt: 1 },
  {
    partialFilterExpression: { status: OUTBOX_EVENT_STATUSES.PROCESSING },
    name: 'idx_outbox_stale_locks',
  }
);

export const NotificationOutboxModel: Model<INotificationOutboxDocument> =
  mongoose.models.NotificationOutbox ||
  mongoose.model<INotificationOutboxDocument>(
    'NotificationOutbox',
    NotificationOutboxSchema
  );
