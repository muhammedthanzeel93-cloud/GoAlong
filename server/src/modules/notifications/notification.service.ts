import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  type DevicePlatform,
} from '@keram/constants';
import type {
  DeviceRegistrationDTO,
  NotificationItemDTO,
  NotificationPreferencesDTO,
  PaginatedNotificationsResponseDTO,
} from '@keram/shared-types';
import mongoose, { type ClientSession } from 'mongoose';
import { ForbiddenError, NotFoundError } from '../../shared/errors/index.js';
import {
  AuditLogService,
  auditLogService as defaultAuditService,
} from '../audit/audit-log.service.js';
import {
  notificationDeliveryWorker as defaultDeliveryWorker,
  NotificationDeliveryWorker,
} from './notification-delivery.worker.js';
import {
  notificationRepository as defaultNotificationRepo,
  NotificationRepository,
} from './notification.repository.js';
import type {
  EnqueueNotificationOutboxInput,
  IDeviceTokenDocument,
  INotificationDocument,
  INotificationPreferenceDocument,
  NotificationRequestMeta,
} from './notification.types.js';

function toDeviceDTO(doc: IDeviceTokenDocument): DeviceRegistrationDTO {
  return {
    id: doc._id.toString(),
    platform: doc.platform,
    provider: doc.provider,
    deviceId: doc.deviceId ?? null,
    maskedToken: doc.maskedToken,
    isActive: doc.isActive,
    lastSeenAt: doc.lastSeenAt.toISOString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toNotificationDTO(doc: INotificationDocument): NotificationItemDTO {
  return {
    id: doc._id.toString(),
    notificationType: doc.notificationType,
    category: doc.category,
    title: doc.title,
    body: doc.body,
    dataPayload: doc.dataPayload,
    relatedResourceType: doc.relatedResourceType,
    relatedResourceId: doc.relatedResourceId,
    readAt: doc.readAt ? doc.readAt.toISOString() : null,
    deliveryStatus: doc.deliveryStatus,
    deliveredAt: doc.deliveredAt ? doc.deliveredAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toPreferencesDTO(
  doc: INotificationPreferenceDocument
): NotificationPreferencesDTO {
  return {
    bookingUpdates: doc.bookingUpdates,
    paymentUpdates: doc.paymentUpdates,
    socialActivity: doc.socialActivity,
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export class NotificationService {
  private readonly allowWithoutDb: boolean;
  private readonly disableAutoDispatch: boolean;

  constructor(
    private readonly repository: NotificationRepository = defaultNotificationRepo,
    private readonly auditService: AuditLogService = defaultAuditService,
    private readonly deliveryWorker: NotificationDeliveryWorker = defaultDeliveryWorker,
    options: { allowWithoutDb?: boolean; disableAutoDispatch?: boolean } = {}
  ) {
    this.allowWithoutDb = Boolean(options.allowWithoutDb);
    this.disableAutoDispatch = Boolean(options.disableAutoDispatch);
  }

  private async ensureActiveTourist(accountId: string): Promise<void> {
    const account = await this.repository.findAccountById(accountId);
    if (!account) {
      throw new NotFoundError('Account not found');
    }
    if (account.status !== ACCOUNT_STATUSES.ACTIVE) {
      throw new ForbiddenError('Your account is not active');
    }
    if (account.accountType !== ACCOUNT_TYPES.TOURIST) {
      throw new ForbiddenError('Only tourist accounts can manage mobile notifications');
    }
  }

  // --- Device Registration ---

  public async registerDevice(
    accountId: string,
    input: { deviceToken: string; platform: DevicePlatform; deviceId?: string | null },
    meta: NotificationRequestMeta = {}
  ): Promise<DeviceRegistrationDTO> {
    await this.ensureActiveTourist(accountId);

    const device = await this.repository.upsertDeviceToken({
      accountId,
      deviceToken: input.deviceToken,
      platform: input.platform,
      deviceId: input.deviceId ?? null,
    });

    await this.auditService.createLog({
      adminAccountId: accountId,
      targetAccountId: accountId,
      targetEntity: 'DEVICE_TOKEN',
      targetId: device._id,
      action: 'DEVICE_REGISTERED',
      reason: `Registered ${device.platform} push device (${device.maskedToken})`,
      metadata: {
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        platform: device.platform,
        maskedToken: device.maskedToken,
      },
    });

    return toDeviceDTO(device);
  }

  public async listRegisteredDevices(
    accountId: string
  ): Promise<DeviceRegistrationDTO[]> {
    await this.ensureActiveTourist(accountId);
    const docs = await this.repository.listDevicesForAccount(accountId);
    return docs.map(toDeviceDTO);
  }

  public async unregisterDevice(
    accountId: string,
    deviceId: string,
    meta: NotificationRequestMeta = {}
  ): Promise<{ deactivated: boolean }> {
    await this.ensureActiveTourist(accountId);

    const result = await this.repository.deactivateDeviceForAccount(
      deviceId,
      accountId
    );
    if (!result.found) {
      throw new NotFoundError('Registered device not found');
    }

    if (result.deactivated) {
      await this.auditService.createLog({
        adminAccountId: accountId,
        targetAccountId: accountId,
        targetEntity: 'DEVICE_TOKEN',
        targetId: deviceId,
        action: 'DEVICE_UNREGISTERED',
        reason: 'Tourist unregistered mobile push device',
        metadata: {
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          deviceId,
        },
      });
    }

    return { deactivated: true };
  }

  // --- Notification Inbox ---

  public async listNotifications(
    accountId: string,
    query: { page: number; limit: number; unreadOnly?: boolean }
  ): Promise<PaginatedNotificationsResponseDTO> {
    await this.ensureActiveTourist(accountId);

    const { items, total, unreadCount } =
      await this.repository.listNotificationsForAccount(accountId, query);

    const totalPages = Math.max(1, Math.ceil(total / query.limit));
    return {
      items: items.map(toNotificationDTO),
      unreadCount,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
        hasNextPage: query.page < totalPages,
        hasPrevPage: query.page > 1,
      },
    };
  }

  public async getUnreadCount(
    accountId: string
  ): Promise<{ unreadCount: number }> {
    await this.ensureActiveTourist(accountId);
    const unreadCount = await this.repository.countUnreadForAccount(accountId);
    return { unreadCount };
  }

  public async markAsRead(
    accountId: string,
    notificationId: string
  ): Promise<NotificationItemDTO> {
    await this.ensureActiveTourist(accountId);
    const updated = await this.repository.markNotificationRead(
      notificationId,
      accountId
    );
    if (!updated) {
      throw new NotFoundError('Notification not found');
    }
    return toNotificationDTO(updated);
  }

  public async markAllAsRead(
    accountId: string
  ): Promise<{ updatedCount: number }> {
    await this.ensureActiveTourist(accountId);
    const updatedCount = await this.repository.markAllNotificationsRead(accountId);
    return { updatedCount };
  }

  public async deleteNotification(
    accountId: string,
    notificationId: string
  ): Promise<{ deleted: boolean }> {
    await this.ensureActiveTourist(accountId);
    const deleted = await this.repository.deleteNotification(
      notificationId,
      accountId
    );
    if (!deleted) {
      throw new NotFoundError('Notification not found');
    }
    return { deleted: true };
  }

  // --- Preferences ---

  public async getPreferences(
    accountId: string
  ): Promise<NotificationPreferencesDTO> {
    await this.ensureActiveTourist(accountId);
    const doc = await this.repository.getOrCreatePreferences(accountId);
    return toPreferencesDTO(doc);
  }

  public async updatePreferences(
    accountId: string,
    updates: {
      bookingUpdates?: boolean;
      paymentUpdates?: boolean;
      socialActivity?: boolean;
    },
    meta: NotificationRequestMeta = {}
  ): Promise<NotificationPreferencesDTO> {
    await this.ensureActiveTourist(accountId);
    const doc = await this.repository.updatePreferences(accountId, updates);

    await this.auditService.createLog({
      adminAccountId: accountId,
      targetAccountId: accountId,
      targetEntity: 'NOTIFICATION_PREFERENCE',
      targetId: doc._id,
      action: 'NOTIFICATION_PREFERENCES_UPDATED',
      reason: 'Tourist updated notification preferences',
      metadata: {
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        afterState: {
          bookingUpdates: doc.bookingUpdates,
          paymentUpdates: doc.paymentUpdates,
          socialActivity: doc.socialActivity,
        },
      },
    });

    return toPreferencesDTO(doc);
  }

  // --- Outbox Enqueue Hooks ---

  public async enqueueOutboxEvent(
    input: EnqueueNotificationOutboxInput,
    session?: ClientSession
  ): Promise<boolean> {
    // Skip only when default Mongoose models are used in isolated non-DB unit tests
    if (!this.allowWithoutDb && mongoose.connection.readyState !== 1) {
      return false;
    }
    const record = await this.repository.enqueueOutboxEvent(input, session);
    if (!record) return false;

    // Non-blocking best-effort immediate dispatch outside tests when not inside an uncommitted tx
    if (!session) {
      this.scheduleAsyncWorkerDispatch();
    }

    return true;
  }

  public scheduleAsyncWorkerDispatch(): void {
    if (
      this.disableAutoDispatch ||
      process.env.NODE_ENV === 'test' ||
      Boolean(process.env.NODE_TEST_CONTEXT)
    ) {
      return;
    }
    setImmediate(() => {
      void this.deliveryWorker.processBatch({ batchSize: 10 }).catch(() => {});
    });
  }
}

export const notificationService = new NotificationService();
