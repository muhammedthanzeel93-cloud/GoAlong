/**
 * Kerala Tourism Platform ("Keram") Constants
 */

export const KERALA_DISTRICTS = [
  'Alappuzha',
  'Ernakulam',
  'Idukki',
  'Kannur',
  'Kasaragod',
  'Kollam',
  'Kottayam',
  'Kozhikode',
  'Malappuram',
  'Palakkad',
  'Pathanamthitta',
  'Thiruvananthapuram',
  'Thrissur',
  'Wayanad',
] as const;

export type KeralaDistrict = typeof KERALA_DISTRICTS[number];

export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  ACCEPTED: 202,
  NO_CONTENT: 204,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNPROCESSABLE_ENTITY: 422,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
} as const;

export const API_ROUTES = {
  V1: {
    HEALTH: '/api/v1/health',
    AUTH: '/api/v1/auth',
    DESTINATIONS: '/api/v1/destinations',
    BOOKINGS: '/api/v1/bookings',
    STAYS: '/api/v1/stays',
    PACKAGES: '/api/v1/packages',
    COMMUNITY: '/api/v1/community',
    MESSAGES: '/api/v1/messages',
    ADMIN: '/api/v1/admin',
    PARTNER: '/api/v1/partner',
  },
} as const;

export const DESIGN_TOKENS = {
  COLORS: {
    PRIMARY_FOREST_GREEN: '#145C43',
    PRIMARY_HOVER: '#0F4633',
    PRIMARY_ACTIVE: '#0A3325',
    SECONDARY_NATURE_GREEN: '#78A878',
    SECONDARY_LIGHT: '#EBF4EB',
    SURFACE_WARM_CREAM: '#F8F7F1',
    SURFACE_WHITE: '#FFFFFF',
    SURFACE_DIM: '#EFECE1',
    SURFACE_DARK: '#18241E',
    ACCENT_SUNSET_VISUAL: '#E99A54',
    ACCENT_SUNSET_TEXT: '#B85D19',
    TEXT_DEEP_CHARCOAL: '#202A25',
    TEXT_SECONDARY: '#526058',
    TEXT_MUTED: '#7B8A82',
    SEMANTIC_ERROR: '#C83226',
    SEMANTIC_WARNING: '#D97706',
    SEMANTIC_SUCCESS: '#15803D',
    SEMANTIC_INFO: '#0369A1',
  },
  RADII: {
    SM: '8px',
    MD: '12px',
    LG: '16px',
    XL: '20px',
    FULL: '9999px',
  },
  SPACING: {
    MICRO: '2px',
    SPACE_1: '4px',
    SPACE_2: '8px',
    SPACE_3: '12px',
    SPACE_4: '16px',
    SPACE_6: '24px',
    SPACE_8: '32px',
    SPACE_12: '48px',
    SPACE_16: '64px',
  },
} as const;

export const BOOKING_TYPES = {
  DAILY: 'DAILY',
  HOURLY: 'HOURLY',
} as const;

export const HOURLY_SLOT_DURATIONS = [3, 6, 12] as const;

export const USER_ROLES = {
  TOURIST: 'TOURIST',
  LOCAL_GUIDE: 'LOCAL_GUIDE',
  HOMESTAY_HOST: 'HOMESTAY_HOST',
  HOTELIER: 'HOTELIER',
  TRAVEL_AGENCY: 'TRAVEL_AGENCY',
  ADMIN: 'ADMIN',
  RT_OFFICER: 'RT_OFFICER',
} as const;
