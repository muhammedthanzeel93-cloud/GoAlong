import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { validateEnv } from '../src/config/env.config.js';

describe('Task 2 & 8: Environment Variable Validation (Zod)', () => {
  it('should successfully validate and parse valid environment variables', () => {
    const validEnv = {
      PORT: '5000',
      NODE_ENV: 'development',
      MONGO_URL: 'mongodb://localhost:27017/keram_test_db',
      CLIENT_URL: 'http://localhost:3000',
      CORS_ORIGINS: 'http://localhost:3000,http://localhost:3001',
    };

    const config = validateEnv(validEnv);
    assert.equal(config.port, 5000);
    assert.equal(config.env, 'development');
    assert.equal(config.isDevelopment, true);
    assert.equal(config.isProduction, false);
    assert.equal(config.mongoUrl, 'mongodb://localhost:27017/keram_test_db');
    assert.ok(config.corsOrigins.includes('http://localhost:3000'));
    assert.ok(config.corsOrigins.includes('http://localhost:3001'));
  });

  it('should fail fast when MONGO_URL is missing in production', () => {
    const invalidEnv = {
      PORT: '5000',
      NODE_ENV: 'production',
      CLIENT_URL: 'http://localhost:3000',
    };

    assert.throws(
      () => {
        validateEnv(invalidEnv as Record<string, unknown>);
      },
      (err: Error) => {
        assert.ok(err.message.includes('MONGO_URL is required in production environment'));
        return true;
      }
    );
  });

  it('should fail fast when MONGO_URL is not a valid mongodb protocol', () => {
    const invalidEnv = {
      PORT: '5000',
      NODE_ENV: 'development',
      MONGO_URL: 'postgres://localhost:5432/db',
      CLIENT_URL: 'http://localhost:3000',
    };

    assert.throws(
      () => {
        validateEnv(invalidEnv as Record<string, unknown>);
      },
      (err: Error) => {
        assert.ok(err.message.includes('MONGO_URL must be a valid MongoDB connection string'));
        return true;
      }
    );
  });

  it('should fail fast when CLIENT_URL is not a valid URL', () => {
    const invalidEnv = {
      PORT: '5000',
      NODE_ENV: 'development',
      MONGO_URL: 'mongodb://localhost:27017/test',
      CLIENT_URL: 'not-a-valid-url',
    };

    assert.throws(
      () => {
        validateEnv(invalidEnv as Record<string, unknown>);
      },
      (err: Error) => {
        assert.ok(err.message.includes('CLIENT_URL must be a valid URL'));
        return true;
      }
    );
  });

  it('should apply defaults for optional variables', () => {
    const minimalEnv = {
      MONGO_URL: 'mongodb://localhost:27017/test',
    };

    const config = validateEnv(minimalEnv as Record<string, unknown>);
    assert.equal(config.port, 5000);
    assert.equal(config.env, 'development');
    assert.equal(config.clientUrl, 'http://localhost:3000');
  });

  it('should apply local database default when MONGO_URL is omitted in development mode', () => {
    const devEnv = {
      NODE_ENV: 'development',
    };

    const config = validateEnv(devEnv as Record<string, unknown>);
    assert.equal(config.mongoUrl, 'mongodb://localhost:27017/keram_tourism_db');
  });

  it('rejects production when JWT_ACCESS_SECRET is missing', () => {
    assert.throws(() => validateEnv({ NODE_ENV: 'production', MONGO_URL: 'mongodb://localhost/test' }), /JWT_ACCESS_SECRET/);
  });

  it('rejects the known development JWT secret in production', () => {
    const secret = 'development-insecure-jwt-access-secret-32-chars-long!';
    let logged = '';
    const originalError = console.error;
    console.error = (...args: unknown[]) => { logged += args.join(' '); };
    try {
      assert.throws(() => validateEnv({
        NODE_ENV: 'production', MONGO_URL: 'mongodb://localhost/test', JWT_ACCESS_SECRET: secret,
      }), (error: Error) => {
        assert.match(error.message, /JWT_ACCESS_SECRET/);
        assert.equal(error.message.includes(secret), false);
        return true;
      });
    } finally {
      console.error = originalError;
    }
    assert.equal(logged.includes(secret), false);
  });

  it('rejects production secrets that do not encode 256 bits', () => {
    assert.throws(() => validateEnv({
      NODE_ENV: 'production', MONGO_URL: 'mongodb://localhost/test', JWT_ACCESS_SECRET: 'a'.repeat(64),
    }), /JWT_ACCESS_SECRET/);
  });

  it('rejects recognizable placeholder secrets in production', () => {
    const placeholders = [
      'replace_me_with_a_secure_random_secret',
      '0123456789abcdef'.repeat(4),
    ];
    for (const secret of placeholders) {
      assert.throws(() => validateEnv({
        NODE_ENV: 'production', MONGO_URL: 'mongodb://localhost/test', JWT_ACCESS_SECRET: secret,
      }), /JWT_ACCESS_SECRET/);
    }
  });

  it('accepts a cryptographically random 256-bit production secret', () => {
    const secret = crypto.randomBytes(32).toString('hex');
    const config = validateEnv({ NODE_ENV: 'production', MONGO_URL: 'mongodb://localhost/test', JWT_ACCESS_SECRET: secret });
    assert.equal(config.jwt.accessSecret, secret);
  });

  it('retains a local development JWT secret fallback', () => {
    const config = validateEnv({ NODE_ENV: 'development' });
    assert.equal(config.jwt.accessSecret, 'development-insecure-jwt-access-secret-32-chars-long!');
  });

  it('fails startup when production JWT_ACCESS_SECRET is missing', () => {
    const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'production', MONGO_URL: 'mongodb://localhost/test' };
    delete env.JWT_ACCESS_SECRET;
    const modulePath = path.resolve(__dirname, '../src/config/env.config.js');
    const result = spawnSync(process.execPath, ['-e', `require(${JSON.stringify(modulePath)})`], {
      cwd: os.tmpdir(), env, encoding: 'utf8',
    });
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}${result.stderr}`, /JWT_ACCESS_SECRET/);
  });

  it('fails startup on the known development secret without logging its value', () => {
    const secret = 'development-insecure-jwt-access-secret-32-chars-long!';
    const env = { ...process.env, NODE_ENV: 'production', MONGO_URL: 'mongodb://localhost/test', JWT_ACCESS_SECRET: secret };
    const modulePath = path.resolve(__dirname, '../src/config/env.config.js');
    const result = spawnSync(process.execPath, ['-e', `require(${JSON.stringify(modulePath)})`], {
      cwd: os.tmpdir(), env, encoding: 'utf8',
    });
    const output = `${result.stdout}${result.stderr}`;
    assert.notEqual(result.status, 0);
    assert.match(output, /JWT_ACCESS_SECRET/);
    assert.equal(output.includes(secret), false);
  });
});
