import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import { createApp } from '../src/app.js';

describe('Task 7 & 8: Health Endpoint (GET /api/v1/health)', () => {
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const address = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('should return HTTP 200 with service status, database state, environment, and timestamp', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(res.status, 200);

    const body = await res.json();
    assert.equal(body.success, true);
    assert.ok(body.data);

    // Verify required fields
    assert.equal(body.data.service, 'keram-backend-api');
    assert.ok(['ok', 'degraded'].includes(body.data.status));
    assert.ok(typeof body.data.environment === 'string');
    assert.ok(typeof body.data.uptime === 'number');
    assert.ok(typeof body.data.timestamp === 'string');

    // Verify database health status
    assert.ok(body.data.database);
    assert.ok(['connected', 'disconnected', 'connecting', 'error'].includes(body.data.database.status));
    assert.ok(typeof body.data.database.readyState === 'number');

    // Security Check: Ensure NO secrets or credentials in output
    const rawString = JSON.stringify(body);
    assert.ok(!rawString.includes('password'));
    assert.ok(!rawString.includes('mongodb://'));
    assert.ok(!rawString.includes('mongodb+srv://'));
  });
});
