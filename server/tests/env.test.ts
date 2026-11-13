import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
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
});
