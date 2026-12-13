import type { Types } from 'mongoose';
import type {
  DevicePlatform,
  NotificationCategory,
  NotificationDeliveryStatus,
  NotificationResourceType,
  NotificationType,
  OutboxEventStatus,
  PushProvider,
} from '@keram/constants';

export interface INotificationRoutingPayload {
  type: NotificationType;
  category: NotificationCategory;
  relatedResourceType: NotificationResourceType;
  relatedResourceId: string;
  bookingId?: string;
}

export interface IDeviceTokenDocument {
  _id: Types.ObjectId;
  accountId: Types.ObjectId;
  deviceToken?: string;
  tokenHash: string;
  maskedToken: string;
  platform: DevicePlatform;
  provider: PushProvider;
  deviceId: string | null;
  isActive: boolean;
  lastSeenAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface INotificationDocument {
  _id: Types.ObjectId;
  recipientAccountId: Types.ObjectId;
  notificationType: NotificationType;
  category: NotificationCategory;
  title: string;
  body: string;
  dataPayload: INotificationRoutingPayload;
  relatedResourceType: NotificationResourceType;
  relatedResourceId: string;
  dedupKey: string | null;
  readAt: Date | null;
  deliveryStatus: NotificationDeliveryStatus;
  deliveredAt: Date | null;
  failureCode: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface INotificationOutboxDocument {
  _id: Types.ObjectId;
  dedupKey: string;
  recipientAccountId: Types.ObjectId;
  actorAccountId: Types.ObjectId | null;
  notificationType: NotificationType;
  category: NotificationCategory;
  isEssential: boolean;
  title: string;
  body: string;
  dataPayload: INotificationRoutingPayload;
  relatedResourceType: NotificationResourceType;
  relatedResourceId: string;
  status: OutboxEventStatus;
  attempts: number;
  maxAttempts: number;
  deadLettered: boolean;
  nextAttemptAt: Date;
  lockedAt: Date | null;
  lastErrorCode: string | null;
  notificationId: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface INotificationPreferenceDocument {
  _id: Types.ObjectId;
  accountId: Types.ObjectId;
  bookingUpdates: boolean;
  paymentUpdates: boolean;
  socialActivity: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface EnqueueNotificationOutboxInput {
  dedupKey: string;
  recipientAccountId: Types.ObjectId | string;
  actorAccountId?: Types.ObjectId | string | null;
  notificationType: NotificationType;
  category: NotificationCategory;
  isEssential?: boolean;
  title: string;
  body: string;
  relatedResourceType: NotificationResourceType;
  relatedResourceId: string;
  bookingId?: string;
}

export interface NotificationDeliveryBatchResult {
  claimedCount: number;
  sentCount: number;
  partialCount: number;
  skippedCount: number;
  retriedCount: number;
  failedCount: number;
  deactivatedTokenCount: number;
}

export interface NotificationRequestMeta {
  ipAddress?: string;
  userAgent?: string;
}
