import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ACCOUNT_TYPES } from '@keram/constants';
import { createApiClient, KeramApiClient, KeramApiError } from '@keram/api-client';
import type { MobileAuthAccountDTO } from '@keram/shared-types';
import { getMobileEnv } from '../config/env';
import { secureStorage } from './secure-storage';
import { TokenManager } from './token-manager';
import { defaultMobileNotificationAdapter } from '../services/notifications.adapter';
import { MobileNotificationCoordinator } from '../notifications/notification-coordinator';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

export interface AuthContextValue {
  status: AuthStatus;
  account: MobileAuthAccountDTO | null;
  profileName: string | null;
  authError: string | null;
  apiClient: KeramApiClient;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [account, setAccount] = useState<MobileAuthAccountDTO | null>(null);
  const [profileName, setProfileName] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const env = useMemo(() => getMobileEnv(), []);
  const refreshClientRef = useRef<KeramApiClient | null>(null);

  if (!refreshClientRef.current) {
    refreshClientRef.current = createApiClient({ baseUrl: env.apiUrl });
  }

  const handleSessionExpired = useCallback(() => {
    setAccount(null);
    setProfileName(null);
    setStatus('unauthenticated');
  }, []);

  const tokenManagerRef = useRef<TokenManager | null>(null);
  if (!tokenManagerRef.current) {
    tokenManagerRef.current = new TokenManager({
      storage: secureStorage,
      requestRefresh: async (refreshToken) => {
        const res = await refreshClientRef.current!.auth.refresh(refreshToken);
        return res.data;
      },
      onSessionExpired: handleSessionExpired,
    });
  }

  const apiClient = useMemo(
    () =>
      createApiClient({
        baseUrl: env.apiUrl,
        tokenProvider: {
          getAccessToken: () => tokenManagerRef.current!.getAccessToken(),
          refreshAccessToken: () => tokenManagerRef.current!.refreshAccessToken(),
        },
      }),
    [env.apiUrl]
  );

  useEffect(() => {
    let mounted = true;
    const restore = async () => {
      try {
        const accessToken = await tokenManagerRef.current!.bootstrapSession();
        if (!mounted) return;
        if (!accessToken) {
          setStatus('unauthenticated');
          return;
        }
        const meRes = await apiClient.auth.me();
        if (!mounted) return;
        if (meRes.data.account.accountType !== ACCOUNT_TYPES.TOURIST) {
          await tokenManagerRef.current!.clearSession(true);
          return;
        }
        setAccount(meRes.data.account);
        const profile = meRes.data.profile as { firstName?: string; lastName?: string } | null;
        setProfileName(
          profile?.firstName
            ? `${profile.firstName} ${profile.lastName ?? ''}`.trim()
            : meRes.data.account.email
        );
        setStatus('authenticated');
      } catch {
        if (!mounted) return;
        await tokenManagerRef.current!.clearSession(false);
        setAccount(null);
        setStatus('unauthenticated');
      }
    };
    void restore();
    return () => {
      mounted = false;
    };
  }, [apiClient]);

  const login = useCallback(
    async (email: string, password: string): Promise<boolean> => {
      setAuthError(null);
      try {
        const res = await refreshClientRef.current!.auth.login({
          email: email.trim().toLowerCase(),
          password,
        });

        if (res.data.account.accountType !== ACCOUNT_TYPES.TOURIST) {
          setAuthError('This mobile app is exclusively for Tourist accounts.');
          return false;
        }

        await tokenManagerRef.current!.setSessionTokens(res.data.tokens);
        setAccount(res.data.account);
        const profile = res.data.profile as { firstName?: string; lastName?: string } | null;
        setProfileName(
          profile?.firstName
            ? `${profile.firstName} ${profile.lastName ?? ''}`.trim()
            : res.data.account.email
        );
        setStatus('authenticated');
        return true;
      } catch (err) {
        if (err instanceof KeramApiError) {
          setAuthError(err.message);
        } else {
          setAuthError('Unable to sign in right now. Please check your connection.');
        }
        return false;
      }
    },
    []
  );

  const logout = useCallback(async () => {
    const coordinator = new MobileNotificationCoordinator(
      apiClient,
      defaultMobileNotificationAdapter,
      secureStorage
    );
    await coordinator.unregisterCurrentDeviceOnLogout();
    await coordinator.syncAppBadge(0);
    await tokenManagerRef.current!.logout(async (refreshToken) => {
      await refreshClientRef.current!.auth.logout(refreshToken);
    });
    setAccount(null);
    setProfileName(null);
    setAuthError(null);
    setStatus('unauthenticated');
  }, [apiClient]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      account,
      profileName,
      authError,
      apiClient,
      login,
      logout,
      clearAuthError,
    }),
    [status, account, profileName, authError, apiClient, login, logout, clearAuthError]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
