import fs from 'node:fs';
import { cert, getApps, initializeApp, type App, type ServiceAccount } from 'firebase-admin/app';
import { getMessaging, type MulticastMessage } from 'firebase-admin/messaging';
import { config } from '../../../config/env.config.js';
import type {
  INotificationProvider,
  MulticastPushMessage,
  MulticastPushResult,
} from './notification-provider.interface.js';

export interface FirebaseMessagingClientLike {
  sendEachForMulticast(message: MulticastMessage): Promise<{
    successCount: number;
    failureCount: number;
    responses: Array<{
      success: boolean;
      error?: { code?: string; message?: string };
    }>;
  }>;
}

export interface FirebaseProviderOptions {
  messagingClient?: FirebaseMessagingClientLike;
  timeoutMs?: number;
  firebaseConfig?: {
    projectId?: string;
    clientEmail?: string;
    privateKey?: string;
    serviceAccountPath?: string;
  };
}

const PERMANENT_TOKEN_ERROR_CODES = new Set<string>([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

export class FirebaseNotificationProvider implements INotificationProvider {
  private readonly overrideClient?: FirebaseMessagingClientLike;
  private readonly timeoutMs: number;
  private readonly firebaseCfg: {
    projectId?: string;
    clientEmail?: string;
    privateKey?: string;
    serviceAccountPath?: string;
  };
  private cachedApp: App | null = null;

  constructor(options: FirebaseProviderOptions = {}) {
    this.overrideClient = options.messagingClient;
    this.timeoutMs = Math.max(10, options.timeoutMs ?? 10_000);
    this.firebaseCfg = options.firebaseConfig ?? config.firebase;
  }

  public isConfigured(): boolean {
    if (this.overrideClient) return true;
    const hasEnvFields = Boolean(
      this.firebaseCfg.projectId &&
        this.firebaseCfg.clientEmail &&
        this.firebaseCfg.privateKey
    );
    const hasPath = Boolean(
      this.firebaseCfg.serviceAccountPath &&
        fs.existsSync(this.firebaseCfg.serviceAccountPath)
    );
    return hasEnvFields || hasPath;
  }

  private resolveMessagingClient(): FirebaseMessagingClientLike | null {
    if (this.overrideClient) {
      return this.overrideClient;
    }

    if (!this.isConfigured()) {
      return null;
    }

    if (!this.cachedApp) {
      const existingApps = getApps();
      if (existingApps.length > 0) {
        this.cachedApp = existingApps[0];
      } else if (
        this.firebaseCfg.projectId &&
        this.firebaseCfg.clientEmail &&
        this.firebaseCfg.privateKey
      ) {
        this.cachedApp = initializeApp({
          credential: cert({
            projectId: this.firebaseCfg.projectId,
            clientEmail: this.firebaseCfg.clientEmail,
            privateKey: this.firebaseCfg.privateKey,
          }),
        });
      } else if (this.firebaseCfg.serviceAccountPath) {
        const rawJson = fs.readFileSync(this.firebaseCfg.serviceAccountPath, 'utf8');
        const serviceAccount = JSON.parse(rawJson) as ServiceAccount;
        this.cachedApp = initializeApp({
          credential: cert(serviceAccount),
        });
      }
    }

    if (!this.cachedApp) {
      return null;
    }

    return getMessaging(this.cachedApp) as unknown as FirebaseMessagingClientLike;
  }

  public async sendMulticast(
    message: MulticastPushMessage
  ): Promise<MulticastPushResult> {
    if (message.tokens.length === 0) {
      return {
        successCount: 0,
        failureCount: 0,
        invalidTokens: [],
        transientErrors: [],
      };
    }

    const client = this.resolveMessagingClient();
    if (!client) {
      return {
        successCount: 0,
        failureCount: message.tokens.length,
        invalidTokens: [],
        transientErrors: message.tokens.map((token) => ({
          token,
          code: 'NOTIFICATION_PROVIDER_UNCONFIGURED',
        })),
        providerUnavailable: true,
      };
    }

    const payload: MulticastMessage = {
      tokens: message.tokens,
      notification: {
        title: message.title,
        body: message.body,
      },
      data: message.data,
      android: {
        priority: 'high',
        notification: {
          channelId: 'keram_default',
          sound: 'default',
        },
      },
      apns: {
        payload: {
          aps: {
            sound: 'default',
            ...(typeof message.badgeCount === 'number'
              ? { badge: Math.max(0, message.badgeCount) }
              : {}),
          },
        },
      },
    };

    try {
      const fcmTimeoutMs = this.timeoutMs;
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      const response = await Promise.race([
        client.sendEachForMulticast(payload),
        new Promise<never>((_, reject) => {
          timeoutHandle = setTimeout(() => {
            const timeoutErr = new Error(`FCM request timed out after ${fcmTimeoutMs}ms`) as Error & {
              code?: string;
            };
            timeoutErr.code = 'FCM_TIMEOUT';
            reject(timeoutErr);
          }, fcmTimeoutMs);
        }),
      ]).finally(() => {
        if (timeoutHandle !== undefined) {
          clearTimeout(timeoutHandle);
        }
      });
      const invalidTokens: string[] = [];
      const transientErrors: Array<{ token: string; code: string }> = [];

      response.responses.forEach((item, index) => {
        if (item.success) return;
        const token = message.tokens[index];
        const code = item.error?.code || 'MESSAGING_SEND_FAILED';
        if (PERMANENT_TOKEN_ERROR_CODES.has(code)) {
          invalidTokens.push(token);
        } else {
          transientErrors.push({ token, code });
        }
      });

      return {
        successCount: response.successCount,
        failureCount: response.failureCount,
        invalidTokens,
        transientErrors,
      };
    } catch (err) {
      const errCode =
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        typeof (err as { code?: unknown }).code === 'string'
          ? (err as { code: string }).code
          : 'FCM_TRANSPORT_ERROR';

      return {
        successCount: 0,
        failureCount: message.tokens.length,
        invalidTokens: [],
        transientErrors: message.tokens.map((token) => ({
          token,
          code: errCode,
        })),
      };
    }
  }
}

export const defaultFirebaseNotificationProvider =
  new FirebaseNotificationProvider();
