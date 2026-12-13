import crypto from 'node:crypto';
import { Types, type ClientSession } from 'mongoose';
import {
  NOTIFICATION_DELIVERY_STATUSES,
  OUTBOX_EVENT_STATUSES,
  PUSH_PROVIDERS,
  type DevicePlatform,
  type NotificationDeliveryStatus,
  type OutboxEventStatus,
} from '@keram/constants';
import { AccountModel, type IAccountDocument } from '../auth/account.model.js';
import { DeviceTokenModel } from './device-token.model.js';
import { NotificationModel } from './notification.model.js';
import { NotificationOutboxModel } from './notification-outbox.model.js';
import { NotificationPreferenceModel } from './notification-preference.model.js';
import type {
  EnqueueNotificationOutboxInput,
  IDeviceTokenDocument,
  INotificationDocument,
  INotificationOutboxDocument,
  INotificationPreferenceDocument,
} from './notification.types.js';

function hashDeviceToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

function maskDeviceToken(token: string): string {
  const trimmed = token.trim();
  if (trimmed.length <= 8) return '****';
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 11000
  );
}

export class NotificationRepository {
  public async findAccountById(
    accountId: string
  ): Promise<IAccountDocument | null> {
    if (!Types.ObjectId.isValid(accountId)) return null;
    return AccountModel.findById(accountId)
      .select('_id accountType status')
      .lean<IAccountDocument>();
  }

  // --- Device Tokens ---

  public async upsertDeviceToken(input: {
    accountId: string;
    deviceToken: string;
    platform: DevicePlatform;
    deviceId?: string | null;
  }): Promise<IDeviceTokenDocument> {
    const accountObjId = new Types.ObjectId(input.accountId);
    const trimmedToken = input.deviceToken.trim();
    const tokenHash = hashDeviceToken(trimmedToken);
    const maskedToken = maskDeviceToken(trimmedToken);
    const normalizedDeviceId = input.deviceId?.trim() || null;
    const now = new Date();

    // 1. If the exact tokenHash already exists (same device or account switch), update & activate cleanly
    const byHash = await DeviceTokenModel.findOneAndUpdate(
      { tokenHash },
      {
        $set: {
          accountId: accountObjId,
          deviceToken: trimmedToken,
          maskedToken,
          platform: input.platform,
          provider: PUSH_PROVIDERS.FCM,
          ...(normalizedDeviceId ? { deviceId: normalizedDeviceId } : {}),
          isActive: true,
          lastSeenAt: now,
        },
      },
      { new: true }
    ).lean<IDeviceTokenDocument>();

    if (byHash) {
      return byHash;
    }

    // 2. If this account already has a registration for the same deviceId with an older token, replace cleanly
    if (normalizedDeviceId) {
      const byDevice = await DeviceTokenModel.findOneAndUpdate(
        { accountId: accountObjId, deviceId: normalizedDeviceId },
        {
          $set: {
            deviceToken: trimmedToken,
            tokenHash,
            maskedToken,
            platform: input.platform,
            provider: PUSH_PROVIDERS.FCM,
            isActive: true,
            lastSeenAt: now,
          },
        },
        { new: true }
      ).lean<IDeviceTokenDocument>();

      if (byDevice) {
        return byDevice;
      }
    }

    try {
      const [created] = await DeviceTokenModel.create([
        {
          accountId: accountObjId,
          deviceToken: trimmedToken,
          tokenHash,
          maskedToken,
          platform: input.platform,
          provider: PUSH_PROVIDERS.FCM,
          deviceId: normalizedDeviceId,
          isActive: true,
          lastSeenAt: now,
        },
      ]);
      return created.toObject();
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
      const concurrent = await DeviceTokenModel.findOneAndUpdate(
        { tokenHash },
        {
          $set: {
            accountId: accountObjId,
            deviceToken: trimmedToken,
            maskedToken,
            platform: input.platform,
            isActive: true,
            lastSeenAt: now,
          },
        },
        { new: true }
      ).lean<IDeviceTokenDocument>();
      if (!concurrent) throw err;
      return concurrent;
    }
  }

  public async listDevicesForAccount(
    accountId: string
  ): Promise<IDeviceTokenDocument[]> {
    return DeviceTokenModel.find({
      accountId: new Types.ObjectId(accountId),
      isActive: true,
    })
      .select('-deviceToken')
      .sort({ lastSeenAt: -1 })
      .lean<IDeviceTokenDocument[]>();
  }

  public async deactivateDeviceForAccount(
    deviceId: string,
    accountId: string
  ): Promise<{ found: boolean; deactivated: boolean }> {
    if (!Types.ObjectId.isValid(deviceId)) {
      return { found: false, deactivated: false };
    }
    const existing = await DeviceTokenModel.findOne({
      _id: new Types.ObjectId(deviceId),
      accountId: new Types.ObjectId(accountId),
    })
      .select('_id isActive')
      .lean<{ _id: Types.ObjectId; isActive: boolean }>();

    if (!existing) {
      return { found: false, deactivated: false };
    }

    if (!existing.isActive) {
      return { found: true, deactivated: false };
    }

    await DeviceTokenModel.updateOne(
      { _id: existing._id, accountId: new Types.ObjectId(accountId) },
      { $set: { isActive: false } }
    ).exec();

    return { found: true, deactivated: true };
  }

  public async findActiveTokensWithSecretForAccount(
    accountId: Types.ObjectId
  ): Promise<Array<{ _id: Types.ObjectId; deviceToken: string; platform: DevicePlatform }>> {
    const docs = await DeviceTokenModel.find({
      accountId,
      isActive: true,
    })
      .select('+deviceToken _id platform')
      .lean<Array<{ _id: Types.ObjectId; deviceToken: string; platform: DevicePlatform }>>();

    return docs.filter((d) => typeof d.deviceToken === 'string' && d.deviceToken.length > 0);
  }

  public async deactivateRawTokens(tokens: string[]): Promise<number> {
    if (tokens.length === 0) return 0;
    const hashes = tokens.map((t) => hashDeviceToken(t));
    const res = await DeviceTokenModel.updateMany(
      { tokenHash: { $in: hashes }, isActive: true },
      { $set: { isActive: false } }
    ).exec();
    return res.modifiedCount ?? 0;
  }

  // --- Notifications Inbox ---

  public async listNotificationsForAccount(
    accountId: string,
    options: { page: number; limit: number; unreadOnly?: boolean }
  ): Promise<{
    items: INotificationDocument[];
    total: number;
    unreadCount: number;
  }> {
    const recipientObjId = new Types.ObjectId(accountId);
    const filter: Record<string, unknown> = {
      recipientAccountId: recipientObjId,
    };
    if (options.unreadOnly === true) {
      filter.readAt = null;
    } else if (options.unreadOnly === false) {
      filter.readAt = { $ne: null };
    }

    const skip = (options.page - 1) * options.limit;
    const [items, total, unreadCount] = await Promise.all([
      NotificationModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(options.limit)
        .lean<INotificationDocument[]>(),
      NotificationModel.countDocuments(filter).exec(),
      NotificationModel.countDocuments({
        recipientAccountId: recipientObjId,
        readAt: null,
      }).exec(),
    ]);

    return { items, total, unreadCount };
  }

  public async countUnreadForAccount(accountId: string): Promise<number> {
    return NotificationModel.countDocuments({
      recipientAccountId: new Types.ObjectId(accountId),
      readAt: null,
    }).exec();
  }

  public async markNotificationRead(
    notificationId: string,
    accountId: string
  ): Promise<INotificationDocument | null> {
    if (!Types.ObjectId.isValid(notificationId)) return null;
    const filter = {
      _id: new Types.ObjectId(notificationId),
      recipientAccountId: new Types.ObjectId(accountId),
    };

    const existing = await NotificationModel.findOne(filter).lean<INotificationDocument>();
    if (!existing) return null;
    if (existing.readAt !== null) return existing;

    return NotificationModel.findOneAndUpdate(
      { ...filter, readAt: null },
      { $set: { readAt: new Date() } },
      { new: true }
    ).lean<INotificationDocument>();
  }

  public async markAllNotificationsRead(accountId: string): Promise<number> {
    const res = await NotificationModel.updateMany(
      {
        recipientAccountId: new Types.ObjectId(accountId),
        readAt: null,
      },
      { $set: { readAt: new Date() } }
    ).exec();
    return res.modifiedCount ?? 0;
  }

  public async deleteNotification(
    notificationId: string,
    accountId: string
  ): Promise<boolean> {
    if (!Types.ObjectId.isValid(notificationId)) return false;
    const deleted = await NotificationModel.findOneAndDelete({
      _id: new Types.ObjectId(notificationId),
      recipientAccountId: new Types.ObjectId(accountId),
    }).exec();
    return Boolean(deleted);
  }

  // --- Preferences ---

  public async getOrCreatePreferences(
    accountId: string
  ): Promise<INotificationPreferenceDocument> {
    const objId = new Types.ObjectId(accountId);
    const existing = await NotificationPreferenceModel.findOne({
      accountId: objId,
    }).lean<INotificationPreferenceDocument>();
    if (existing) return existing;

    try {
      const [created] = await NotificationPreferenceModel.create([
        {
          accountId: objId,
          bookingUpdates: true,
          paymentUpdates: true,
          socialActivity: true,
        },
      ]);
      return created.toObject();
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
      const raceDoc = await NotificationPreferenceModel.findOne({
        accountId: objId,
      }).lean<INotificationPreferenceDocument>();
      if (!raceDoc) throw err;
      return raceDoc;
    }
  }

  public async updatePreferences(
    accountId: string,
    updates: {
      bookingUpdates?: boolean;
      paymentUpdates?: boolean;
      socialActivity?: boolean;
    }
  ): Promise<INotificationPreferenceDocument> {
    const objId = new Types.ObjectId(accountId);
    return NotificationPreferenceModel.findOneAndUpdate(
      { accountId: objId },
      {
        $set: updates,
        $setOnInsert: { accountId: objId },
      },
      { upsert: true, new: true }
    ).lean<INotificationPreferenceDocument>();
  }

  // --- Transactional Outbox & Worker Persistence ---

  public async enqueueOutboxEvent(
    input: EnqueueNotificationOutboxInput,
    session?: ClientSession
  ): Promise<INotificationOutboxDocument | null> {
    const recipientObjId =
      typeof input.recipientAccountId === 'string'
        ? new Types.ObjectId(input.recipientAccountId)
        : input.recipientAccountId;
    const actorObjId = input.actorAccountId
      ? typeof input.actorAccountId === 'string'
        ? new Types.ObjectId(input.actorAccountId)
        : input.actorAccountId
      : null;

    // Never self-notify
    if (actorObjId && actorObjId.equals(recipientObjId)) {
      return null;
    }

    try {
      const [created] = await NotificationOutboxModel.create(
        [
          {
            dedupKey: input.dedupKey,
            recipientAccountId: recipientObjId,
            actorAccountId: actorObjId,
            notificationType: input.notificationType,
            category: input.category,
            isEssential: Boolean(input.isEssential),
            title: input.title,
            body: input.body,
            relatedResourceType: input.relatedResourceType,
            relatedResourceId: input.relatedResourceId,
            dataPayload: {
              type: input.notificationType,
              category: input.category,
              relatedResourceType: input.relatedResourceType,
              relatedResourceId: input.relatedResourceId,
              ...(input.bookingId ? { bookingId: input.bookingId } : {}),
            },
            status: OUTBOX_EVENT_STATUSES.PENDING,
            attempts: 0,
            deadLettered: false,
            nextAttemptAt: new Date(),
            lockedAt: null,
            lastErrorCode: null,
            notificationId: null,
          },
        ],
        { session }
      );
      return created.toObject();
    } catch (err) {
      if (isDuplicateKeyError(err)) {
        return null;
      }
      throw err;
    }
  }

  public async claimOutboxEvent(
    now: Date,
    staleLockBefore: Date
  ): Promise<INotificationOutboxDocument | null> {
    return NotificationOutboxModel.findOneAndUpdate(
      {
        $or: [
          {
            deadLettered: false,
            status: {
              $in: [OUTBOX_EVENT_STATUSES.PENDING, OUTBOX_EVENT_STATUSES.FAILED],
            },
            nextAttemptAt: { $lte: now },
          },
          {
            // Crash recovery: reclaim PROCESSING locks older than 5 minutes
            status: OUTBOX_EVENT_STATUSES.PROCESSING,
            lockedAt: { $lte: staleLockBefore },
            deadLettered: false,
          },
        ],
      },
      {
        $set: {
          status: OUTBOX_EVENT_STATUSES.PROCESSING,
          lockedAt: now,
        },
        $inc: { attempts: 1 },
      },
      {
        new: true,
        sort: { nextAttemptAt: 1, createdAt: 1 },
      }
    ).lean<INotificationOutboxDocument>();
  }

  public async ensurePersistedNotification(
    outbox: INotificationOutboxDocument
  ): Promise<INotificationDocument> {
    const existing = await NotificationModel.findOne({
      recipientAccountId: outbox.recipientAccountId,
      dedupKey: outbox.dedupKey,
    }).lean<INotificationDocument>();

    if (existing) {
      return existing;
    }

    try {
      const [created] = await NotificationModel.create([
        {
          recipientAccountId: outbox.recipientAccountId,
          notificationType: outbox.notificationType,
          category: outbox.category,
          title: outbox.title,
          body: outbox.body,
          dataPayload: outbox.dataPayload,
          relatedResourceType: outbox.relatedResourceType,
          relatedResourceId: outbox.relatedResourceId,
          dedupKey: outbox.dedupKey,
          readAt: null,
          deliveryStatus: NOTIFICATION_DELIVERY_STATUSES.PENDING,
          deliveredAt: null,
          failureCode: null,
        },
      ]);
      return created.toObject();
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
      const raceDoc = await NotificationModel.findOne({
        recipientAccountId: outbox.recipientAccountId,
        dedupKey: outbox.dedupKey,
      }).lean<INotificationDocument>();
      if (!raceDoc) throw err;
      return raceDoc;
    }
  }

  public async updateNotificationDeliveryStatus(
    notificationId: Types.ObjectId,
    input: {
      deliveryStatus: NotificationDeliveryStatus;
      deliveredAt?: Date | null;
      failureCode?: string | null;
    }
  ): Promise<void> {
    await NotificationModel.updateOne(
      { _id: notificationId },
      {
        $set: {
          deliveryStatus: input.deliveryStatus,
          ...(input.deliveredAt !== undefined ? { deliveredAt: input.deliveredAt } : {}),
          failureCode: input.failureCode ?? null,
        },
      }
    ).exec();
  }

  public async updateOutboxState(
    outboxId: Types.ObjectId,
    input: {
      status: OutboxEventStatus;
      notificationId?: Types.ObjectId | null;
      nextAttemptAt?: Date;
      lastErrorCode?: string | null;
      deadLettered?: boolean;
    }
  ): Promise<void> {
    await NotificationOutboxModel.updateOne(
      { _id: outboxId },
      {
        $set: {
          status: input.status,
          lockedAt: null,
          ...(input.notificationId !== undefined
            ? { notificationId: input.notificationId }
            : {}),
          ...(input.nextAttemptAt !== undefined
            ? { nextAttemptAt: input.nextAttemptAt }
            : {}),
          ...(input.deadLettered !== undefined
            ? { deadLettered: input.deadLettered }
            : {}),
          lastErrorCode: input.lastErrorCode ?? null,
        },
      }
    ).exec();
  }
}

export const notificationRepository = new NotificationRepository();
