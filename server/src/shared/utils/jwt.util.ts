import jwt, { type JwtPayload } from 'jsonwebtoken';
import crypto from 'crypto';
import { config } from '../../config/env.config.js';
import { UnauthorizedError } from '../errors/unauthorized.error.js';

export interface JwtAccessTokenPayload extends JwtPayload {
  sub: string;
  accountType: string;
  type: 'access';
  jti: string;
  iss: string;
  aud: string;
  exp: number;
  iat: number;
}

/**
 * Generates a short-lived, signed JWT access token using HS256.
 */
export const generateAccessToken = (payload: {
  accountId: string;
  accountType: string;
}): string => {
  const jwtId = crypto.randomUUID();

  return jwt.sign(
    {
      accountType: payload.accountType,
      type: 'access',
    },
    config.jwt.accessSecret,
    {
      algorithm: 'HS256',
      expiresIn: config.jwt.accessExpiresIn as unknown as jwt.SignOptions['expiresIn'],
      issuer: config.jwt.issuer,
      audience: config.jwt.audience,
      subject: payload.accountId,
      jwtid: jwtId,
    }
  );
};

/**
 * Verifies and decodes an access token.
 * Strictly verifies signature, issuer, audience, expiration, algorithm, and token type.
 */
export const verifyAccessToken = (token: string): JwtAccessTokenPayload => {
  try {
    const decoded = jwt.verify(token, config.jwt.accessSecret, {
      algorithms: ['HS256'],
      issuer: config.jwt.issuer,
      audience: config.jwt.audience,
    }) as JwtAccessTokenPayload;

    if (decoded.type !== 'access') {
      throw new UnauthorizedError('Invalid token type');
    }

    if (!decoded.sub) {
      throw new UnauthorizedError('Token subject (sub) missing');
    }

    return decoded;
  } catch (error: unknown) {
    if (error instanceof UnauthorizedError) {
      throw error;
    }

    const err = error as Error;
    if (err.name === 'TokenExpiredError') {
      throw new UnauthorizedError('Access token has expired');
    }
    if (err.name === 'JsonWebTokenError') {
      throw new UnauthorizedError(`Invalid access token: ${err.message}`);
    }

    throw new UnauthorizedError('Failed to authenticate access token');
  }
};

/**
 * Computes a SHA-256 hexadecimal hash of a refresh token.
 */
export const hashRefreshToken = (token: string): string => {
  return crypto.createHash('sha256').update(token.trim()).digest('hex');
};

/**
 * Generates a cryptographically secure random refresh token and its SHA-256 hash.
 */
export const generateRefreshToken = (): { token: string; hash: string } => {
  // 40 random bytes produces an 80-character hex string
  const token = crypto.randomBytes(40).toString('hex');
  const hash = hashRefreshToken(token);
  return { token, hash };
};
