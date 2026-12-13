import http from 'node:http';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import express, { type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { HTTP_STATUS } from '@keram/constants';
import { validateEnv } from '../src/config/env.config.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { LogoutSchema } from '../src/modules/auth/auth.validation.js';
import { DestinationIdParamSchema } from '../src/modules/destinations/destinations.validation.js';
import { BusinessIdParamSchema } from '../src/modules/admin/admin.validation.js';
import { errorHandler } from '../src/middlewares/error.middleware.js';

describe('Day 27: Rate Limiting, Contract Validation & Production Error Hygiene', () => {
  it('enforces express-rate-limit thresholds with 429 status when configured outside test mode', async () => {
    const app = express();
    app.use(
      rateLimit({
        windowMs: 60_000,
        max: 2,
        standardHeaders: true,
        legacyHeaders: false,
        statusCode: HTTP_STATUS.TOO_MANY_REQUESTS,
        message: {
          success: false,
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests',
        },
      })
    );
    app.get('/ping', (_req: Request, res: Response) => {
      res.status(200).json({ ok: true });
    });

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };

    try {
      const r1 = await fetch(`http://127.0.0.1:${port}/ping`);
      const r2 = await fetch(`http://127.0.0.1:${port}/ping`);
      const r3 = await fetch(`http://127.0.0.1:${port}/ping`);
      assert.equal(r1.status, 200);
      assert.equal(r2.status, 200);
      assert.equal(r3.status, 429);
      const body3 = (await r3.json()) as { code: string };
      assert.equal(body3.code, 'RATE_LIMIT_EXCEEDED');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('rejects non-string / NoSQL operator payloads on LogoutSchema and handles non-string safely in AuthService.logout', async () => {
    const operatorAttempt = LogoutSchema.safeParse({ refreshToken: { $ne: '' } });
    assert.equal(operatorAttempt.success, false);

    const extraFieldAttempt = LogoutSchema.safeParse({ refreshToken: 'abc123', role: 'ADMIN' });
    assert.equal(extraFieldAttempt.success, false);

    const validEmpty = LogoutSchema.safeParse({});
    assert.equal(validEmpty.success, true);

    let revokedCount = 0;
    const svc = new AuthService({
      revokeSessionByHash: async () => {
        revokedCount += 1;
      },
    } as never);

    // Defensive runtime guard prevents TypeError even if called directly with non-string input
    await svc.logout({ $ne: '' } as unknown as string);
    assert.equal(revokedCount, 0);
  });

  it('enforces strict 24-hex ObjectId parameter validation on destination and admin business routes', () => {
    assert.equal(DestinationIdParamSchema.safeParse({ id: 'invalid-id' }).success, false);
    assert.equal(
      DestinationIdParamSchema.safeParse({ id: '507f1f77bcf86cd799439011' }).success,
      true
    );
    assert.equal(BusinessIdParamSchema.safeParse({ businessId: 'bad-id' }).success, false);
    assert.equal(
      BusinessIdParamSchema.safeParse({ businessId: '507f1f77bcf86cd799439011' }).success,
      true
    );
  });

  it('validates production environment requirements and errorHandler JSON contract', () => {
    const validProd = validateEnv({
      NODE_ENV: 'production',
      MONGO_URL: 'mongodb+srv://cluster.example.mongodb.net/keram',
      CLIENT_URL: 'https://mytravelroad.example.com',
      JWT_ACCESS_SECRET: '0123456789abcdef4321dcba8765fedc0f1e2d3c4b5a69788796a5b4c3d2e1f0',
    });
    assert.equal(validProd.isProduction, true);
    assert.equal(validProd.isTest, false);

    let capturedStatus = 0;
    let capturedJson: Record<string, unknown> | undefined;
    const mockRes = {
      status(code: number) {
        capturedStatus = code;
        return this;
      },
      json(payload: Record<string, unknown>) {
        capturedJson = payload;
      },
    } as unknown as Response;

    errorHandler(new Error('Unexpected upstream timeout'), {} as Request, mockRes, () => {});
    assert.equal(capturedStatus, 500);
    assert.equal(capturedJson?.success, false);
    assert.equal(capturedJson?.code, 'INTERNAL_SERVER_ERROR');
  });
});
