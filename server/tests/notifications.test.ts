/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { Types } from 'mongoose';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  DEVICE_PLATFORMS,
  MAX_NOTIFICATION_DELIVERY_ATTEMPTS,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_DELIVERY_STATUSES,
  NOTIFICATION_RESOURCE_TYPES,
  NOTIFICATION_TYPES,
  OUTBOX_EVENT_STATUSES,
  POST_STATUSES,
  POST_VISIBILITIES,
  PUSH_PROVIDERS,
} from '@keram/constants';
import { AuditLogRepository } from '../src/modules/audit/audit-log.repository.js';
import { AuditLogService } from '../src/modules/audit/audit-log.service.js';
import type { CreateAuditLogDTO, IAuditLogDocument } from '../src/modules/audit/audit-log.types.js';
import {
  computeBackoffDelayMs,
  NotificationDeliveryWorker,
} from '../src/modules/notifications/notification-delivery.worker.js';
import { NotificationRepository } from '../src/modules/notifications/notification.repository.js';
import { NotificationService } from '../src/modules/notifications/notification.service.js';
import {
  ListNotificationsQuerySchema,
  RegisterDeviceSchema,
  UpdateNotificationPreferencesSchema,
} from '../src/modules/notifications/notification.validation.js';
import { FirebaseNotificationProvider } from '../src/modules/notifications/providers/firebase.provider.js';
import { FollowRepository } from '../src/modules/users/follow.repository.js';
import { FollowService } from '../src/modules/users/follow.service.js';
import { PostEngagementRepository } from '../src/modules/posts/post-engagement.repository.js';
import { PostEngagementService } from '../src/modules/posts/post-engagement.service.js';
import { ForbiddenError, NotFoundError } from '../src/shared/errors/index.js';
import type {
  EnqueueNotificationOutboxInput,
  IDeviceTokenDocument,
  INotificationDocument,
  INotificationOutboxDocument,
  INotificationPreferenceDocument,
} from '../src/modules/notifications/notification.types.js';

function cloneObj<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return new Date(value.getTime()) as unknown as T;
  if (value instanceof Types.ObjectId) return new Types.ObjectId(value.toString()) as unknown as T;
  if (Array.isArray(value)) return value.map((item) => cloneObj(item)) as unknown as T;
  const copy: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    copy[k] = cloneObj(v);
  }
  return copy as T;
}

function sha256(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

describe('Day 26: Push Notifications, Device Tokens, Outbox Delivery & Preferences Suite', () => {
  let accounts: Map<string, any>;
  let devicesStore: Map<string, IDeviceTokenDocument>;
  let notificationsStore: Map<string, INotificationDocument>;
  let outboxStore: Map<string, INotificationOutboxDocument>;
  let prefsStore: Map<string, INotificationPreferenceDocument>;
  let auditLogs: any[];

  const tourist1Id = new Types.ObjectId().toString();
  const tourist2Id = new Types.ObjectId().toString();
  const suspendedTouristId = new Types.ObjectId().toString();
  const businessId = new Types.ObjectId().toString();

  let mockFcmResponseMode: 'SUCCESS' | 'INVALID_FIRST_TOKEN' | 'TRANSIENT_FAILURE';
  let mockFcmCalls: any[];

  let repo: NotificationRepository;
  let provider: FirebaseNotificationProvider;
  let worker: NotificationDeliveryWorker;
  let service: NotificationService;

  beforeEach(() => {
    accounts = new Map();
    devicesStore = new Map();
    notificationsStore = new Map();
    outboxStore = new Map();
    prefsStore = new Map();
    auditLogs = [];
    mockFcmResponseMode = 'SUCCESS';
    mockFcmCalls = [];

    accounts.set(tourist1Id, {
      _id: new Types.ObjectId(tourist1Id),
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    accounts.set(tourist2Id, {
      _id: new Types.ObjectId(tourist2Id),
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    accounts.set(suspendedTouristId, {
      _id: new Types.ObjectId(suspendedTouristId),
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.SUSPENDED,
    });
    accounts.set(businessId, {
      _id: new Types.ObjectId(businessId),
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });

    repo = new NotificationRepository();

    repo.findAccountById = async (id) => cloneObj(accounts.get(id) ?? null);

    repo.upsertDeviceToken = async (input) => {
      const tokenHash = sha256(input.deviceToken.trim());
      const masked = `${input.deviceToken.trim().slice(0, 4)}...${input.deviceToken.trim().slice(-4)}`;
      const now = new Date();

      for (const dev of devicesStore.values()) {
        if (dev.tokenHash === tokenHash) {
          dev.accountId = new Types.ObjectId(input.accountId);
          dev.deviceToken = input.deviceToken.trim();
          dev.maskedToken = masked;
          dev.platform = input.platform;
          if (input.deviceId) dev.deviceId = input.deviceId;
          dev.isActive = true;
          dev.lastSeenAt = now;
          dev.updatedAt = now;
          return cloneObj(dev);
        }
      }

      if (input.deviceId) {
        for (const dev of devicesStore.values()) {
          if (
            dev.accountId.toString() === input.accountId &&
            dev.deviceId === input.deviceId
          ) {
            dev.deviceToken = input.deviceToken.trim();
            dev.tokenHash = tokenHash;
            dev.maskedToken = masked;
            dev.platform = input.platform;
            dev.isActive = true;
            dev.lastSeenAt = now;
            dev.updatedAt = now;
            return cloneObj(dev);
          }
        }
      }

      const created: IDeviceTokenDocument = {
        _id: new Types.ObjectId(),
        accountId: new Types.ObjectId(input.accountId),
        deviceToken: input.deviceToken.trim(),
        tokenHash,
        maskedToken: masked,
        platform: input.platform,
        provider: PUSH_PROVIDERS.FCM,
        deviceId: input.deviceId ?? null,
        isActive: true,
        lastSeenAt: now,
        createdAt: now,
        updatedAt: now,
      };
      devicesStore.set(created._id.toString(), created);
      return cloneObj(created);
    };

    repo.listDevicesForAccount = async (accountId) =>
      Array.from(devicesStore.values())
        .filter((d) => d.accountId.toString() === accountId && d.isActive)
        .map((d) => {
          const copy = cloneObj(d);
          delete copy.deviceToken;
          return copy;
        });

    repo.deactivateDeviceForAccount = async (deviceId, accountId) => {
      const dev = devicesStore.get(deviceId);
      if (!dev || dev.accountId.toString() !== accountId) {
        return { found: false, deactivated: false };
      }
      if (!dev.isActive) return { found: true, deactivated: false };
      dev.isActive = false;
      return { found: true, deactivated: true };
    };

    repo.findActiveTokensWithSecretForAccount = async (accountObjId) =>
      Array.from(devicesStore.values())
        .filter(
          (d) =>
            d.accountId.toString() === accountObjId.toString() &&
            d.isActive &&
            typeof d.deviceToken === 'string'
        )
        .map((d) => ({
          _id: d._id,
          deviceToken: d.deviceToken!,
          platform: d.platform,
        }));

    repo.deactivateRawTokens = async (tokens) => {
      const hashes = new Set(tokens.map((t) => sha256(t)));
      let count = 0;
      for (const dev of devicesStore.values()) {
        if (hashes.has(dev.tokenHash) && dev.isActive) {
          dev.isActive = false;
          count += 1;
        }
      }
      return count;
    };

    repo.listNotificationsForAccount = async (accountId, options) => {
      const all = Array.from(notificationsStore.values())
        .filter((n) => n.recipientAccountId.toString() === accountId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

      const unreadCount = all.filter((n) => n.readAt === null).length;
      const filtered =
        options.unreadOnly === true
          ? all.filter((n) => n.readAt === null)
          : options.unreadOnly === false
            ? all.filter((n) => n.readAt !== null)
            : all;

      const skip = (options.page - 1) * options.limit;
      return {
        items: filtered.slice(skip, skip + options.limit).map(cloneObj),
        total: filtered.length,
        unreadCount,
      };
    };

    repo.countUnreadForAccount = async (accountId) =>
      Array.from(notificationsStore.values()).filter(
        (n) => n.recipientAccountId.toString() === accountId && n.readAt === null
      ).length;

    repo.markNotificationRead = async (notifId, accountId) => {
      const n = notificationsStore.get(notifId);
      if (!n || n.recipientAccountId.toString() !== accountId) return null;
      if (n.readAt === null) n.readAt = new Date();
      return cloneObj(n);
    };

    repo.markAllNotificationsRead = async (accountId) => {
      let modified = 0;
      for (const n of notificationsStore.values()) {
        if (n.recipientAccountId.toString() === accountId && n.readAt === null) {
          n.readAt = new Date();
          modified += 1;
        }
      }
      return modified;
    };

    repo.deleteNotification = async (notifId, accountId) => {
      const n = notificationsStore.get(notifId);
      if (!n || n.recipientAccountId.toString() !== accountId) return false;
      notificationsStore.delete(notifId);
      return true;
    };

    repo.getOrCreatePreferences = async (accountId) => {
      const existing = prefsStore.get(accountId);
      if (existing) return cloneObj(existing);
      const now = new Date();
      const created: INotificationPreferenceDocument = {
        _id: new Types.ObjectId(),
        accountId: new Types.ObjectId(accountId),
        bookingUpdates: true,
        paymentUpdates: true,
        socialActivity: true,
        createdAt: now,
        updatedAt: now,
      };
      prefsStore.set(accountId, created);
      return cloneObj(created);
    };

    repo.updatePreferences = async (accountId, updates) => {
      const pref = await repo.getOrCreatePreferences(accountId);
      const stored = prefsStore.get(accountId)!;
      if (updates.bookingUpdates !== undefined) stored.bookingUpdates = updates.bookingUpdates;
      if (updates.paymentUpdates !== undefined) stored.paymentUpdates = updates.paymentUpdates;
      if (updates.socialActivity !== undefined) stored.socialActivity = updates.socialActivity;
      stored.updatedAt = new Date();
      void pref;
      return cloneObj(stored);
    };

    repo.enqueueOutboxEvent = async (input: EnqueueNotificationOutboxInput) => {
      const recipientId = input.recipientAccountId.toString();
      const actorId = input.actorAccountId ? input.actorAccountId.toString() : null;
      if (actorId && actorId === recipientId) return null;

      for (const existing of outboxStore.values()) {
        if (existing.dedupKey === input.dedupKey) return null;
      }

      const now = new Date();
      const created: INotificationOutboxDocument = {
        _id: new Types.ObjectId(),
        dedupKey: input.dedupKey,
        recipientAccountId: new Types.ObjectId(recipientId),
        actorAccountId: actorId ? new Types.ObjectId(actorId) : null,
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
        maxAttempts: MAX_NOTIFICATION_DELIVERY_ATTEMPTS,
        deadLettered: false,
        nextAttemptAt: now,
        lockedAt: null,
        lastErrorCode: null,
        notificationId: null,
        createdAt: now,
        updatedAt: now,
      };
      outboxStore.set(created._id.toString(), created);
      return cloneObj(created);
    };

    repo.claimOutboxEvent = async (now, staleLockBefore) => {
      const eligible = Array.from(outboxStore.values())
        .filter(
          (o) =>
            o.attempts < o.maxAttempts &&
            (((o.status === OUTBOX_EVENT_STATUSES.PENDING ||
              o.status === OUTBOX_EVENT_STATUSES.FAILED) &&
              o.nextAttemptAt.getTime() <= now.getTime()) ||
              (o.status === OUTBOX_EVENT_STATUSES.PROCESSING &&
                o.lockedAt !== null &&
                o.lockedAt.getTime() <= staleLockBefore.getTime()))
        )
        .sort((a, b) => a.nextAttemptAt.getTime() - b.nextAttemptAt.getTime());

      const next = eligible[0];
      if (!next) return null;
      next.status = OUTBOX_EVENT_STATUSES.PROCESSING;
      next.lockedAt = now;
      next.attempts += 1;
      return cloneObj(next);
    };

    repo.ensurePersistedNotification = async (outbox) => {
      for (const n of notificationsStore.values()) {
        if (
          n.recipientAccountId.toString() === outbox.recipientAccountId.toString() &&
          n.dedupKey === outbox.dedupKey
        ) {
          return cloneObj(n);
        }
      }
      const now = new Date();
      const created: INotificationDocument = {
        _id: new Types.ObjectId(),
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
        createdAt: now,
        updatedAt: now,
      };
      notificationsStore.set(created._id.toString(), created);
      return cloneObj(created);
    };

    repo.updateNotificationDeliveryStatus = async (notifId, input) => {
      const n = notificationsStore.get(notifId.toString());
      if (!n) return;
      n.deliveryStatus = input.deliveryStatus;
      if (input.deliveredAt !== undefined) n.deliveredAt = input.deliveredAt;
      n.failureCode = input.failureCode ?? null;
    };

    repo.updateOutboxState = async (outboxId, input) => {
      const o = outboxStore.get(outboxId.toString());
      if (!o) return;
      o.status = input.status;
      o.lockedAt = null;
      if (input.notificationId !== undefined) o.notificationId = input.notificationId;
      if (input.nextAttemptAt !== undefined) o.nextAttemptAt = input.nextAttemptAt;
      o.lastErrorCode = input.lastErrorCode ?? null;
    };

    provider = new FirebaseNotificationProvider({
      messagingClient: {
        sendEachForMulticast: async (msg) => {
          mockFcmCalls.push(msg);
          if (mockFcmResponseMode === 'TRANSIENT_FAILURE') {
            return {
              successCount: 0,
              failureCount: msg.tokens.length,
              responses: msg.tokens.map(() => ({
                success: false,
                error: { code: 'messaging/internal-error', message: 'Temporary FCM outage' },
              })),
            };
          }
          if (mockFcmResponseMode === 'INVALID_FIRST_TOKEN') {
            const responses = msg.tokens.map((_, idx) =>
              idx === 0
                ? {
                    success: false,
                    error: {
                      code: 'messaging/registration-token-not-registered',
                      message: 'Token expired',
                    },
                  }
                : { success: true }
            );
            const okCount = responses.filter((r) => r.success).length;
            return {
              successCount: okCount,
              failureCount: msg.tokens.length - okCount,
              responses,
            };
          }
          return {
            successCount: msg.tokens.length,
            failureCount: 0,
            responses: msg.tokens.map(() => ({ success: true })),
          };
        },
      },
    });

    const fakeAuditRepo = {
      createLog: async (dto: CreateAuditLogDTO): Promise<IAuditLogDocument> => {
        const entry = { _id: new Types.ObjectId(), ...dto, createdAt: new Date() };
        auditLogs.push(entry);
        return entry as unknown as IAuditLogDocument;
      },
    } as unknown as AuditLogRepository;

    worker = new NotificationDeliveryWorker(repo, provider);
    service = new NotificationService(repo, new AuditLogService(fakeAuditRepo), worker, {
      allowWithoutDb: true,
    });
  });

  describe('Device Registration & Token Security', () => {
    it('registers device cleanly, deduplicates duplicate token, supports token rotation on same deviceId, and masks full token', async () => {
      const rawToken1 = 'fcm_token_device_one_alpha_1234567890';
      const first = await service.registerDevice(tourist1Id, {
        deviceToken: rawToken1,
        platform: DEVICE_PLATFORMS.ANDROID,
        deviceId: 'pixel-8-pro',
      });

      assert.equal(first.platform, DEVICE_PLATFORMS.ANDROID);
      assert.equal(first.maskedToken, 'fcm_...7890');
      assert.equal((first as any).deviceToken, undefined);

      // Duplicate registration updates same record without duplicating
      const dup = await service.registerDevice(tourist1Id, {
        deviceToken: rawToken1,
        platform: DEVICE_PLATFORMS.ANDROID,
        deviceId: 'pixel-8-pro',
      });
      assert.equal(dup.id, first.id);
      assert.equal(devicesStore.size, 1);

      // Token refresh on same deviceId replaces token without creating a duplicate active entry
      const refreshed = await service.registerDevice(tourist1Id, {
        deviceToken: 'fcm_token_device_one_rotated_99998888',
        platform: DEVICE_PLATFORMS.ANDROID,
        deviceId: 'pixel-8-pro',
      });
      assert.equal(refreshed.id, first.id);
      assert.equal(refreshed.maskedToken, 'fcm_...8888');
      assert.equal(devicesStore.size, 1);

      // Second distinct device for same account supported cleanly
      const second = await service.registerDevice(tourist1Id, {
        deviceToken: 'fcm_token_ipad_two_beta_44445555',
        platform: DEVICE_PLATFORMS.IOS,
        deviceId: 'ipad-air',
      });
      assert.equal(devicesStore.size, 2);

      const list = await service.listRegisteredDevices(tourist1Id);
      assert.equal(list.length, 2);
      assert.equal(list.every((d) => (d as any).deviceToken === undefined), true);

      // Unregistering one device preserves sibling device
      await service.unregisterDevice(tourist1Id, first.id);
      const afterDelete = await service.listRegisteredDevices(tourist1Id);
      assert.equal(afterDelete.length, 1);
      assert.equal(afterDelete[0].id, second.id);
    });

    it('rejects non-tourist/suspended accounts, cross-account unregister (404), and spoofed Zod fields', async () => {
      const reg = await service.registerDevice(tourist1Id, {
        deviceToken: 'fcm_token_owner_tourist_1234567890',
        platform: DEVICE_PLATFORMS.ANDROID,
      });

      await assert.rejects(
        () => service.unregisterDevice(tourist2Id, reg.id),
        (err: unknown) => err instanceof NotFoundError
      );
      await assert.rejects(
        () =>
          service.registerDevice(businessId, {
            deviceToken: 'fcm_token_business_denied_1234567890',
            platform: DEVICE_PLATFORMS.ANDROID,
          }),
        (err: unknown) => err instanceof ForbiddenError
      );
      await assert.rejects(
        () =>
          service.registerDevice(suspendedTouristId, {
            deviceToken: 'fcm_token_suspended_1234567890',
            platform: DEVICE_PLATFORMS.ANDROID,
          }),
        (err: unknown) => err instanceof ForbiddenError
      );

      assert.equal(
        RegisterDeviceSchema.safeParse({
          deviceToken: 'short',
          platform: 'ANDROID',
        }).success,
        false
      );
      assert.equal(
        RegisterDeviceSchema.safeParse({
          deviceToken: 'fcm_valid_length_token_1234567890',
          platform: 'ANDROID',
          accountId: tourist1Id,
        }).success,
        false
      );
      assert.ok(auditLogs.some((l) => l.action === 'DEVICE_REGISTERED'));
    });
  });

  describe('Notification Inbox, Preferences & BOLA Concealment', () => {
    it('supports newest-first pagination, unread count, mark read, mark all read, delete, and 404 concealment', async () => {
      await service.registerDevice(tourist1Id, {
        deviceToken: 'fcm_inbox_test_token_1234567890',
        platform: DEVICE_PLATFORMS.ANDROID,
      });

      for (let i = 1; i <= 3; i++) {
        await service.enqueueOutboxEvent({
          dedupKey: `inbox_test_${i}`,
          recipientAccountId: tourist1Id,
          notificationType: NOTIFICATION_TYPES.BOOKING_CONFIRMED,
          category: NOTIFICATION_CATEGORIES.BOOKING,
          title: `Booking #${i}`,
          body: `Stay ${i} confirmed`,
          relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
          relatedResourceId: new Types.ObjectId().toString(),
        });
      }
      await worker.processBatch({ batchSize: 10 });

      const page1 = await service.listNotifications(tourist1Id, { page: 1, limit: 2 });
      assert.equal(page1.items.length, 2);
      assert.equal(page1.unreadCount, 3);
      assert.equal(page1.pagination.hasNextPage, true);

      const page2 = await service.listNotifications(tourist1Id, { page: 2, limit: 2 });
      assert.equal(page2.items.length, 1);

      const firstId = page1.items[0].id;
      await assert.rejects(
        () => service.markAsRead(tourist2Id, firstId),
        (err: unknown) => err instanceof NotFoundError
      );
      await assert.rejects(
        () => service.deleteNotification(tourist2Id, firstId),
        (err: unknown) => err instanceof NotFoundError
      );

      const marked = await service.markAsRead(tourist1Id, firstId);
      assert.ok(marked.readAt);
      assert.equal((await service.getUnreadCount(tourist1Id)).unreadCount, 2);

      const markAll = await service.markAllAsRead(tourist1Id);
      assert.equal(markAll.updatedCount, 2);
      assert.equal((await service.getUnreadCount(tourist1Id)).unreadCount, 0);

      await service.deleteNotification(tourist1Id, firstId);
      const afterDelete = await service.listNotifications(tourist1Id, { page: 1, limit: 10 });
      assert.equal(afterDelete.items.length, 2);

      assert.equal(ListNotificationsQuerySchema.safeParse({ page: -1 }).success, false);
      assert.equal(UpdateNotificationPreferencesSchema.safeParse({}).success, false);
    });
  });

  describe('Reliable Delivery, Exponential Backoff, Crash Recovery & Social Events', () => {
    it('persists notification before provider error, retries with bounded exponential backoff, and deactivates invalid tokens', async () => {
      await service.registerDevice(tourist1Id, {
        deviceToken: 'fcm_invalid_old_token_111122223333',
        platform: DEVICE_PLATFORMS.ANDROID,
        deviceId: 'old-phone',
      });
      await service.registerDevice(tourist1Id, {
        deviceToken: 'fcm_healthy_new_token_444455556666',
        platform: DEVICE_PLATFORMS.IOS,
        deviceId: 'new-iphone',
      });

      await service.enqueueOutboxEvent({
        dedupKey: 'retry_test_001',
        recipientAccountId: tourist1Id,
        notificationType: NOTIFICATION_TYPES.PAYMENT_CAPTURED,
        category: NOTIFICATION_CATEGORIES.PAYMENT,
        title: 'Payment Captured',
        body: 'Payment captured',
        relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
        relatedResourceId: new Types.ObjectId().toString(),
      });

      // Duplicate enqueue ignored strictly by dedupKey
      const dupEnqueued = await service.enqueueOutboxEvent({
        dedupKey: 'retry_test_001',
        recipientAccountId: tourist1Id,
        notificationType: NOTIFICATION_TYPES.PAYMENT_CAPTURED,
        category: NOTIFICATION_CATEGORIES.PAYMENT,
        title: 'Payment Captured',
        body: 'Payment captured',
        relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
        relatedResourceId: new Types.ObjectId().toString(),
      });
      assert.equal(dupEnqueued, false);
      assert.equal(outboxStore.size, 1);

      // Attempt 1: temporary FCM outage
      mockFcmResponseMode = 'TRANSIENT_FAILURE';
      const t0 = new Date();
      const firstRun = await worker.processBatch({ batchSize: 10, now: t0 });
      assert.equal(firstRun.retriedCount, 1);
      // Notification STILL persisted despite Firebase failure
      assert.equal(notificationsStore.size, 1);
      const outboxEntry = Array.from(outboxStore.values())[0];
      assert.equal(outboxEntry.status, OUTBOX_EVENT_STATUSES.FAILED);
      assert.equal(outboxEntry.attempts, 1);
      assert.equal(
        outboxEntry.nextAttemptAt.getTime() - t0.getTime(),
        computeBackoffDelayMs(1)
      );

      // Immediate run before backoff elapses claims 0 items
      assert.equal((await worker.processBatch({ now: new Date(t0.getTime() + 5000) })).claimedCount, 0);

      // Attempt 2 after backoff: token #1 invalid/unregistered, token #2 succeeds
      mockFcmResponseMode = 'INVALID_FIRST_TOKEN';
      const secondRun = await worker.processBatch({
        now: new Date(t0.getTime() + computeBackoffDelayMs(1) + 1000),
      });
      assert.equal(secondRun.partialCount, 1);
      assert.equal(secondRun.deactivatedTokenCount, 1);

      const remainingDevices = await service.listRegisteredDevices(tourist1Id);
      assert.equal(remainingDevices.length, 1);
      assert.equal(remainingDevices[0].deviceId, 'new-iphone');

      // Crash recovery test: stale PROCESSING lock (>5m) gets reclaimed cleanly
      await service.enqueueOutboxEvent({
        dedupKey: 'crash_recovery_001',
        recipientAccountId: tourist1Id,
        notificationType: NOTIFICATION_TYPES.BOOKING_CONFIRMED,
        category: NOTIFICATION_CATEGORIES.BOOKING,
        title: 'Stay Confirmed',
        body: 'Confirmed',
        relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
        relatedResourceId: new Types.ObjectId().toString(),
      });
      const crashOutbox = Array.from(outboxStore.values()).find(
        (o) => o.dedupKey === 'crash_recovery_001'
      )!;
      crashOutbox.status = OUTBOX_EVENT_STATUSES.PROCESSING;
      crashOutbox.lockedAt = new Date(t0.getTime() - 6 * 60 * 1000);

      mockFcmResponseMode = 'SUCCESS';
      const recoveredRun = await worker.processBatch({ now: t0 });
      assert.equal(recoveredRun.sentCount, 1);
    });

    it('suppresses opted-out optional notifications while ALWAYS delivering essential reconciliation alerts', async () => {
      await service.registerDevice(tourist1Id, {
        deviceToken: 'fcm_pref_test_token_123456789012',
        platform: DEVICE_PLATFORMS.ANDROID,
      });

      await service.updatePreferences(tourist1Id, {
        socialActivity: false,
        paymentUpdates: false,
      });

      await service.enqueueOutboxEvent({
        dedupKey: 'pref_social_001',
        recipientAccountId: tourist1Id,
        notificationType: NOTIFICATION_TYPES.SOCIAL_NEW_FOLLOWER,
        category: NOTIFICATION_CATEGORIES.SOCIAL,
        title: 'New Follower',
        body: 'Followed you',
        relatedResourceType: NOTIFICATION_RESOURCE_TYPES.PROFILE,
        relatedResourceId: tourist2Id,
      });

      await service.enqueueOutboxEvent({
        dedupKey: 'pref_essential_reconcile_001',
        recipientAccountId: tourist1Id,
        notificationType: NOTIFICATION_TYPES.PAYMENT_RECONCILIATION_REQUIRED,
        category: NOTIFICATION_CATEGORIES.SECURITY,
        isEssential: true,
        title: 'Payment Reconciliation Required',
        body: 'Action required on late payment',
        relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
        relatedResourceId: new Types.ObjectId().toString(),
      });

      const batch = await worker.processBatch();
      assert.equal(batch.skippedCount, 1);
      assert.equal(batch.sentCount, 1);
      assert.equal(mockFcmCalls.length, 1);
    });

    it('integrates follow, like, and comment services without notifying self-actions', async () => {
      const postId = new Types.ObjectId().toString();
      const postAuthorId = new Types.ObjectId(tourist1Id);

      const fakeFollowRepo = {
        followUser: async () => ({ targetFollowersCount: 1, myFollowingCount: 1 }),
      } as unknown as FollowRepository;
      const fakeAccModel = {
        findById: () => ({
          exec: async () => ({
            _id: new Types.ObjectId(tourist1Id),
            accountType: ACCOUNT_TYPES.TOURIST,
            status: ACCOUNT_STATUSES.ACTIVE,
          }),
        }),
      } as any;

      const followSvc = new FollowService(fakeFollowRepo, fakeAccModel, service);
      await followSvc.followUser(tourist2Id, tourist1Id);
      // Duplicate follow attempt deduplicated cleanly
      await followSvc.followUser(tourist2Id, tourist1Id);

      const fakePostModel = {
        findById: () => ({
          exec: async () => ({
            _id: new Types.ObjectId(postId),
            authorId: postAuthorId,
            status: POST_STATUSES.PUBLISHED,
            visibility: POST_VISIBILITIES.PUBLIC,
            deletedAt: null,
          }),
        }),
      } as any;
      const fakeEngagementRepo = {
        addLike: async () => ({ like: {} as any, likesCount: 1 }),
        createComment: async () => ({ _id: new Types.ObjectId(), content: 'Great!' }) as any,
      } as unknown as PostEngagementRepository;

      const engSvc = new PostEngagementService(fakeEngagementRepo, fakePostModel, service);
      // Self-like and self-comment MUST NOT create outbox events
      await engSvc.likePost(tourist1Id, postId);
      await engSvc.createComment(tourist1Id, postId, 'Self note');
      assert.equal(outboxStore.size, 1); // Only the follow event so far

      // Another tourist likes and comments -> outbox events created!
      await engSvc.likePost(tourist2Id, postId);
      await engSvc.createComment(tourist2Id, postId, 'Amazing photo!');
      assert.equal(outboxStore.size, 3);
    });
  });
});
