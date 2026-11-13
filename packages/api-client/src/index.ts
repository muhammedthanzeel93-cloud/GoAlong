import { API_ROUTES } from '@keram/constants';
import type { ApiResponse, HealthResponseData } from '@keram/shared-types';

export interface ApiClientConfig {
  baseUrl: string;
  timeoutMs?: number;
  headers?: Record<string, string>;
}

export class KeramApiClient {
  private readonly baseUrl: string;
  private readonly headers: Record<string, string>;

  constructor(config: ApiClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, '');
    this.headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...config.headers,
    };
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<ApiResponse<T>> {
    const url = `${this.baseUrl}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
    const response = await fetch(url, {
      ...options,
      headers: {
        ...this.headers,
        ...options.headers,
      },
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.message || `HTTP ${response.status}: Request failed`);
    }

    return data as ApiResponse<T>;
  }

  public readonly health = {
    get: async (): Promise<ApiResponse<HealthResponseData>> => {
      return this.request<HealthResponseData>(API_ROUTES.V1.HEALTH, {
        method: 'GET',
      });
    },
  };
}

export const createApiClient = (config: ApiClientConfig): KeramApiClient => {
  return new KeramApiClient(config);
};
