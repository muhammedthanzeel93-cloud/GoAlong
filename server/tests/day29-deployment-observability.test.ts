/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { validateEnv } from '../src/config/env.config.js';
import {
  redactLogData,
  sanitizeStringValue,
  sanitizeUrlPath,
} from '../src/shared/observability/logger.js';
import {
  NoopErrorTracker,
  setErrorTracker,
  type ErrorCaptureContext,
  type IErrorTracker,
} from '../src/shared/observability/error-tracker.js';
import { errorHandler } from '../src/middlewares/error.middleware.js';

describe('Day 29: Deployment Config, Structured Logging, Redaction & Observability', () => {
  const servers: http.Server[] = [];

  afterEach(async () => {
    setErrorTracker(new NoopErrorTracker());
    while (servers.length > 0) {
      const s = servers.pop();
      if (s) {
        await new Promise<void>((resolve) => s.close(() => resolve()));
      }
    }
  });

  describe('Log Secret Redaction & URL Query Sanitization', () => {
    it('redacts sensitive nested fields, bearer tokens, and JWT strings cleanly', () => {
      const sanitized = redactLogData({
        email: 'tourist@example.com',
        password: 'super-secret-password',
        passwordHash: '$argon2id$hash',
        tokens: {
          accessToken: 'abc.def.ghi',
          refreshToken: 'secret-refresh-token',
        },
        authPayload: {
          accessToken: 'abc.def.ghi',
          refreshToken: 'secret-refresh-token',
        },
        headers: {
          authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.sig',
          'x-razorpay-signature': 'hmac-sig-secret',
        },
      }) as Record<string, any>;

      assert.equal(sanitized.email, 'tourist@example.com');
      assert.equal(sanitized.password, '[REDACTED]');
      assert.equal(sanitized.passwordHash, '[REDACTED]');
      assert.equal(sanitized.tokens, '[REDACTED]');
      assert.equal(sanitized.authPayload.accessToken, '[REDACTED]');
      assert.equal(sanitized.authPayload.refreshToken, '[REDACTED]');
      assert.equal(sanitized.headers.authorization, '[REDACTED]');
      assert.equal(sanitized.headers['x-razorpay-signature'], '[REDACTED]');

      const msg = sanitizeStringValue(
        'Failed with Bearer header-token-123 and eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc123'
      );
      assert.ok(!msg.includes('header-token-123'));
      assert.ok(!msg.includes('eyJhbGciOiJIUzI1NiJ9'));
    });

    it('masks sensitive query parameters in logged URL paths', () => {
      const safePath = sanitizeUrlPath(
        '/api/v1/destinations?district=Idukki&token=secret-jwt-123&refreshToken=abc'
      );
      assert.ok(safePath.includes('district=Idukki'));
      assert.ok(safePath.includes('token=[REDACTED]'));
      assert.ok(safePath.includes('refreshToken=[REDACTED]'));
      assert.ok(!safePath.includes('secret-jwt-123'));
    });
  });

  describe('Request ID, Correlation ID & Error Tracking Middleware', () => {
    it('generates and echoes X-Request-Id and X-Correlation-Id headers on HTTP requests', async () => {
      const app = createApp();
      const server = http.createServer(app);
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      servers.push(server);
      const addr = server.address() as { port: number };
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      const autoRes = await fetch(`${baseUrl}/api/v1/health/live`);
      assert.equal(autoRes.status, 200);
      const reqId = autoRes.headers.get('x-request-id');
      const corrId = autoRes.headers.get('x-correlation-id');
      assert.ok(reqId && reqId.length >= 16);
      assert.equal(corrId, reqId);

      // Propagates safe caller-provided correlation IDs
      const customRes = await fetch(`${baseUrl}/api/v1/health/live`, {
        headers: {
          'X-Request-Id': 'req-day29-123',
          'X-Correlation-Id': 'corr-day29-456',
        },
      });
      assert.equal(customRes.headers.get('x-request-id'), 'req-day29-123');
      assert.equal(customRes.headers.get('x-correlation-id'), 'corr-day29-456');

      // Sanitizes unsafe header characters with fallback UUID
      const unsafeRes = await fetch(`${baseUrl}/api/v1/health/live`, {
        headers: {
          'X-Request-Id': 'bad header value with <script>',
        },
      });
      const safeFallback = unsafeRes.headers.get('x-request-id');
      assert.ok(safeFallback && safeFallback !== 'bad header value with <script>');
    });

    it('forwards 5xx errors with trace context to error tracker without exposing stack in prod', () => {
      const captured: Array<{ message: string; context?: ErrorCaptureContext }> = [];
      const mockTracker: IErrorTracker = {
        captureException(err, context) {
          captured.push({ message: err.message, context });
        },
      };
      setErrorTracker(mockTracker);

      let sentStatus = 0;
      let sentBody: Record<string, unknown> = {};
      const fakeReq = {
        method: 'GET',
        originalUrl: '/api/v1/bookings?token=secret',
        requestId: 'req-err-1',
        correlationId: 'corr-err-1',
        user: { id: 'acc-123' },
      } as any;
      const fakeRes = {
        status(code: number) {
          sentStatus = code;
          return this;
        },
        json(body: Record<string, unknown>) {
          sentBody = body;
          return this;
        },
      } as any;

      errorHandler(new Error('Simulated DB socket drop'), fakeReq, fakeRes, (() => {}) as any);

      assert.equal(sentStatus, 500);
      assert.equal(sentBody.requestId, 'req-err-1');
      assert.equal(captured.length, 1);
      assert.equal(captured[0].context?.requestId, 'req-err-1');
      assert.equal(captured[0].context?.correlationId, 'corr-err-1');
      assert.equal(captured[0].context?.accountId, 'acc-123');
      assert.ok(captured[0].context?.path?.includes('token=[REDACTED]'));
    });
  });

  describe('Production Environment Hygiene & Example Templates', () => {
    it('rejects Razorpay and Firebase placeholder credentials when NODE_ENV=production', () => {
      const validHexSecret = crypto.randomBytes(32).toString('hex');

      assert.throws(
        () =>
          validateEnv({
            NODE_ENV: 'production',
            MONGO_URL: 'mongodb+srv://user:pass@cluster.example.mongodb.net/keram',
            JWT_ACCESS_SECRET: validHexSecret,
            RAZORPAY_KEY_ID: 'rzp_test_placeholder_key_id',
          }),
        /Razorpay placeholder/
      );

      assert.throws(
        () =>
          validateEnv({
            NODE_ENV: 'production',
            MONGO_URL: 'mongodb+srv://user:pass@cluster.example.mongodb.net/keram',
            JWT_ACCESS_SECRET: validHexSecret,
            FIREBASE_PRIVATE_KEY: 'YOUR_DEVELOPMENT_PRIVATE_KEY',
          }),
        /Firebase placeholder/
      );

      const prodCfg = validateEnv({
        NODE_ENV: 'production',
        MONGO_URL: 'mongodb+srv://user:pass@cluster.example.mongodb.net/keram',
        JWT_ACCESS_SECRET: validHexSecret,
        LOG_LEVEL: 'info',
        LOG_FORMAT: 'json',
        SENTRY_DSN: 'https://public@o123.ingest.sentry.io/456',
      });
      assert.equal(prodCfg.observability.logFormat, 'json');
      assert.equal(prodCfg.observability.sentryEnvironment, 'production');
    });

    it('verifies .env.example templates contain no live secrets and cover Day 29 variables', () => {
      const repoRoot = fs.existsSync(path.join(process.cwd(), 'server', '.env.example'))
        ? process.cwd()
        : path.resolve(process.cwd(), '..');
      const rootExample = fs.readFileSync(path.join(repoRoot, '.env.example'), 'utf8');
      const serverExample = fs.readFileSync(path.join(repoRoot, 'server', '.env.example'), 'utf8');

      for (const requiredKey of [
        'TRUST_PROXY',
        'MONGO_MAX_POOL_SIZE',
        'LOG_LEVEL',
        'LOG_FORMAT',
        'SENTRY_DSN',
        'JWT_ACCESS_SECRET',
      ]) {
        assert.ok(rootExample.includes(requiredKey), `root .env.example missing ${requiredKey}`);
        assert.ok(serverExample.includes(requiredKey), `server/.env.example missing ${requiredKey}`);
      }

      assert.ok(!rootExample.includes('rzp_live_'), 'Never commit live Razorpay keys');
      assert.ok(!serverExample.includes('rzp_live_'), 'Never commit live Razorpay keys');
    });
  });
});
