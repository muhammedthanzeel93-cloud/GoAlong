import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEVICE_PLATFORMS,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_RESOURCE_TYPES,
  NOTIFICATION_TYPES,
} from '@keram/constants';
import { KeramApiClient } from '@keram/api-client';
import {
  SECURE_STORAGE_KEYS,
  type ISecureStorageAdapter,
} from '../src/auth/secure-storage';
import {
  MobileNotificationCoordinator,
  validateNotificationRoutingData,
} from '../src/notifications/notification-coordinator';
import type {
  IMobileNotificationAdapter,
  PushPermissionStatus,
} from '../src/services/notifications.adapter';

function createMemoryStore(): ISecureStorageAdapter & { raw: () => Map<string, string> } {
  const store = new Map<string, string>();
  return {
    getItemAsync: async (key) => store.get(key) ?? null,
    setItemAsync: async (key, value) => {
      store.set(key, value);
    },
    deleteItemAsync: async (key) => {
      store.delete(key);
    },
    raw: () => new Map(store),
  };
}

describe('Day 26: Mobile Push Permissions, FCM Registration, Deep-Linking & Badges', () => {
  it('handles permission rationale, granted registration, token refresh, and never re-prompts after denial', async () => {
    const storage = createMemoryStore();
    let currentPerm: PushPermissionStatus = 'undetermined';
    let nextRequestPerm: PushPermissionStatus = 'denied';
    let registerCalls = 0;
    let lastRegisteredToken = '';

    const mockAdapter: IMobileNotificationAdapter = {
      isSupported: () => true,
      getCurrentPlatform: () => DEVICE_PLATFORMS.ANDROID,
      configureForegroundHandler: () => {},
      getPermissionStatus: async () => currentPerm,
      requestPermissions: async () => {
        currentPerm = nextRequestPerm;
        return currentPerm;
      },
      getNativePushToken: async () => 'fcm_device_native_token_1234567890',
      setBadgeCount: async () => {},
      addPushTokenListener: () => () => {},
      addNotificationReceivedListener: () => () => {},
      addNotificationResponseListener: () => () => {},
      getLastNotificationResponse: async () => null,
    };

    const mockFetch: typeof fetch = async (url, init) => {
      const u = typeof url === 'string' ? url : url.toString();
      if (u.endsWith('/devices') && init?.method === 'POST') {
        registerCalls += 1;
        const body = JSON.parse(init.body as string);
        lastRegisteredToken = body.deviceToken;
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              device: {
                id: '6759aaaaaaaaaaaaaaaaaaaa',
                platform: DEVICE_PLATFORMS.ANDROID,
                provider: 'FCM',
                deviceId: body.deviceId ?? null,
                maskedToken: 'fcm_...7890',
                isActive: true,
                lastSeenAt: new Date().toISOString(),
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              },
            },
            timestamp: new Date().toISOString(),
          }),
          { status: 201 }
        );
      }
      return new Response('Not found', { status: 404 });
    };

    const client = new KeramApiClient({ baseUrl: 'https://api.keram.test', fetchFn: mockFetch });
    const coordinator = new MobileNotificationCoordinator(client, mockAdapter, storage);

    // 1. Fresh user -> shows rationale
    const initialRationale = await coordinator.shouldShowPermissionRationale();
    assert.equal(initialRationale.shouldPrompt, true);

    // 2. Denied -> records prompted flag and NEVER nags again
    const deniedOutcome = await coordinator.requestPermissionAndRegister();
    assert.equal(deniedOutcome.permission, 'denied');
    assert.equal(deniedOutcome.registeredDeviceId, null);
    assert.equal(registerCalls, 0);

    const secondRationale = await coordinator.shouldShowPermissionRationale();
    assert.equal(secondRationale.shouldPrompt, false);

    // 3. Granted later -> registers token & handles rotated token updates
    nextRequestPerm = 'granted';
    const grantedOutcome = await coordinator.requestPermissionAndRegister();
    assert.equal(grantedOutcome.permission, 'granted');
    assert.equal(grantedOutcome.registeredDeviceId, '6759aaaaaaaaaaaaaaaaaaaa');
    assert.equal(lastRegisteredToken, 'fcm_device_native_token_1234567890');
    assert.equal(
      await storage.getItemAsync(SECURE_STORAGE_KEYS.DEVICE_REGISTRATION_ID),
      '6759aaaaaaaaaaaaaaaaaaaa'
    );

    await coordinator.registerCurrentDeviceToken('fcm_rotated_device_token_9876543210');
    assert.equal(lastRegisteredToken, 'fcm_rotated_device_token_9876543210');
    assert.equal(registerCalls, 2);
  });

  it('unregisters device cleanly on logout and clears registration ID even when network fails', async () => {
    const storage = createMemoryStore();
    await storage.setItemAsync(
      SECURE_STORAGE_KEYS.DEVICE_REGISTRATION_ID,
      '6759bbbbbbbbbbbbbbbbbbbb'
    );

    let unregisteredPath = '';
    let shouldFailDelete = false;
    const mockFetch: typeof fetch = async (url, init) => {
      if (init?.method === 'DELETE') {
        unregisteredPath = typeof url === 'string' ? url : url.toString();
        if (shouldFailDelete) throw new Error('Offline');
        return new Response(
          JSON.stringify({
            success: true,
            data: { deactivated: true },
            timestamp: new Date().toISOString(),
          }),
          { status: 200 }
        );
      }
      return new Response('Not found', { status: 404 });
    };

    const mockAdapter: IMobileNotificationAdapter = {
      isSupported: () => true,
      getCurrentPlatform: () => DEVICE_PLATFORMS.IOS,
      configureForegroundHandler: () => {},
      getPermissionStatus: async () => 'granted',
      requestPermissions: async () => 'granted',
      getNativePushToken: async () => null,
      setBadgeCount: async () => {},
      addPushTokenListener: () => () => {},
      addNotificationReceivedListener: () => () => {},
      addNotificationResponseListener: () => () => {},
      getLastNotificationResponse: async () => null,
    };

    const coordinator = new MobileNotificationCoordinator(
      new KeramApiClient({ baseUrl: 'https://api.keram.test', fetchFn: mockFetch }),
      mockAdapter,
      storage
    );

    await coordinator.unregisterCurrentDeviceOnLogout();
    assert.equal(
      unregisteredPath.endsWith('/api/v1/tourist/devices/6759bbbbbbbbbbbbbbbbbbbb'),
      true
    );
    assert.equal(await storage.getItemAsync(SECURE_STORAGE_KEYS.DEVICE_REGISTRATION_ID), null);

    // Offline failure still deletes local registration ID safely
    await storage.setItemAsync(
      SECURE_STORAGE_KEYS.DEVICE_REGISTRATION_ID,
      '6759cccccccccccccccccccc'
    );
    shouldFailDelete = true;
    await coordinator.unregisterCurrentDeviceOnLogout();
    assert.equal(await storage.getItemAsync(SECURE_STORAGE_KEYS.DEVICE_REGISTRATION_ID), null);
  });

  it('validates deep-link notification routing data, prevents duplicate navigation, and syncs app badge counts', async () => {
    const storage = createMemoryStore();
    let badgeSetTo = -1;

    const mockAdapter: IMobileNotificationAdapter = {
      isSupported: () => true,
      getCurrentPlatform: () => DEVICE_PLATFORMS.IOS,
      configureForegroundHandler: () => {},
      getPermissionStatus: async () => 'granted',
      requestPermissions: async () => 'granted',
      getNativePushToken: async () => null,
      setBadgeCount: async (count) => {
        badgeSetTo = count;
      },
      addPushTokenListener: () => () => {},
      addNotificationReceivedListener: () => () => {},
      addNotificationResponseListener: () => () => {},
      getLastNotificationResponse: async () => null,
    };

    const coordinator = new MobileNotificationCoordinator(
      new KeramApiClient({ baseUrl: 'https://api.keram.test', fetchFn: async () => new Response('{}') }),
      mockAdapter,
      storage
    );

    // Rejects invalid/forged payloads safely
    assert.equal(validateNotificationRoutingData(null), null);
    assert.equal(
      validateNotificationRoutingData({
        type: 'UNKNOWN_TYPE',
        category: 'BOOKING',
        relatedResourceType: 'BOOKING',
        relatedResourceId: '675911112222333344445555',
      }),
      null
    );
    assert.equal(
      validateNotificationRoutingData({
        type: NOTIFICATION_TYPES.BOOKING_CONFIRMED,
        category: NOTIFICATION_CATEGORIES.BOOKING,
        relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
        relatedResourceId: '../../admin/hack',
      }),
      null
    );

    const bookingId = '675911112222333344445555';
    const bookingPayload = {
      type: NOTIFICATION_TYPES.PAYMENT_CAPTURED,
      category: NOTIFICATION_CATEGORIES.PAYMENT,
      relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
      relatedResourceId: bookingId,
      bookingId,
    };

    const firstTap = coordinator.resolveNavigationTarget(bookingPayload, 'tap_evt_1');
    assert.deepEqual(firstTap, {
      screen: 'BookingDetails',
      params: { bookingId },
    });

    // Duplicate response ID suppressed
    assert.equal(coordinator.resolveNavigationTarget(bookingPayload, 'tap_evt_1'), null);

    // Social notification routes to NotificationCenter with highlight
    const postId = '6759aaaaaaaaaaaaaaaaaaaa';
    const socialTap = coordinator.resolveNavigationTarget(
      {
        type: NOTIFICATION_TYPES.SOCIAL_POST_COMMENT,
        category: NOTIFICATION_CATEGORIES.SOCIAL,
        relatedResourceType: NOTIFICATION_RESOURCE_TYPES.POST,
        relatedResourceId: postId,
      },
      'tap_evt_2'
    );
    assert.deepEqual(socialTap, {
      screen: 'NotificationCenter',
      params: {
        highlightResourceType: NOTIFICATION_RESOURCE_TYPES.POST,
        highlightResourceId: postId,
      },
    });

    await coordinator.syncAppBadge(4);
    assert.equal(badgeSetTo, 4);
  });
});
