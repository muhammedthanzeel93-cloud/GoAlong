export interface MulticastPushMessage {
  tokens: string[];
  title: string;
  body: string;
  data: Record<string, string>;
  badgeCount?: number;
}

export interface MulticastPushResult {
  successCount: number;
  failureCount: number;
  invalidTokens: string[];
  transientErrors: Array<{ token: string; code: string }>;
  providerUnavailable?: boolean;
}

export interface INotificationProvider {
  isConfigured(): boolean;
  sendMulticast(message: MulticastPushMessage): Promise<MulticastPushResult>;
}
