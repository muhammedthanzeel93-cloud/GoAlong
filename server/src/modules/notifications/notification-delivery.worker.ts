import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_DELIVERY_STATUSES,
  OUTBOX_EVENT_STATUSES,
} from '@keram/constants';
import {
  defaultFirebaseNotificationProvider,
} from './providers/firebase.provider.js';
import type { INotificationProvider } from './providers/notification-provider.interface.js';
import {
  notificationRepository as defaultNotificationRepo,
  NotificationRepository,
} from './notification.repository.js';
import type {
  INotificationOutboxDocument,
  INotificationPreferenceDocument,
  INotificationRoutingPayload,
  NotificationDeliveryBatchResult,
} from './notification.types.js';

// 5 total attempts = 1 initial try + 4 exponential-backoff retries
const BACKOFF_SECONDS = [30, 120, 600, 1800] as const;
const STALE_LOCK_MS = 5 * 60 * 1000;

export function computeBackoffDelayMs(attemptNumber: number): number {
  const index = Math.min(Math.max(attemptNumber - 1, 0), BACKOFF_SECONDS.length - 1);
  return BACKOFF_SECONDS[index] * 1000;
}

function isCategoryEnabled(
  category: string,
  prefs: INotificationPreferenceDocument
): boolean {
  switch (category) {
    case NOTIFICATION_CATEGORIES.BOOKING:
      return prefs.bookingUpdates;
    case NOTIFICATION_CATEGORIES.PAYMENT:
      return prefs.paymentUpdates;
    case NOTIFICATION_CATEGORIES.SOCIAL:
      return prefs.socialActivity;
    case NOTIFICATION_CATEGORIES.SECURITY:
    default:
      return true;
  }
}

function toFcmDataRecord(payload: INotificationRoutingPayload): Record<string, string> {
  const data: Record<string, string> = {
    type: payload.type,
    category: payload.category,
    relatedResourceType: payload.relatedResourceType,
    relatedResourceId: payload.relatedResourceId,
  };
  if (payload.bookingId) {
    data.bookingId = payload.bookingId;
  }
  return data;
}

export class NotificationDeliveryWorker {
  constructor(
    private readonly repository: NotificationRepository = defaultNotificationRepo,
    private readonly provider: INotificationProvider = defaultFirebaseNotificationProvider
  ) {}

  public async processBatch(options: {
    batchSize?: number;
    now?: Date;
  } = {}): Promise<NotificationDeliveryBatchResult> {
    const batchSize = Math.min(Math.max(options.batchSize ?? 25, 1), 100);
    const result: NotificationDeliveryBatchResult = {
      claimedCount: 0,
      sentCount: 0,
      partialCount: 0,
      skippedCount: 0,
      retriedCount: 0,
      failedCount: 0,
      deactivatedTokenCount: 0,
    };

    for (let i = 0; i < batchSize; i++) {
      const now = options.now ?? new Date();
      const staleLockBefore = new Date(now.getTime() - STALE_LOCK_MS);
      const outbox = await this.repository.claimOutboxEvent(now, staleLockBefore);
      if (!outbox) {
        break;
      }

      result.claimedCount += 1;
      await this.processSingleOutboxItem(outbox, now, result);
    }

    return result;
  }

  private async processSingleOutboxItem(
    outbox: INotificationOutboxDocument,
    now: Date,
    summary: NotificationDeliveryBatchResult
  ): Promise<void> {
    // 1. Always persist/resolve the in-app Notification row BEFORE invoking Firebase
    const notification = await this.repository.ensurePersistedNotification(outbox);

    // 2. Respect user notification preferences unless event is essential/security
    if (!outbox.isEssential) {
      const prefs = await this.repository.getOrCreatePreferences(
        outbox.recipientAccountId.toString()
      );
      if (!isCategoryEnabled(outbox.category, prefs)) {
        await this.repository.updateNotificationDeliveryStatus(notification._id, {
          deliveryStatus: NOTIFICATION_DELIVERY_STATUSES.SKIPPED,
          failureCode: 'USER_OPTED_OUT',
        });
        await this.repository.updateOutboxState(outbox._id, {
          status: OUTBOX_EVENT_STATUSES.COMPLETED,
          notificationId: notification._id,
          lastErrorCode: 'USER_OPTED_OUT',
        });
        summary.skippedCount += 1;
        return;
      }
    }

    // 3. Load active device tokens (token secret retrieved strictly inside worker)
    const activeDevices =
      await this.repository.findActiveTokensWithSecretForAccount(
        outbox.recipientAccountId
      );

    if (activeDevices.length === 0) {
      await this.repository.updateNotificationDeliveryStatus(notification._id, {
        deliveryStatus: NOTIFICATION_DELIVERY_STATUSES.SKIPPED,
        failureCode: 'NO_ACTIVE_DEVICES',
      });
      await this.repository.updateOutboxState(outbox._id, {
        status: OUTBOX_EVENT_STATUSES.COMPLETED,
        notificationId: notification._id,
        lastErrorCode: 'NO_ACTIVE_DEVICES',
      });
      summary.skippedCount += 1;
      return;
    }

    // 4. Send push notification strictly outside any DB transaction
    const unreadCount = await this.repository.countUnreadForAccount(
      outbox.recipientAccountId.toString()
    );

    const pushResult = await this.provider.sendMulticast({
      tokens: activeDevices.map((d) => d.deviceToken),
      title: outbox.title,
      body: outbox.body,
      data: toFcmDataRecord(outbox.dataPayload),
      badgeCount: unreadCount,
    });

    // 5. Permanently deactivate invalid/unregistered FCM tokens
    if (pushResult.invalidTokens.length > 0) {
      const deactivated = await this.repository.deactivateRawTokens(
        pushResult.invalidTokens
      );
      summary.deactivatedTokenCount += deactivated;
    }

    if (pushResult.successCount > 0) {
      const isPartial =
        pushResult.transientErrors.length > 0 ||
        pushResult.invalidTokens.length > 0;
      const deliveryStatus = isPartial
        ? NOTIFICATION_DELIVERY_STATUSES.PARTIAL
        : NOTIFICATION_DELIVERY_STATUSES.SENT;

      await this.repository.updateNotificationDeliveryStatus(notification._id, {
        deliveryStatus,
        deliveredAt: now,
        failureCode: pushResult.transientErrors[0]?.code ?? null,
      });
      await this.repository.updateOutboxState(outbox._id, {
        status: OUTBOX_EVENT_STATUSES.COMPLETED,
        notificationId: notification._id,
        lastErrorCode: null,
      });

      if (isPartial) {
        summary.partialCount += 1;
      } else {
        summary.sentCount += 1;
      }
      return;
    }

    // All tokens were permanently unregistered/invalid -> no transient errors left to retry
    if (
      pushResult.invalidTokens.length > 0 &&
      pushResult.transientErrors.length === 0
    ) {
      await this.repository.updateNotificationDeliveryStatus(notification._id, {
        deliveryStatus: NOTIFICATION_DELIVERY_STATUSES.SKIPPED,
        failureCode: 'INVALID_DEVICE_TOKENS',
      });
      await this.repository.updateOutboxState(outbox._id, {
        status: OUTBOX_EVENT_STATUSES.COMPLETED,
        notificationId: notification._id,
        lastErrorCode: 'INVALID_DEVICE_TOKENS',
      });
      summary.skippedCount += 1;
      return;
    }

    // Transient provider failure -> bounded exponential backoff retry
    const errCode =
      pushResult.transientErrors[0]?.code || 'NOTIFICATION_DELIVERY_FAILED';
    const hasRetriesRemaining = outbox.attempts < outbox.maxAttempts;

    if (hasRetriesRemaining) {
      const nextAttemptAt = new Date(
        now.getTime() + computeBackoffDelayMs(outbox.attempts)
      );
      await this.repository.updateNotificationDeliveryStatus(notification._id, {
        deliveryStatus: NOTIFICATION_DELIVERY_STATUSES.FAILED,
        failureCode: errCode,
      });
      await this.repository.updateOutboxState(outbox._id, {
        status: OUTBOX_EVENT_STATUSES.FAILED,
        notificationId: notification._id,
        nextAttemptAt,
        lastErrorCode: errCode,
      });
      summary.retriedCount += 1;
    } else {
      await this.repository.updateNotificationDeliveryStatus(notification._id, {
        deliveryStatus: NOTIFICATION_DELIVERY_STATUSES.FAILED,
        failureCode: errCode,
      });
      await this.repository.updateOutboxState(outbox._id, {
        status: OUTBOX_EVENT_STATUSES.FAILED,
        notificationId: notification._id,
        lastErrorCode: errCode,
        deadLettered: true,
      });
      summary.failedCount += 1;
    }
  }
}

export const notificationDeliveryWorker = new NotificationDeliveryWorker();
