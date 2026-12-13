import type { MobileAuthTokensDTO, MobileRefreshResponseDTO } from '@keram/shared-types';
import { SECURE_STORAGE_KEYS, type ISecureStorageAdapter } from './secure-storage';

export interface TokenManagerDeps {
  storage: ISecureStorageAdapter;
  requestRefresh: (refreshToken: string) => Promise<MobileRefreshResponseDTO>;
  onSessionExpired?: () => void;
}

/**
 * Manages mobile session tokens securely:
 * - Access token is kept strictly in memory (never written to AsyncStorage or SecureStore)
 * - Refresh token is stored exclusively in device SecureStore
 * - Concurrent 401 refresh triggers coalesce into a single in-flight network request
 */
export class TokenManager {
  private accessToken: string | null = null;
  private inFlightRefresh: Promise<string | null> | null = null;

  constructor(private readonly deps: TokenManagerDeps) {}

  public getAccessToken(): string | null {
    return this.accessToken;
  }

  public async setSessionTokens(tokens: MobileAuthTokensDTO): Promise<void> {
    this.accessToken = tokens.accessToken;
    await this.deps.storage.setItemAsync(SECURE_STORAGE_KEYS.REFRESH_TOKEN, tokens.refreshToken);
  }

  public async clearSession(notifyExpired = false): Promise<void> {
    this.accessToken = null;
    await this.deps.storage.deleteItemAsync(SECURE_STORAGE_KEYS.REFRESH_TOKEN);
    if (notifyExpired) {
      this.deps.onSessionExpired?.();
    }
  }

  public async bootstrapSession(): Promise<string | null> {
    const storedRefresh = await this.deps.storage.getItemAsync(SECURE_STORAGE_KEYS.REFRESH_TOKEN);
    if (!storedRefresh) {
      this.accessToken = null;
      return null;
    }
    return this.refreshAccessToken();
  }

  public async refreshAccessToken(): Promise<string | null> {
    if (this.inFlightRefresh) {
      return this.inFlightRefresh;
    }

    this.inFlightRefresh = this.executeSingleFlightRefresh().finally(() => {
      this.inFlightRefresh = null;
    });

    return this.inFlightRefresh;
  }

  private async executeSingleFlightRefresh(): Promise<string | null> {
    const currentRefreshToken = await this.deps.storage.getItemAsync(
      SECURE_STORAGE_KEYS.REFRESH_TOKEN
    );

    if (!currentRefreshToken) {
      await this.clearSession(true);
      return null;
    }

    try {
      const result = await this.deps.requestRefresh(currentRefreshToken);
      if (!result?.tokens?.accessToken || !result?.tokens?.refreshToken) {
        await this.clearSession(true);
        return null;
      }

      // Persist rotated refresh token and update in-memory access token
      await this.deps.storage.setItemAsync(
        SECURE_STORAGE_KEYS.REFRESH_TOKEN,
        result.tokens.refreshToken
      );
      this.accessToken = result.tokens.accessToken;
      return this.accessToken;
    } catch {
      await this.clearSession(true);
      return null;
    }
  }

  public async logout(requestLogout: (refreshToken: string | null) => Promise<void>): Promise<void> {
    const storedRefresh = await this.deps.storage.getItemAsync(SECURE_STORAGE_KEYS.REFRESH_TOKEN);
    try {
      await requestLogout(storedRefresh);
    } catch {
      // Best-effort server revocation: always clear local session credentials cleanly
    } finally {
      this.accessToken = null;
      await this.deps.storage.deleteItemAsync(SECURE_STORAGE_KEYS.REFRESH_TOKEN);
      await this.deps.storage.deleteItemAsync(SECURE_STORAGE_KEYS.ACTIVE_CHECKOUT_RECOVERY);
    }
  }
}
