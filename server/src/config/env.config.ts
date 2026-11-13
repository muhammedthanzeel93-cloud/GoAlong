import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

export interface AppConfig {
  env: 'development' | 'production' | 'test';
  port: number;
  host: string;
  corsOrigin: string[];
  mongodbUri: string;
  mongodbDebug: boolean;
}

const env = (process.env.NODE_ENV as AppConfig['env']) || 'development';
const port = parseInt(process.env.PORT || '5000', 10);
const host = process.env.HOST || 'localhost';

const corsOrigin = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((origin) => origin.trim())
  : ['http://localhost:3000', 'http://localhost:3001', 'http://localhost:3002'];

const mongodbUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/keram_tourism_db';
const mongodbDebug = process.env.MONGODB_DEBUG === 'true';

export const config: AppConfig = {
  env,
  port,
  host,
  corsOrigin,
  mongodbUri,
  mongodbDebug,
};
