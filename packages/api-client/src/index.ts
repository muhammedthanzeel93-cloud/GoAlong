import { API_ROUTES, type BookingStatus as AccommodationBookingStatus, type PaymentStatus } from '@keram/constants';
import type {
  ApiErrorResponse,
  ApiResponse,
  CreateHoldRequestDTO,
  DeviceRegistrationDTO,
  HealthResponseData,
  HoldBookingResponseDTO,
  InitiatePaymentResponseDTO,
  MobileAuthAccountDTO,
  MobileLoginResponseDTO,
  MobileRefreshResponseDTO,
  NotificationItemDTO,
  NotificationPreferencesDTO,
  PaginatedNotificationsResponseDTO,
  PaginatedPublicPropertiesResponseDTO,
  PaginatedPublicRoomsResponseDTO,
  PaginatedTouristBookingsResponseDTO,
  PaymentTransactionDTO,
  PublicPropertyAvailabilityDTO,
  PublicPropertyDetailResponseDTO,
  RegisterDeviceRequestDTO,
  TouristBookingDetailDTO,
  UpdateNotificationPreferencesDTO,
  VerifyPaymentRequestDTO,
  VerifyPaymentResponseDTO,
} from '@keram/shared-types';

export interface TokenProviderHooks {
  getAccessToken: () => string | null;
  refreshAccessToken: () => Promise<string | null>;
}

export interface ApiClientConfig {
  baseUrl: string;
  timeoutMs?: number;
  headers?: Record<string, string>;
  fetchFn?: typeof fetch;
  tokenProvider?: TokenProviderHooks;
}

export class KeramApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly errors?: Array<{ field: string; message: string }>;

  constructor(
    message: string,
    status: number,
    code = 'API_ERROR',
    errors?: Array<{ field: string; message: string }>
  ) {
    super(message);
    this.name = 'KeramApiError';
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
}

export interface PublicPropertiesQueryParams {
  page?: number;
  limit?: number;
  district?: string;
  propertyType?: string;
  search?: string;
  sortBy?: 'newest' | 'name_asc' | 'name_desc';
}

export interface PropertyAvailabilityQueryParams {
  startDate: string;
  endDate: string;
  roomTypeId?: string;
  adults?: number;
  children?: number;
}

export interface TouristBookingsListQueryParams {
  page?: number;
  limit?: number;
  scope?: 'upcoming' | 'past' | 'all';
  status?: AccommodationBookingStatus;
}

function buildQueryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export class KeramApiClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly headers: Record<string, string>;
  private readonly fetchFn?: typeof fetch;
  private readonly tokenProvider?: TokenProviderHooks;

  constructor(config: ApiClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, '');
    this.timeoutMs = config.timeoutMs ?? 15_000;
    this.headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...config.headers,
    };
    this.fetchFn = config.fetchFn;
    this.tokenProvider = config.tokenProvider;
  }

  private getFetch(): typeof fetch {
    return this.fetchFn ?? globalThis.fetch;
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit & { skipAuth?: boolean; retryOnUnauthorized?: boolean } = {}
  ): Promise<ApiResponse<T> & { idempotentReplay?: boolean }> {
    const { skipAuth = false, retryOnUnauthorized = true, ...fetchInit } = options;
    const url = `${this.baseUrl}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

    const requestHeaders: Record<string, string> = {
      ...this.headers,
      ...(fetchInit.headers as Record<string, string> | undefined),
    };

    if (!skipAuth && this.tokenProvider) {
      const accessToken = this.tokenProvider.getAccessToken();
      if (accessToken) {
        requestHeaders.Authorization = `Bearer ${accessToken}`;
      }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    let response: Response;
    try {
      response = await this.getFetch()(url, {
        ...fetchInit,
        headers: requestHeaders,
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new KeramApiError('Request timed out. Please try again.', 408, 'REQUEST_TIMEOUT');
      }
      throw new KeramApiError(
        'Network connection failed. Check your internet connection and retry.',
        0,
        'NETWORK_ERROR'
      );
    } finally {
      clearTimeout(timer);
    }

    if (
      response.status === 401 &&
      !skipAuth &&
      retryOnUnauthorized &&
      this.tokenProvider
    ) {
      const refreshedToken = await this.tokenProvider.refreshAccessToken();
      if (refreshedToken) {
        return this.request<T>(endpoint, {
          ...options,
          retryOnUnauthorized: false,
          headers: {
            ...(fetchInit.headers as Record<string, string> | undefined),
            Authorization: `Bearer ${refreshedToken}`,
          },
        });
      }
    }

    let parsed: unknown;
    try {
      parsed = await response.json();
    } catch {
      throw new KeramApiError(
        `Unexpected non-JSON response (HTTP ${response.status})`,
        response.status,
        'INVALID_RESPONSE'
      );
    }

    const dataObj = parsed as Partial<ApiResponse<T>> & Partial<ApiErrorResponse>;

    if (!response.ok || !dataObj.success) {
      throw new KeramApiError(
        dataObj.message || `HTTP ${response.status}: Request failed`,
        response.status,
        dataObj.code || 'API_ERROR',
        dataObj.errors
      );
    }

    return dataObj as ApiResponse<T> & { idempotentReplay?: boolean };
  }

  public readonly health = {
    get: async (): Promise<ApiResponse<HealthResponseData>> => {
      return this.request<HealthResponseData>(API_ROUTES.V1.HEALTH, {
        method: 'GET',
        skipAuth: true,
      });
    },
  };

  public readonly auth = {
    login: async (input: {
      email: string;
      password: string;
    }): Promise<ApiResponse<MobileLoginResponseDTO>> => {
      return this.request<MobileLoginResponseDTO>('/api/v1/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify(input),
      });
    },

    refresh: async (refreshToken: string): Promise<ApiResponse<MobileRefreshResponseDTO>> => {
      return this.request<MobileRefreshResponseDTO>('/api/v1/auth/refresh', {
        method: 'POST',
        skipAuth: true,
        retryOnUnauthorized: false,
        body: JSON.stringify({ refreshToken }),
      });
    },

    logout: async (refreshToken: string | null): Promise<ApiResponse<unknown>> => {
      return this.request<unknown>('/api/v1/auth/logout', {
        method: 'POST',
        skipAuth: true,
        retryOnUnauthorized: false,
        body: JSON.stringify(refreshToken ? { refreshToken } : {}),
      });
    },

    me: async (): Promise<ApiResponse<{ account: MobileAuthAccountDTO; profile: unknown }>> => {
      return this.request<{ account: MobileAuthAccountDTO; profile: unknown }>(
        '/api/v1/auth/me',
        { method: 'GET' }
      );
    },
  };

  public readonly properties = {
    listPublic: async (
      query: PublicPropertiesQueryParams = {}
    ): Promise<ApiResponse<PaginatedPublicPropertiesResponseDTO>> => {
      const qs = buildQueryString({
        page: query.page,
        limit: query.limit,
        district: query.district,
        propertyType: query.propertyType,
        search: query.search,
        sortBy: query.sortBy,
      });
      return this.request<PaginatedPublicPropertiesResponseDTO>(
        `/api/v1/properties${qs}`,
        { method: 'GET', skipAuth: true }
      );
    },

    getBySlug: async (slug: string): Promise<ApiResponse<PublicPropertyDetailResponseDTO>> => {
      return this.request<PublicPropertyDetailResponseDTO>(
        `/api/v1/properties/${encodeURIComponent(slug)}`,
        { method: 'GET', skipAuth: true }
      );
    },

    listRooms: async (
      propertyId: string,
      query: { page?: number; limit?: number } = {}
    ): Promise<ApiResponse<PaginatedPublicRoomsResponseDTO>> => {
      const qs = buildQueryString({ page: query.page, limit: query.limit });
      return this.request<PaginatedPublicRoomsResponseDTO>(
        `/api/v1/properties/${encodeURIComponent(propertyId)}/rooms${qs}`,
        { method: 'GET', skipAuth: true }
      );
    },

    getAvailability: async (
      propertyId: string,
      query: PropertyAvailabilityQueryParams
    ): Promise<ApiResponse<PublicPropertyAvailabilityDTO>> => {
      const qs = buildQueryString({
        startDate: query.startDate,
        endDate: query.endDate,
        roomTypeId: query.roomTypeId,
        adults: query.adults,
        children: query.children,
      });
      return this.request<PublicPropertyAvailabilityDTO>(
        `/api/v1/properties/${encodeURIComponent(propertyId)}/availability${qs}`,
        { method: 'GET', skipAuth: true }
      );
    },
  };

  public readonly bookings = {
    createHold: async (
      payload: CreateHoldRequestDTO,
      idempotencyKey: string
    ): Promise<ApiResponse<HoldBookingResponseDTO> & { idempotentReplay?: boolean }> => {
      return this.request<HoldBookingResponseDTO>('/api/v1/tourist/bookings/holds', {
        method: 'POST',
        headers: {
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(payload),
      });
    },

    getHold: async (holdId: string): Promise<ApiResponse<HoldBookingResponseDTO>> => {
      return this.request<HoldBookingResponseDTO>(
        `/api/v1/tourist/bookings/holds/${encodeURIComponent(holdId)}`,
        { method: 'GET' }
      );
    },

    releaseHold: async (holdId: string): Promise<ApiResponse<HoldBookingResponseDTO>> => {
      return this.request<HoldBookingResponseDTO>(
        `/api/v1/tourist/bookings/holds/${encodeURIComponent(holdId)}`,
        { method: 'DELETE' }
      );
    },

    listBookings: async (
      query: TouristBookingsListQueryParams = {}
    ): Promise<ApiResponse<PaginatedTouristBookingsResponseDTO>> => {
      const qs = buildQueryString({
        page: query.page,
        limit: query.limit,
        scope: query.scope,
        status: query.status,
      });
      return this.request<PaginatedTouristBookingsResponseDTO>(
        `/api/v1/tourist/bookings${qs}`,
        { method: 'GET' }
      );
    },

    getBooking: async (
      bookingId: string
    ): Promise<ApiResponse<{ booking: TouristBookingDetailDTO }>> => {
      return this.request<{ booking: TouristBookingDetailDTO }>(
        `/api/v1/tourist/bookings/${encodeURIComponent(bookingId)}`,
        { method: 'GET' }
      );
    },
  };

  public readonly payments = {
    initiateBookingPayment: async (
      bookingId: string,
      options: { idempotencyKey?: string; notes?: Record<string, string> } = {}
    ): Promise<ApiResponse<InitiatePaymentResponseDTO> & { idempotentReplay?: boolean }> => {
      const headers: Record<string, string> = {};
      if (options.idempotencyKey) {
        headers['Idempotency-Key'] = options.idempotencyKey;
      }
      return this.request<InitiatePaymentResponseDTO>(
        `/api/v1/tourist/bookings/${encodeURIComponent(bookingId)}/payments`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify(options.notes ? { notes: options.notes } : {}),
        }
      );
    },

    verifyPayment: async (
      payload: VerifyPaymentRequestDTO
    ): Promise<ApiResponse<VerifyPaymentResponseDTO>> => {
      return this.request<VerifyPaymentResponseDTO>('/api/v1/tourist/payments/verify', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },

    getPayment: async (
      paymentId: string
    ): Promise<ApiResponse<{ payment: PaymentTransactionDTO }>> => {
      return this.request<{ payment: PaymentTransactionDTO }>(
        `/api/v1/tourist/payments/${encodeURIComponent(paymentId)}`,
        { method: 'GET' }
      );
    },

    getBookingPayment: async (
      bookingId: string
    ): Promise<
      ApiResponse<{
        payment: PaymentTransactionDTO;
        bookingStatus: AccommodationBookingStatus;
        bookingPaymentStatus: PaymentStatus;
      }>
    > => {
      return this.request<{
        payment: PaymentTransactionDTO;
        bookingStatus: AccommodationBookingStatus;
        bookingPaymentStatus: PaymentStatus;
      }>(`/api/v1/tourist/bookings/${encodeURIComponent(bookingId)}/payment`, {
        method: 'GET',
      });
    },
  };

  public readonly devices = {
    register: async (
      payload: RegisterDeviceRequestDTO
    ): Promise<ApiResponse<{ device: DeviceRegistrationDTO }>> => {
      return this.request<{ device: DeviceRegistrationDTO }>(
        '/api/v1/tourist/devices',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
    },

    list: async (): Promise<ApiResponse<{ items: DeviceRegistrationDTO[] }>> => {
      return this.request<{ items: DeviceRegistrationDTO[] }>(
        '/api/v1/tourist/devices',
        { method: 'GET' }
      );
    },

    unregister: async (deviceId: string): Promise<ApiResponse<{ deactivated: boolean }>> => {
      return this.request<{ deactivated: boolean }>(
        `/api/v1/tourist/devices/${encodeURIComponent(deviceId)}`,
        { method: 'DELETE' }
      );
    },
  };

  public readonly notifications = {
    list: async (
      query: { page?: number; limit?: number; unreadOnly?: boolean } = {}
    ): Promise<ApiResponse<PaginatedNotificationsResponseDTO>> => {
      const qs = buildQueryString({
        page: query.page,
        limit: query.limit,
        unreadOnly: query.unreadOnly === undefined ? undefined : String(query.unreadOnly),
      });
      return this.request<PaginatedNotificationsResponseDTO>(
        `/api/v1/tourist/notifications${qs}`,
        { method: 'GET' }
      );
    },

    getUnreadCount: async (): Promise<ApiResponse<{ unreadCount: number }>> => {
      return this.request<{ unreadCount: number }>(
        '/api/v1/tourist/notifications/unread-count',
        { method: 'GET' }
      );
    },

    markRead: async (
      notificationId: string
    ): Promise<ApiResponse<{ notification: NotificationItemDTO }>> => {
      return this.request<{ notification: NotificationItemDTO }>(
        `/api/v1/tourist/notifications/${encodeURIComponent(notificationId)}/read`,
        { method: 'PATCH' }
      );
    },

    markAllRead: async (): Promise<ApiResponse<{ updatedCount: number }>> => {
      return this.request<{ updatedCount: number }>(
        '/api/v1/tourist/notifications/read-all',
        { method: 'PATCH' }
      );
    },

    delete: async (notificationId: string): Promise<ApiResponse<{ deleted: boolean }>> => {
      return this.request<{ deleted: boolean }>(
        `/api/v1/tourist/notifications/${encodeURIComponent(notificationId)}`,
        { method: 'DELETE' }
      );
    },

    getPreferences: async (): Promise<ApiResponse<{ preferences: NotificationPreferencesDTO }>> => {
      return this.request<{ preferences: NotificationPreferencesDTO }>(
        '/api/v1/tourist/notifications/preferences',
        { method: 'GET' }
      );
    },

    updatePreferences: async (
      payload: UpdateNotificationPreferencesDTO
    ): Promise<ApiResponse<{ preferences: NotificationPreferencesDTO }>> => {
      return this.request<{ preferences: NotificationPreferencesDTO }>(
        '/api/v1/tourist/notifications/preferences',
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      );
    },
  };
}

export const createApiClient = (config: ApiClientConfig): KeramApiClient => {
  return new KeramApiClient(config);
};
