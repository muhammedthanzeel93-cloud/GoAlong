import mongoose, { Schema, type Model } from 'mongoose';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_DELIVERY_STATUSES,
  NOTIFICATION_RESOURCE_TYPES,
  NOTIFICATION_TYPES,
} from '@keram/constants';
import type {
  INotificationDocument,
  INotificationRoutingPayload,
} from './notification.types.js';

const NotificationRoutingPayloadSchema = new Schema<INotificationRoutingPayload>(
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

const NotificationSchema = new Schema<INotificationDocument>(
  {
    recipientAccountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: true,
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
      type: NotificationRoutingPayloadSchema,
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
    dedupKey: {
      type: String,
      default: null,
      trim: true,
      maxlength: 180,
    },
    readAt: {
      type: Date,
      default: null,
    },
    deliveryStatus: {
      type: String,
      enum: Object.values(NOTIFICATION_DELIVERY_STATUSES),
      default: NOTIFICATION_DELIVERY_STATUSES.PENDING,
      required: true,
    },
    deliveredAt: {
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
    collection: 'notifications',
  }
);

NotificationSchema.index(
  { recipientAccountId: 1, createdAt: -1 },
  { name: 'idx_notifications_recipient_created' }
);

NotificationSchema.index(
  { recipientAccountId: 1, readAt: 1, createdAt: -1 },
  { name: 'idx_notifications_recipient_read' }
);

NotificationSchema.index(
  { deliveryStatus: 1, createdAt: 1 },
  { name: 'idx_notifications_delivery_status' }
);

NotificationSchema.index(
  { recipientAccountId: 1, dedupKey: 1 },
  {
    unique: true,
    partialFilterExpression: { dedupKey: { $type: 'string' } },
    name: 'idx_notifications_recipient_dedup_unique',
  }
);

export const NotificationModel: Model<INotificationDocument> =
  mongoose.models.Notification ||
  mongoose.model<INotificationDocument>('Notification', NotificationSchema);
