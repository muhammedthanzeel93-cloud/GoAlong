import { DEVICE_PLATFORMS, type DevicePlatform } from '@keram/constants';

export type PushPermissionStatus =
  | 'granted'
  | 'provisional'
  | 'denied'
  | 'undetermined';

export interface NotificationTapEvent {
  notificationId: string;
  data: Record<string, unknown>;
}

export interface ForegroundNotificationEvent {
  title: string | null;
  body: string | null;
  data: Record<string, unknown>;
}

export interface IMobileNotificationAdapter {
  isSupported(): boolean;
  getCurrentPlatform(): DevicePlatform;
  configureForegroundHandler(): void;
  getPermissionStatus(): Promise<PushPermissionStatus>;
  requestPermissions(): Promise<PushPermissionStatus>;
  getNativePushToken(): Promise<string | null>;
  setBadgeCount(count: number): Promise<void>;
  addPushTokenListener(cb: (token: string) => void): () => void;
  addNotificationReceivedListener(
    cb: (event: ForegroundNotificationEvent) => void
  ): () => void;
  addNotificationResponseListener(
    cb: (event: NotificationTapEvent) => void
  ): () => void;
  getLastNotificationResponse(): Promise<NotificationTapEvent | null>;
}

interface ExpoNotificationsLike {
  setNotificationHandler?: (handler: {
    handleNotification: () => Promise<{
      shouldShowAlert: boolean;
      shouldPlaySound: boolean;
      shouldSetBadge: boolean;
    }>;
  }) => void;
  getPermissionsAsync?: () => Promise<{
    status?: string;
    ios?: { status?: number };
  }>;
  requestPermissionsAsync?: () => Promise<{
    status?: string;
    ios?: { status?: number };
  }>;
  getDevicePushTokenAsync?: () => Promise<{ type?: string; data?: unknown }>;
  setBadgeCountAsync?: (count: number) => Promise<boolean>;
  addPushTokenListener?: (listener: (token: { data?: unknown }) => void) => {
    remove: () => void;
  };
  addNotificationReceivedListener?: (
    listener: (notif: {
      request?: {
        content?: { title?: string | null; body?: string | null; data?: unknown };
      };
    }) => void
  ) => { remove: () => void };
  addNotificationResponseReceivedListener?: (
    listener: (resp: {
      notification?: {
        request?: {
          identifier?: string;
          content?: { data?: unknown };
        };
      };
    }) => void
  ) => { remove: () => void };
  getLastNotificationResponseAsync?: () => Promise<{
    notification?: {
      request?: {
        identifier?: string;
        content?: { data?: unknown };
      };
    };
  } | null>;
}

function resolveExpoNotifications(): ExpoNotificationsLike | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    return require('expo-notifications') as ExpoNotificationsLike;
  } catch {
    return null;
  }
}

function normalizePermissionResult(res: {
  status?: string;
  ios?: { status?: number };
}): PushPermissionStatus {
  if (res.status === 'granted') return 'granted';
  // Expo iOS IosAuthorizationStatus.PROVISIONAL === 3
  if (res.ios?.status === 3) return 'provisional';
  if (res.status === 'denied') return 'denied';
  return 'undetermined';
}

function detectPlatform(): DevicePlatform {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { Platform } = require('react-native') as { Platform?: { OS?: string } };
    return Platform?.OS === 'ios' ? DEVICE_PLATFORMS.IOS : DEVICE_PLATFORMS.ANDROID;
  } catch {
    return DEVICE_PLATFORMS.ANDROID;
  }
}

export class ExpoPushNotificationAdapter implements IMobileNotificationAdapter {
  public isSupported(): boolean {
    const mod = resolveExpoNotifications();
    return Boolean(mod && typeof mod.getPermissionsAsync === 'function');
  }

  public getCurrentPlatform(): DevicePlatform {
    return detectPlatform();
  }

  public configureForegroundHandler(): void {
    const mod = resolveExpoNotifications();
    if (!mod?.setNotificationHandler) return;
    try {
      mod.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowAlert: true,
          shouldPlaySound: true,
          shouldSetBadge: true,
        }),
      });
    } catch {
      // Safe no-op in non-native environments
    }
  }

  public async getPermissionStatus(): Promise<PushPermissionStatus> {
    const mod = resolveExpoNotifications();
    if (!mod?.getPermissionsAsync) return 'undetermined';
    try {
      const res = await mod.getPermissionsAsync();
      return normalizePermissionResult(res);
    } catch {
      return 'undetermined';
    }
  }

  public async requestPermissions(): Promise<PushPermissionStatus> {
    const mod = resolveExpoNotifications();
    if (!mod?.requestPermissionsAsync) return 'denied';
    try {
      const res = await mod.requestPermissionsAsync();
      return normalizePermissionResult(res);
    } catch {
      return 'denied';
    }
  }

  public async getNativePushToken(): Promise<string | null> {
    const mod = resolveExpoNotifications();
    if (!mod?.getDevicePushTokenAsync) return null;
    try {
      const tokenObj = await mod.getDevicePushTokenAsync();
      return typeof tokenObj?.data === 'string' && tokenObj.data.trim().length >= 20
        ? tokenObj.data.trim()
        : null;
    } catch {
      // Fails safely in Expo Go / Web / simulators without push capability
      return null;
    }
  }

  public async setBadgeCount(count: number): Promise<void> {
    const mod = resolveExpoNotifications();
    if (!mod?.setBadgeCountAsync) return;
    try {
      await mod.setBadgeCountAsync(Math.max(0, Math.floor(count)));
    } catch {
      // Some Android launchers do not expose badge APIs
    }
  }

  public addPushTokenListener(cb: (token: string) => void): () => void {
    const mod = resolveExpoNotifications();
    if (!mod?.addPushTokenListener) return () => {};
    const sub = mod.addPushTokenListener((event) => {
      if (typeof event?.data === 'string' && event.data.trim().length >= 20) {
        cb(event.data.trim());
      }
    });
    return () => sub.remove();
  }

  public addNotificationReceivedListener(
    cb: (event: ForegroundNotificationEvent) => void
  ): () => void {
    const mod = resolveExpoNotifications();
    if (!mod?.addNotificationReceivedListener) return () => {};
    const sub = mod.addNotificationReceivedListener((notif) => {
      const content = notif.request?.content;
      const data =
        content?.data && typeof content.data === 'object'
          ? (content.data as Record<string, unknown>)
          : {};
      cb({
        title: content?.title ?? null,
        body: content?.body ?? null,
        data,
      });
    });
    return () => sub.remove();
  }

  public addNotificationResponseListener(
    cb: (event: NotificationTapEvent) => void
  ): () => void {
    const mod = resolveExpoNotifications();
    if (!mod?.addNotificationResponseReceivedListener) return () => {};
    const sub = mod.addNotificationResponseReceivedListener((response) => {
      const req = response.notification?.request;
      const data =
        req?.content?.data && typeof req.content.data === 'object'
          ? (req.content.data as Record<string, unknown>)
          : {};
      cb({
        notificationId: req?.identifier || `tap_${Date.now()}`,
        data,
      });
    });
    return () => sub.remove();
  }

  public async getLastNotificationResponse(): Promise<NotificationTapEvent | null> {
    const mod = resolveExpoNotifications();
    if (!mod?.getLastNotificationResponseAsync) return null;
    try {
      const response = await mod.getLastNotificationResponseAsync();
      if (!response) return null;
      const req = response.notification?.request;
      const data =
        req?.content?.data && typeof req.content.data === 'object'
          ? (req.content.data as Record<string, unknown>)
          : {};
      return {
        notificationId: req?.identifier || 'cold_start',
        data,
      };
    } catch {
      return null;
    }
  }
}

export const defaultMobileNotificationAdapter = new ExpoPushNotificationAdapter();
