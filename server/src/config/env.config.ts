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
}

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
  };
};

export const config = validateEnv(process.env);
