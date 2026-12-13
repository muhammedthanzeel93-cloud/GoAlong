import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_RESOURCE_TYPES,
  NOTIFICATION_TYPES,
  type NotificationCategory,
  type NotificationResourceType,
  type NotificationType,
} from '@keram/constants';
import type { KeramApiClient } from '@keram/api-client';
import type { NotificationRoutingPayloadDTO } from '@keram/shared-types';
import { SECURE_STORAGE_KEYS, type ISecureStorageAdapter } from '../auth/secure-storage';
import type {
  IMobileNotificationAdapter,
  PushPermissionStatus,
} from '../services/notifications.adapter';

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;

const VALID_TYPES = new Set<string>(Object.values(NOTIFICATION_TYPES));
const VALID_CATEGORIES = new Set<string>(Object.values(NOTIFICATION_CATEGORIES));
const VALID_RESOURCES = new Set<string>(Object.values(NOTIFICATION_RESOURCE_TYPES));

export type DeepLinkRouteAction =
  | {
      screen: 'BookingDetails';
      params: { bookingId: string };
    }
  | {
      screen: 'NotificationCenter';
      params: {
        highlightResourceType?: NotificationResourceType;
        highlightResourceId?: string;
      };
    };

export function validateNotificationRoutingData(
  rawData: Record<string, unknown> | null | undefined
): NotificationRoutingPayloadDTO | null {
  if (!rawData || typeof rawData !== 'object') return null;

  const type = rawData.type;
  const category = rawData.category;
  const relatedResourceType = rawData.relatedResourceType;
  const relatedResourceId = rawData.relatedResourceId;
  const bookingId = rawData.bookingId;

  if (
    typeof type !== 'string' ||
    !VALID_TYPES.has(type) ||
    typeof category !== 'string' ||
    !VALID_CATEGORIES.has(category) ||
    typeof relatedResourceType !== 'string' ||
    !VALID_RESOURCES.has(relatedResourceType) ||
    typeof relatedResourceId !== 'string' ||
    !OBJECT_ID_REGEX.test(relatedResourceId.trim())
  ) {
    return null;
  }

  const normalizedBookingId =
    typeof bookingId === 'string' && OBJECT_ID_REGEX.test(bookingId.trim())
      ? bookingId.trim()
      : undefined;

  return {
    type: type as NotificationType,
    category: category as NotificationCategory,
    relatedResourceType: relatedResourceType as NotificationResourceType,
    relatedResourceId: relatedResourceId.trim(),
    ...(normalizedBookingId ? { bookingId: normalizedBookingId } : {}),
  };
}

export class MobileNotificationCoordinator {
  private lastHandledDedupKey: string | null = null;

  constructor(
    private readonly apiClient: KeramApiClient,
    private readonly adapter: IMobileNotificationAdapter,
    private readonly storage: ISecureStorageAdapter
  ) {}

  public async shouldShowPermissionRationale(): Promise<{
    shouldPrompt: boolean;
    status: PushPermissionStatus;
  }> {
    const status = await this.adapter.getPermissionStatus();
    if (status === 'granted' || status === 'provisional' || status === 'denied') {
      return { shouldPrompt: false, status };
    }

    const alreadyPrompted = await this.storage.getItemAsync(
      SECURE_STORAGE_KEYS.NOTIFICATION_PERMISSION_PROMPTED
    );
    if (alreadyPrompted === 'true') {
      return { shouldPrompt: false, status };
    }

    return { shouldPrompt: true, status };
  }

  public async dismissPermissionRationale(): Promise<void> {
    await this.storage.setItemAsync(
      SECURE_STORAGE_KEYS.NOTIFICATION_PERMISSION_PROMPTED,
      'true'
    );
  }

  public async requestPermissionAndRegister(): Promise<{
    permission: PushPermissionStatus;
    registeredDeviceId: string | null;
  }> {
    await this.storage.setItemAsync(
      SECURE_STORAGE_KEYS.NOTIFICATION_PERMISSION_PROMPTED,
      'true'
    );

    const permission = await this.adapter.requestPermissions();
    if (permission !== 'granted' && permission !== 'provisional') {
      return { permission, registeredDeviceId: null };
    }

    const registeredDeviceId = await this.registerCurrentDeviceToken();
    return { permission, registeredDeviceId };
  }

  public async registerCurrentDeviceToken(
    explicitToken?: string
  ): Promise<string | null> {
    const token = explicitToken ?? (await this.adapter.getNativePushToken());
    if (!token) {
      return null;
    }

    const platform = this.adapter.getCurrentPlatform();
    const existingDeviceId = await this.storage.getItemAsync(
      SECURE_STORAGE_KEYS.DEVICE_REGISTRATION_ID
    );

    try {
      const res = await this.apiClient.devices.register({
        deviceToken: token,
        platform,
        deviceId: existingDeviceId,
      });
      const registeredId = res.data.device.id;
      await this.storage.setItemAsync(
        SECURE_STORAGE_KEYS.DEVICE_REGISTRATION_ID,
        registeredId
      );
      return registeredId;
    } catch {
      return null;
    }
  }

  public async unregisterCurrentDeviceOnLogout(): Promise<void> {
    const deviceId = await this.storage.getItemAsync(
      SECURE_STORAGE_KEYS.DEVICE_REGISTRATION_ID
    );
    try {
      if (deviceId) {
        await this.apiClient.devices.unregister(deviceId);
      }
    } catch {
      // Safe best-effort deactivation so offline/expired-session logout still completes
    } finally {
      await this.storage.deleteItemAsync(
        SECURE_STORAGE_KEYS.DEVICE_REGISTRATION_ID
      );
    }
  }

  public resolveNavigationTarget(
    rawData: Record<string, unknown> | null | undefined,
    eventDedupId?: string
  ): DeepLinkRouteAction | null {
    const parsed = validateNotificationRoutingData(rawData);
    if (!parsed) {
      return null;
    }

    const dedupKey = `${eventDedupId ?? ''}:${parsed.type}:${parsed.relatedResourceId}`;
    if (eventDedupId && this.lastHandledDedupKey === dedupKey) {
      return null;
    }
    this.lastHandledDedupKey = dedupKey;

    if (
      parsed.category === NOTIFICATION_CATEGORIES.BOOKING ||
      parsed.category === NOTIFICATION_CATEGORIES.PAYMENT ||
      parsed.category === NOTIFICATION_CATEGORIES.SECURITY ||
      parsed.relatedResourceType === NOTIFICATION_RESOURCE_TYPES.BOOKING
    ) {
      const bookingId = parsed.bookingId ?? parsed.relatedResourceId;
      return {
        screen: 'BookingDetails',
        params: { bookingId },
      };
    }

    return {
      screen: 'NotificationCenter',
      params: {
        highlightResourceType: parsed.relatedResourceType,
        highlightResourceId: parsed.relatedResourceId,
      },
    };
  }

  public resetNavigationDedup(): void {
    this.lastHandledDedupKey = null;
  }

  public async syncAppBadge(unreadCount: number): Promise<void> {
    await this.adapter.setBadgeCount(unreadCount);
  }
}
