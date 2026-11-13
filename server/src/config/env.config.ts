import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'path';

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
}

export const validateEnv = (envInput: Record<string, unknown> = process.env): AppConfig => {
  const result = EnvSchema.safeParse(envInput);

  if (!result.success) {
    const formattedErrors = result.error.errors.map((e) => `  - ${e.path.join('.')}: ${e.message}`).join('\n');
    console.error('❌ [Config] Environment variable validation failed:\n' + formattedErrors);
    throw new Error(`Environment validation failed. Please check your configuration:\n${formattedErrors}`);
  }

  const { PORT, NODE_ENV, MONGO_URL, CLIENT_URL, CORS_ORIGINS } = result.data;
  const resolvedMongoUrl = MONGO_URL || 'mongodb://localhost:27017/keram_tourism_db';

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
  };
};

export const config = validateEnv(process.env);
