export interface MobileEnvConfig {
  apiUrl: string;
  appName: string;
}

const DEFAULT_API_URL = 'http://localhost:5000';
const DEFAULT_APP_NAME = 'GoAlong';

/**
 * Reads safe public runtime configuration from Expo environment variables.
 * Never store private payment secrets or API secrets in EXPO_PUBLIC_* variables.
 */
export function getMobileEnv(env: Record<string, string | undefined> = process.env): MobileEnvConfig {
  const rawUrl = env.EXPO_PUBLIC_API_URL?.trim();
  // Strip trailing /api/v1 if provided in .env.example so the shared API client paths resolve consistently
  const normalizedBaseUrl = rawUrl
    ? rawUrl.replace(/\/+$/, '').replace(/\/api\/v1$/, '')
    : DEFAULT_API_URL;

  const appName = env.EXPO_PUBLIC_APP_NAME?.trim() || DEFAULT_APP_NAME;

  return {
    apiUrl: normalizedBaseUrl,
    appName,
  };
}
