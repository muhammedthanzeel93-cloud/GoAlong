/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import {
  MAX_NOTIFICATION_DELIVERY_ATTEMPTS,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_DELIVERY_STATUSES,
  NOTIFICATION_RESOURCE_TYPES,
  NOTIFICATION_TYPES,
  OUTBOX_EVENT_STATUSES,
} from '@keram/constants';
import { createApp } from '../src/app.js';
import { validateEnv } from '../src/config/env.config.js';
import { BoundedTtlCache } from '../src/shared/cache/memory-cache.util.js';
import {
  NotificationDeliveryWorker,
  computeBackoffDelayMs,
} from '../src/modules/notifications/notification-delivery.worker.js';
import { FirebaseNotificationProvider } from '../src/modules/notifications/providers/firebase.provider.js';
import { FollowRepository } from '../src/modules/users/follow.repository.js';
import { TransactionUnavailableError } from '../src/shared/utils/transaction.util.js';

async function startTestAppServer(): Promise<{
  server: http.Server;
  baseUrl: string;
}> {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

describe('Day 28: Performance Optimization, Security Hardening & Production Readiness', () => {
  const servers: http.Server[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const s = servers.pop();
      if (s) {
        await new Promise<void>((resolve) => s.close(() => resolve()));
      }
    }
  });

  describe('BoundedTtlCache', () => {
    it('returns live entries, expires stale entries, evicts oldest on capacity, and invalidates by prefix', () => {
      const cache = new BoundedTtlCache(10);
      const t0 = 1_000_000;

      for (let i = 0; i < 10; i++) {
        cache.set(`public:cat:${i}`, { i }, 5000, t0);
      }
      assert.equal(cache.size(), 10);
      assert.deepEqual(cache.get('public:cat:0', t0 + 1000), { i: 0 });

      // Adding 11th key evicts oldest key ('public:cat:0')
      cache.set('public:cat:10', { i: 10 }, 5000, t0);
      assert.equal(cache.size(), 10);
      assert.equal(cache.get('public:cat:0', t0 + 1000), undefined);

      // Expired key returns undefined
      assert.equal(cache.get('public:cat:1', t0 + 6000), undefined);

      // Prefix invalidation clears matching namespace only
      cache.set('admin:overview', { ok: true }, 5000, t0);
      cache.deleteByPrefix('public:');
      assert.deepEqual(cache.get('admin:overview', t0 + 100), { ok: true });
      assert.equal(cache.get('public:cat:2', t0 + 100), undefined);
    });
  });

  describe('Environment & Proxy Trust Validation', () => {
    it('rejects unconstrained TRUST_PROXY="true" and parses hop count cleanly', () => {
      assert.throws(() =>
        validateEnv({
          NODE_ENV: 'development',
          TRUST_PROXY: 'true',
        })
      );

      const singleHop = validateEnv({
        NODE_ENV: 'development',
        TRUST_PROXY: '1',
      });
      assert.equal(singleHop.trustProxy, 1);

      const disabled = validateEnv({
        NODE_ENV: 'development',
        TRUST_PROXY: 'false',
      });
      assert.equal(disabled.trustProxy, false);
    });

    it('rejects invalid REDIS_URL schemes and accepts redis:// or rediss://', () => {
      assert.throws(() =>
        validateEnv({
          NODE_ENV: 'development',
          REDIS_URL: 'http://localhost:6379',
        })
      );

      const valid = validateEnv({
        NODE_ENV: 'development',
        REDIS_URL: 'rediss://default:secret@redis.example.com:6380/0',
      });
      assert.equal(
        valid.redisUrl,
        'rediss://default:secret@redis.example.com:6380/0'
      );
    });
  });

  describe('Cookie CSRF Defense & Health Probes', () => {
    it('rejects cookie-authenticated /auth/refresh without X-Requested-With and allows valid origin + header', async () => {
      const { server, baseUrl } = await startTestAppServer();
      servers.push(server);

      // 1. Cookie present without X-Requested-With -> 403 CSRF guard
      const missingHeader = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: 'refreshToken=dummy-cookie-token',
          Origin: 'http://localhost:3000',
        },
        body: JSON.stringify({}),
      });
      assert.equal(missingHeader.status, 403);

      // 2. Cookie present with disallowed Origin -> 403 CSRF guard
      const badOrigin = await fetch(`${baseUrl}/api/v1/auth/logout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: 'refreshToken=dummy-cookie-token',
          Origin: 'https://attacker.example.com',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({}),
      });
      assert.equal(badOrigin.status, 403);

      // 3. Mobile/JSON refresh without Cookie passes CSRF guard cleanly (hits service missing-token 401, not 403)
      const mobileJson = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(mobileJson.status, 401);
    });

    it('serves /api/v1/health/live as 200 and /api/v1/health/ready as 503 when DB is disconnected', async () => {
      const { server, baseUrl } = await startTestAppServer();
      servers.push(server);

      const liveRes = await fetch(`${baseUrl}/api/v1/health/live`);
      assert.equal(liveRes.status, 200);

      const readyRes = await fetch(`${baseUrl}/api/v1/health/ready`);
      assert.equal(readyRes.status, 503);
    });
  });

  describe('Notification Retry Alignment & FCM Timeout Protection', () => {
    it('aligns MAX_NOTIFICATION_DELIVERY_ATTEMPTS=5 with 4 bounded backoff steps and sets deadLettered on exhaustion', async () => {
      assert.equal(MAX_NOTIFICATION_DELIVERY_ATTEMPTS, 5);
      assert.equal(computeBackoffDelayMs(1), 30_000);
      assert.equal(computeBackoffDelayMs(2), 120_000);
      assert.equal(computeBackoffDelayMs(3), 600_000);
      assert.equal(computeBackoffDelayMs(4), 1_800_000);

      const outboxUpdates: Array<Record<string, unknown>> = [];
      const notifId = new mongoose.Types.ObjectId();
      const outboxId = new mongoose.Types.ObjectId();
      const recipientId = new mongoose.Types.ObjectId();

      let claimedOnce = false;
      const fakeRepo = {
        claimOutboxEvent: async () => {
          if (claimedOnce) return null;
          claimedOnce = true;
          return {
            _id: outboxId,
            dedupKey: 'day28-exhaust-1',
            recipientAccountId: recipientId,
            actorAccountId: null,
            notificationType: NOTIFICATION_TYPES.BOOKING_CONFIRMED,
            category: NOTIFICATION_CATEGORIES.BOOKING,
            isEssential: true,
            title: 'Booking Confirmed',
            body: 'Ready',
            relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
            relatedResourceId: 'bk1',
            dataPayload: {
              type: NOTIFICATION_TYPES.BOOKING_CONFIRMED,
              category: NOTIFICATION_CATEGORIES.BOOKING,
              relatedResourceType: NOTIFICATION_RESOURCE_TYPES.BOOKING,
              relatedResourceId: 'bk1',
            },
            status: OUTBOX_EVENT_STATUSES.PROCESSING,
            attempts: 5,
            maxAttempts: 5,
            deadLettered: false,
            nextAttemptAt: new Date(),
            lockedAt: new Date(),
            lastErrorCode: null,
            notificationId: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
        },
        ensurePersistedNotification: async () => ({ _id: notifId }),
        getPreferencesForAccount: async () => ({
          bookingUpdates: true,
          paymentUpdates: true,
          socialActivity: true,
        }),
        findActiveTokensWithSecretForAccount: async () => ['fcm-token-123'],
        countUnreadForAccount: async () => 1,
        updateNotificationDeliveryStatus: async () => {},
        updateOutboxState: async (_id: unknown, payload: Record<string, unknown>) => {
          outboxUpdates.push(payload);
        },
      } as any;

      const failingProvider = {
        sendMulticast: async () => ({
          successCount: 0,
          failureCount: 1,
          invalidTokens: [],
          transientErrors: [{ token: 'fcm-token-123', code: 'FCM_TIMEOUT' }],
        }),
      } as any;

      const worker = new NotificationDeliveryWorker(fakeRepo, failingProvider);
      const summary = await worker.processBatch({ batchSize: 5 });

      assert.equal(summary.failedCount, 1);
      assert.equal(outboxUpdates.length, 1);
      assert.equal(outboxUpdates[0].status, OUTBOX_EVENT_STATUSES.FAILED);
      assert.equal(outboxUpdates[0].deadLettered, true);
      assert.equal(outboxUpdates[0].lastErrorCode, 'FCM_TIMEOUT');
    });

    it('bounds hung Firebase send calls with FCM_TIMEOUT instead of blocking worker indefinitely', async () => {
      const hangingClient = {
        sendEachForMulticast: async () =>
          new Promise<never>(() => {
            // intentionally never settles
          }),
      };

      const provider = new FirebaseNotificationProvider({
        firebaseConfig: {
          projectId: 'p',
          clientEmail: 'a@b.test',
          privateKey: 'k',
        },
        messagingClient: hangingClient,
        timeoutMs: 40,
      });

      const res = await provider.sendMulticast({
        tokens: ['tok-1'],
        title: 'Test',
        body: 'Timeout check',
        data: { type: 'TEST' },
      });

      assert.equal(res.successCount, 0);
      assert.equal(res.failureCount, 1);
      assert.equal(res.transientErrors[0]?.code, 'FCM_TIMEOUT');
      assert.equal(NOTIFICATION_DELIVERY_STATUSES.FAILED, 'FAILED');
    });
  });

  describe('Fail-Closed Transaction Enforcement on FollowRepository', () => {
    it('throws TransactionUnavailableError when mongoose transactions are unsupported instead of running non-atomic writes', async () => {
      const origStartSession = mongoose.startSession;
      (mongoose as any).startSession = async () => ({
        withTransaction: async () => {
          throw new Error('Transaction numbers are only allowed on a replica set member or mongos');
        },
        endSession: async () => {},
      });

      try {
        const repo = new FollowRepository();
        const id1 = new mongoose.Types.ObjectId().toHexString();
        const id2 = new mongoose.Types.ObjectId().toHexString();

        await assert.rejects(
          () => repo.followUser(id1, id2),
          (err: unknown) => err instanceof TransactionUnavailableError
        );
        await assert.rejects(
          () => repo.unfollowUser(id1, id2),
          (err: unknown) => err instanceof TransactionUnavailableError
        );
      } finally {
        (mongoose as any).startSession = origStartSession;
      }
    });
  });
});
