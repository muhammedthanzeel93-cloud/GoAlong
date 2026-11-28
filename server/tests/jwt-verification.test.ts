import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { config } from '../src/config/env.config.js';
import { validateEnv } from '../src/config/env.config.js';
import { verifyAccessToken } from '../src/shared/utils/jwt.util.js';
import { UnauthorizedError } from '../src/shared/errors/unauthorized.error.js';

const token = (claims: { issuer?: string; audience?: string; expiresIn?: number; algorithm?: jwt.Algorithm } = {}) =>
  jwt.sign({ accountType: 'tourist', type: 'access' }, config.jwt.accessSecret, {
    algorithm: claims.algorithm ?? 'HS256',
    issuer: claims.issuer ?? config.jwt.issuer,
    audience: claims.audience ?? config.jwt.audience,
    subject: 'account-id',
    expiresIn: claims.expiresIn ?? 60,
  });

describe('JWT access-token verification claims', () => {
  it('rejects invalid signatures', () => {
    const valid = token();
    const tampered = `${valid.slice(0, -1)}${valid.endsWith('a') ? 'b' : 'a'}`;
    assert.throws(() => verifyAccessToken(tampered), UnauthorizedError);
  });

  it('rejects an incorrect issuer', () => {
    assert.throws(() => verifyAccessToken(token({ issuer: 'unexpected-issuer' })), UnauthorizedError);
  });

  it('rejects an incorrect audience', () => {
    assert.throws(() => verifyAccessToken(token({ audience: 'unexpected-audience' })), UnauthorizedError);
  });

  it('rejects expired tokens', () => {
    assert.throws(() => verifyAccessToken(token({ expiresIn: -1 })), UnauthorizedError);
  });

  it('rejects algorithms outside the configured HS256 allowlist', () => {
    assert.throws(() => verifyAccessToken(token({ algorithm: 'HS384' })), UnauthorizedError);
  });

  it('does not accept a token forged with the former development secret against production configuration', () => {
    const knownDevelopmentSecret = 'development-insecure-jwt-access-secret-32-chars-long!';
    const production = validateEnv({
      NODE_ENV: 'production',
      MONGO_URL: 'mongodb://localhost/test',
      JWT_ACCESS_SECRET: '8f2c6b4d7a9e0c1f3b5d6a8c2e4f70918b3d5c7a9e1f2b4d6c8a0e3f5b7d9c1a',
    });
    const forged = jwt.sign({ accountType: 'admin', type: 'access' }, knownDevelopmentSecret, {
      algorithm: 'HS256',
      issuer: production.jwt.issuer,
      audience: production.jwt.audience,
      subject: 'target-admin-account',
      expiresIn: '15m',
    });

    assert.throws(() => jwt.verify(forged, production.jwt.accessSecret, {
      algorithms: ['HS256'],
      issuer: production.jwt.issuer,
      audience: production.jwt.audience,
    }));
  });
});
