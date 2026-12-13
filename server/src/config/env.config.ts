import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'path';

const isStrongProductionJwtSecret = (secret: string | undefined): boolean => {
  if (!secret || !/^[a-fA-F0-9]{64}$/.test(secret)) return false;
  const normalized = secret.toLowerCase();
  const knownPlaceholders = new Set([
    '0123456789abcdef'.repeat(4),
    'fedcba9876543210'.repeat(4),
    'deadbeef'.repeat(8),
    'cafebabe'.repeat(8),
  ]);
  if (knownPlaceholders.has(normalized)) return false;
  if (/^([a-f0-9]{1,32})\1+$/.test(normalized)) return false;
  const frequencies = new Map<string, number>();
  for (const character of normalized) {
    frequencies.set(character, (frequencies.get(character) ?? 0) + 1);
  }
  const entropy = [...frequencies.values()].reduce((sum, count) => {
    const probability = count / secret.length;
    return sum - probability * Math.log2(probability);
  }, 0);
  return frequencies.size >= 12 && entropy >= 3.5;
};

// Load environment variables from .env in server directory or root
dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), 'server/.env') });

export const EnvSchema = z
  .object({
    PORT: z.coerce.number().int().positive().default(5000),
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    MONGO_URL: z
      .string()
      .optional()
      .refine(
        (val) => !val || val.startsWith('mongodb://') || val.startsWith('mongodb+srv://'),
        'MONGO_URL must be a valid MongoDB connection string starting with mongodb:// or mongodb+srv://'
      ),
    CLIENT_URL: z.string().url('CLIENT_URL must be a valid URL').default('http://localhost:3000'),
    CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:3001,http://localhost:3002'),
    // Local development keeps a predictable fallback for convenience. Production
    // validation below requires a caller-supplied 256-bit hexadecimal secret.
    JWT_ACCESS_SECRET: z.string().optional(),
    JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
    JWT_ISSUER: z.string().default('keram-auth-service'),
    JWT_AUDIENCE: z.string().default('keram-platform'),
    REFRESH_TOKEN_EXPIRES_IN_DAYS: z.coerce.number().int().positive().default(7),
    INVENTORY_HOLD_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    RAZORPAY_KEY_ID: z.string().trim().optional(),
    RAZORPAY_KEY_SECRET: z.string().trim().optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().trim().optional(),
    PAYMENT_PROVIDER_BASE_URL: z
      .string()
      .url()
      .default('https://api.razorpay.com/v1'),
    FIREBASE_PROJECT_ID: z.string().trim().optional(),
    FIREBASE_CLIENT_EMAIL: z.string().trim().optional(),
    FIREBASE_PRIVATE_KEY: z.string().optional(),
    FIREBASE_SERVICE_ACCOUNT_PATH: z.string().trim().optional(),
    TRUST_PROXY: z
      .string()
      .trim()
      .default('false')
      .refine(
        (val) => val.toLowerCase() !== 'true',
        'TRUST_PROXY must not be unconstrained "true"; set a hop count (e.g. "1") or explicit proxy/subnet list'
      ),
    MONGO_MAX_POOL_SIZE: z.coerce.number().int().min(5).max(100).default(20),
    MONGO_MIN_POOL_SIZE: z.coerce.number().int().min(0).max(20).default(2),
    MONGO_SOCKET_TIMEOUT_MS: z.coerce.number().int().min(5000).max(120000).default(30000),
    REDIS_URL: z
      .string()
      .trim()
      .optional()
      .refine(
        (val) => !val || val.startsWith('redis://') || val.startsWith('rediss://'),
        'REDIS_URL must start with redis:// or rediss://'
      ),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).optional(),
    LOG_FORMAT: z.enum(['json', 'pretty']).optional(),
    SENTRY_DSN: z
      .string()
      .trim()
      .optional()
      .refine(
        (val) => !val || /^https?:\/\/.+/.test(val),
        'SENTRY_DSN must be a valid HTTP(S) URL'
      ),
    SENTRY_ENVIRONMENT: z.string().trim().optional(),
  })
  .refine(
    (data) => {
      // In production, MONGO_URL must be explicitly configured
      if (data.NODE_ENV === 'production' && !data.MONGO_URL) {
        return false;
      }
      return true;
    },
    {
      message: 'MONGO_URL is required in production environment',
      path: ['MONGO_URL'],
    }
  )
  .refine(
    (data) => {
      if (data.NODE_ENV !== 'production') return true;
      return isStrongProductionJwtSecret(data.JWT_ACCESS_SECRET);
    },
    {
      message: 'JWT_ACCESS_SECRET must be explicitly configured as 64 hexadecimal characters (256 bits) in production',
      path: ['JWT_ACCESS_SECRET'],
    }
  )
  .refine(
    (data) => {
      if (data.NODE_ENV !== 'production') return true;
      const placeholders = [
        data.RAZORPAY_KEY_ID,
        data.RAZORPAY_KEY_SECRET,
        data.RAZORPAY_WEBHOOK_SECRET,
      ];
      return !placeholders.some((val) => Boolean(val && val.includes('placeholder')));
    },
    {
      message: 'Razorpay placeholder secrets must not be used in production environment',
      path: ['RAZORPAY_KEY_SECRET'],
    }
  )
  .refine(
    (data) => {
      if (data.NODE_ENV !== 'production') return true;
      const fbValues = [data.FIREBASE_PROJECT_ID, data.FIREBASE_CLIENT_EMAIL, data.FIREBASE_PRIVATE_KEY];
      return !fbValues.some((val) =>
        Boolean(val && (val.includes('placeholder') || val.includes('YOUR_DEVELOPMENT_PRIVATE_KEY')))
      );
    },
    {
      message: 'Firebase placeholder credentials must not be used in production environment',
      path: ['FIREBASE_PRIVATE_KEY'],
    }
  );

export type RawEnv = z.infer<typeof EnvSchema>;

export interface AppConfig {
  port: number;
  env: 'development' | 'production' | 'test';
  isProduction: boolean;
  isDevelopment: boolean;
  isTest: boolean;
  mongoUrl: string;
  clientUrl: string;
  corsOrigins: string[];
  jwt: {
    accessSecret: string;
    accessExpiresIn: string;
    issuer: string;
    audience: string;
    refreshExpiresInDays: number;
  };
  bookingHoldTtlSeconds: number;
  razorpay: {
    keyId: string | undefined;
    keySecret: string | undefined;
    webhookSecret: string | undefined;
    baseUrl: string;
  };
  firebase: {
    projectId: string | undefined;
    clientEmail: string | undefined;
    privateKey: string | undefined;
    serviceAccountPath: string | undefined;
  };
  trustProxy: boolean | number | string;
  mongoPool: {
    maxPoolSize: number;
    minPoolSize: number;
    socketTimeoutMS: number;
  };
  redisUrl: string | undefined;
  observability: {
    logLevel: 'debug' | 'info' | 'warn' | 'error';
    logFormat: 'json' | 'pretty';
    sentryDsn: string | undefined;
    sentryEnvironment: string;
  };
}

const parseTrustProxy = (raw: string): boolean | number | string => {
  const normalized = raw.trim();
  if (normalized === '' || normalized.toLowerCase() === 'false' || normalized === '0') {
    return false;
  }
  if (/^\d+$/.test(normalized)) {
    return Number.parseInt(normalized, 10);
  }
  return normalized;
};

export const validateEnv = (envInput: Record<string, unknown> = process.env): AppConfig => {
  const result = EnvSchema.safeParse(envInput);

  if (!result.success) {
    const formattedErrors = result.error.errors.map((e) => `  - ${e.path.join('.')}: ${e.message}`).join('\n');
    console.error('❌ [Config] Environment variable validation failed:\n' + formattedErrors);
    throw new Error(`Environment validation failed. Please check your configuration:\n${formattedErrors}`);
  }

  const {
    PORT,
    NODE_ENV,
    MONGO_URL,
    CLIENT_URL,
    CORS_ORIGINS,
    JWT_ACCESS_SECRET,
    JWT_ACCESS_EXPIRES_IN,
    JWT_ISSUER,
    JWT_AUDIENCE,
    REFRESH_TOKEN_EXPIRES_IN_DAYS,
    INVENTORY_HOLD_TTL_SECONDS,
    RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET,
    PAYMENT_PROVIDER_BASE_URL,
    FIREBASE_PROJECT_ID,
    FIREBASE_CLIENT_EMAIL,
    FIREBASE_PRIVATE_KEY,
    FIREBASE_SERVICE_ACCOUNT_PATH,
    TRUST_PROXY,
    MONGO_MAX_POOL_SIZE,
    MONGO_MIN_POOL_SIZE,
    MONGO_SOCKET_TIMEOUT_MS,
    REDIS_URL,
    LOG_LEVEL,
    LOG_FORMAT,
    SENTRY_DSN,
    SENTRY_ENVIRONMENT,
  } = result.data;
  const resolvedMongoUrl = MONGO_URL || 'mongodb://localhost:27017/keram_tourism_db';
  const resolvedJwtAccessSecret = JWT_ACCESS_SECRET ?? 'development-insecure-jwt-access-secret-32-chars-long!';

  // Parse CORS origins and ensure clientUrl is always included
  const parsedOrigins = CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (!parsedOrigins.includes(CLIENT_URL)) {
    parsedOrigins.push(CLIENT_URL);
  }

  return {
    port: PORT,
    env: NODE_ENV,
    isProduction: NODE_ENV === 'production',
    isDevelopment: NODE_ENV === 'development',
    isTest: NODE_ENV === 'test',
    mongoUrl: resolvedMongoUrl,
    clientUrl: CLIENT_URL,
    corsOrigins: parsedOrigins,
    jwt: {
      accessSecret: resolvedJwtAccessSecret,
      accessExpiresIn: JWT_ACCESS_EXPIRES_IN,
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      refreshExpiresInDays: REFRESH_TOKEN_EXPIRES_IN_DAYS,
    },
    bookingHoldTtlSeconds: INVENTORY_HOLD_TTL_SECONDS,
    razorpay: {
      keyId: RAZORPAY_KEY_ID || undefined,
      keySecret: RAZORPAY_KEY_SECRET || undefined,
      webhookSecret: RAZORPAY_WEBHOOK_SECRET || undefined,
      baseUrl: PAYMENT_PROVIDER_BASE_URL,
    },
    firebase: {
      projectId: FIREBASE_PROJECT_ID || undefined,
      clientEmail: FIREBASE_CLIENT_EMAIL || undefined,
      privateKey: FIREBASE_PRIVATE_KEY
        ? FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
        : undefined,
      serviceAccountPath: FIREBASE_SERVICE_ACCOUNT_PATH || undefined,
    },
    trustProxy: parseTrustProxy(TRUST_PROXY),
    mongoPool: {
      maxPoolSize: MONGO_MAX_POOL_SIZE,
      minPoolSize: Math.min(MONGO_MIN_POOL_SIZE, MONGO_MAX_POOL_SIZE),
      socketTimeoutMS: MONGO_SOCKET_TIMEOUT_MS,
    },
    redisUrl: REDIS_URL || undefined,
    observability: {
      logLevel: LOG_LEVEL ?? (NODE_ENV === 'test' ? 'warn' : 'info'),
      logFormat: LOG_FORMAT ?? (NODE_ENV === 'production' ? 'json' : 'pretty'),
      sentryDsn: SENTRY_DSN || undefined,
      sentryEnvironment: SENTRY_ENVIRONMENT || NODE_ENV,
    },
  };
};

export const config = validateEnv(process.env);
