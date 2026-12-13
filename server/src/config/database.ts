import mongoose from 'mongoose';
import { config } from './env.config.js';
import type { DatabaseHealthStatus } from '@keram/shared-types';

export class DatabaseManager {
  private static instance: DatabaseManager;
  private isConnecting = false;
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

  private sanitizeUri(uri: string): string {
    // Strip username/password credentials from log outputs
    return uri.replace(/\/\/[^:]+:[^@]+@/, '//***:***@');
  }

  private setupListeners(): void {
    mongoose.connection.on('connected', () => {
      this.isConnected = true;
      this.isConnecting = false;
      console.log('✅ [Database] MongoDB connection established successfully');
    });

    mongoose.connection.on('disconnected', () => {
      this.isConnected = false;
      this.isConnecting = false;
      console.warn('⚠️ [Database] MongoDB disconnected');
    });

    mongoose.connection.on('error', (err: Error) => {
      this.isConnected = false;
      this.isConnecting = false;
      console.error('❌ [Database] MongoDB connection error:', err.message);
    });
  }

  /**
   * Connect to MongoDB.
   * Throws an error on initial connection failure to prevent the app from accepting requests.
   */
  public async connect(customUri?: string): Promise<void> {
    const uri = customUri || config.mongoUrl;

    // Prevent duplicate connection initialization
    if (this.isConnected || mongoose.connection.readyState === 1) {
      console.log('ℹ️ [Database] Connection already active. Skipping duplicate initialization.');
      return;
    }

    if (this.isConnecting) {
      console.log('ℹ️ [Database] Connection attempt already in progress.');
      return;
    }

    this.isConnecting = true;
    const sanitizedUri = this.sanitizeUri(uri);
    console.log(`🔌 [Database] Connecting to MongoDB: ${sanitizedUri}`);

    try {
      await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 5000,
        socketTimeoutMS: config.mongoPool.socketTimeoutMS,
        maxPoolSize: config.mongoPool.maxPoolSize,
        minPoolSize: config.mongoPool.minPoolSize,
        autoIndex: config.isDevelopment,
      });
      this.isConnected = true;
      this.isConnecting = false;
    } catch (err: unknown) {
      this.isConnected = false;
      this.isConnecting = false;
      const message = err instanceof Error ? err.message : 'Unknown database error';
      console.error(`❌ [Database] Initial connection failed to ${sanitizedUri}: ${message}`);
      // Throw error to fail-fast and prevent accepting requests
      throw new Error(`Database connection failed: ${message}`);
    }
  }

  /**
   * Graceful shutdown of Mongoose connection
   */
  public async disconnect(): Promise<void> {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
      this.isConnected = false;
      this.isConnecting = false;
      console.log('🔌 [Database] MongoDB connection closed gracefully');
    }
  }

  /**
   * Safe status reporting without credentials
   */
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
