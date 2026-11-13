import mongoose from 'mongoose';
import { config } from './env.config.js';
import type { DatabaseHealthStatus } from '@keram/shared-types';

export class DatabaseManager {
  private static instance: DatabaseManager;
  private isConnected = false;

  private constructor() {
    this.setupListeners();
  }

  public static getInstance(): DatabaseManager {
    if (!DatabaseManager.instance) {
      DatabaseManager.instance = new DatabaseManager();
    }
    return DatabaseManager.instance;
  }

  private setupListeners(): void {
    mongoose.connection.on('connected', () => {
      this.isConnected = true;
      console.log('✅ [Database] MongoDB connection established successfully');
    });

    mongoose.connection.on('disconnected', () => {
      this.isConnected = false;
      console.warn('⚠️ [Database] MongoDB disconnected');
    });

    mongoose.connection.on('error', (err) => {
      this.isConnected = false;
      console.error('❌ [Database] MongoDB connection error:', err.message);
    });
  }

  public async connect(): Promise<void> {
    if (this.isConnected) {
      return;
    }

    if (config.mongodbDebug) {
      mongoose.set('debug', true);
    }

    try {
      await mongoose.connect(config.mongodbUri, {
        serverSelectionTimeoutMS: 5000,
        autoIndex: config.env !== 'production',
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown database error';
      console.warn(`⚠️ [Database] MongoDB connection attempt failed: ${message}`);
      console.warn('⚠️ [Database] Server will continue operating in degraded database mode.');
    }
  }

  public async disconnect(): Promise<void> {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
      this.isConnected = false;
      console.log('🔌 [Database] MongoDB disconnected via clean shutdown');
    }
  }

  public getStatus(): DatabaseHealthStatus {
    const readyState = mongoose.connection.readyState;
    let status: DatabaseHealthStatus['status'];

    switch (readyState) {
      case 1:
        status = 'connected';
        break;
      case 2:
        status = 'connecting';
        break;
      case 0:
      case 3:
      default:
        status = 'disconnected';
        break;
    }

    return {
      status,
      readyState,
    };
  }
}

export const databaseManager = DatabaseManager.getInstance();
