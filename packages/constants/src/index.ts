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
  BAD_GATEWAY: 502,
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

/**
 * Account & Profile Constants
 */
export const ACCOUNT_TYPES = {
  TOURIST: 'TOURIST',
  BUSINESS: 'BUSINESS',
  ADMIN: 'ADMIN',
} as const;

export type AccountType = typeof ACCOUNT_TYPES[keyof typeof ACCOUNT_TYPES];

export const ACCOUNT_STATUSES = {
  ACTIVE: 'ACTIVE',
  SUSPENDED: 'SUSPENDED',
  DEACTIVATED: 'DEACTIVATED',
} as const;

export type AccountStatus = typeof ACCOUNT_STATUSES[keyof typeof ACCOUNT_STATUSES];

export const BUSINESS_TYPES = {
  TRAVEL_AGENCY: 'TRAVEL_AGENCY',
  HOTEL: 'HOTEL',
  RESORT: 'RESORT',
  HOMESTAY: 'HOMESTAY',
  RESTAURANT: 'RESTAURANT',
  OTHER: 'OTHER',
} as const;

export type BusinessType = typeof BUSINESS_TYPES[keyof typeof BUSINESS_TYPES];

export const VERIFICATION_STATUSES = {
  PENDING: 'PENDING',
  UNDER_REVIEW: 'UNDER_REVIEW',
  VERIFIED: 'VERIFIED',
  REJECTED: 'REJECTED',
} as const;

export type VerificationStatus = typeof VERIFICATION_STATUSES[keyof typeof VERIFICATION_STATUSES];

export const ADMIN_LEVELS = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  DISTRICT_ADMIN: 'DISTRICT_ADMIN',
  SUPPORT_ADMIN: 'SUPPORT_ADMIN',
} as const;

export type AdminLevel = typeof ADMIN_LEVELS[keyof typeof ADMIN_LEVELS];

export const ADMIN_PERMISSIONS = {
  VIEW_DASHBOARD: 'VIEW_DASHBOARD',
  VIEW_USERS: 'VIEW_USERS',
  MANAGE_USERS: 'MANAGE_USERS',
  SUSPEND_USERS: 'SUSPEND_USERS',
  VIEW_MODERATION_QUEUE: 'VIEW_MODERATION_QUEUE',
  VIEW_AGENCIES: 'VIEW_AGENCIES',
  VERIFY_AGENCIES: 'VERIFY_AGENCIES',
  VIEW_PACKAGES: 'VIEW_PACKAGES',
  MODERATE_PACKAGES: 'MODERATE_PACKAGES',
  VIEW_PROPERTIES: 'VIEW_PROPERTIES',
  MODERATE_PROPERTIES: 'MODERATE_PROPERTIES',
  VERIFY_BUSINESS: 'VERIFY_BUSINESS', // legacy alias
  VERIFY_BUSINESSES: 'VERIFY_BUSINESSES',
  REJECT_BUSINESSES: 'REJECT_BUSINESSES',
  MODERATE_DESTINATIONS: 'MODERATE_DESTINATIONS', // legacy alias
  MANAGE_DESTINATIONS: 'MANAGE_DESTINATIONS',
  VERIFY_DESTINATIONS: 'VERIFY_DESTINATIONS',
  MODERATE_POSTS: 'MODERATE_POSTS',
  MODERATE_COMMENTS: 'MODERATE_COMMENTS',
  REVIEW_REPORTS: 'REVIEW_REPORTS',
  MANAGE_BOOKINGS: 'MANAGE_BOOKINGS',
  VIEW_ANALYTICS: 'VIEW_ANALYTICS',
  VIEW_AUDIT_LOGS: 'VIEW_AUDIT_LOGS',
  MANAGE_SYSTEM: 'MANAGE_SYSTEM', // legacy alias
  MANAGE_SYSTEM_SETTINGS: 'MANAGE_SYSTEM_SETTINGS',
} as const;

export type AdminPermission = typeof ADMIN_PERMISSIONS[keyof typeof ADMIN_PERMISSIONS];

/**
 * Destination & Submission Constants
 */
export const DESTINATION_VERIFICATION_STATUSES = {
  PENDING: 'PENDING',
  VERIFIED: 'VERIFIED',
  REJECTED: 'REJECTED',
} as const;

export type DestinationVerificationStatus =
  typeof DESTINATION_VERIFICATION_STATUSES[keyof typeof DESTINATION_VERIFICATION_STATUSES];

export const DESTINATION_PUBLICATION_STATUSES = {
  DRAFT: 'DRAFT',
  PUBLISHED: 'PUBLISHED',
  ARCHIVED: 'ARCHIVED',
} as const;

export type DestinationPublicationStatus =
  typeof DESTINATION_PUBLICATION_STATUSES[keyof typeof DESTINATION_PUBLICATION_STATUSES];

export const DESTINATION_SUBMISSION_STATUSES = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
} as const;

export type DestinationSubmissionStatus =
  typeof DESTINATION_SUBMISSION_STATUSES[keyof typeof DESTINATION_SUBMISSION_STATUSES];

/**
 * Social Post Constants
 */
export const POST_VISIBILITIES = {
  PUBLIC: 'PUBLIC',
  FOLLOWERS: 'FOLLOWERS',
  PRIVATE: 'PRIVATE',
} as const;

export type PostVisibility = typeof POST_VISIBILITIES[keyof typeof POST_VISIBILITIES];

export const POST_STATUSES = {
  PENDING: 'PENDING',
  PUBLISHED: 'PUBLISHED',
  REJECTED: 'REJECTED',
  REMOVED: 'REMOVED',
} as const;

export type PostStatus = typeof POST_STATUSES[keyof typeof POST_STATUSES];

export const POST_COMMENT_STATUSES = {
  ACTIVE: 'ACTIVE',
  REMOVED: 'REMOVED',
} as const;

export type PostCommentStatus =
  typeof POST_COMMENT_STATUSES[keyof typeof POST_COMMENT_STATUSES];

/**
 * Content Moderation & Reports Constants
 */
export const REPORT_TARGET_TYPES = {
  DESTINATION: 'DESTINATION',
  POST: 'POST',
  COMMENT: 'COMMENT',
  ACCOUNT: 'ACCOUNT',
} as const;

export type ReportTargetType =
  typeof REPORT_TARGET_TYPES[keyof typeof REPORT_TARGET_TYPES];

export const REPORT_REASONS = {
  SPAM: 'SPAM',
  HARASSMENT: 'HARASSMENT',
  MISLEADING_INFORMATION: 'MISLEADING_INFORMATION',
  INAPPROPRIATE_CONTENT: 'INAPPROPRIATE_CONTENT',
  FAKE_DESTINATION: 'FAKE_DESTINATION',
  FRAUD: 'FRAUD',
  OTHER: 'OTHER',
} as const;

export type ReportReason =
  typeof REPORT_REASONS[keyof typeof REPORT_REASONS];

export const REPORT_STATUSES = {
  PENDING: 'PENDING',
  UNDER_REVIEW: 'UNDER_REVIEW',
  RESOLVED: 'RESOLVED',
  DISMISSED: 'DISMISSED',
} as const;

export type ReportStatus =
  typeof REPORT_STATUSES[keyof typeof REPORT_STATUSES];

/**
 * Agency & Business Verification Document Constants
 */
export const AGENCY_CATEGORIES = {
  INBOUND: 'INBOUND',
  OUTBOUND: 'OUTBOUND',
  DOMESTIC: 'DOMESTIC',
  LOCAL_EXPERIENCE: 'LOCAL_EXPERIENCE',
  ECO_TOURISM: 'ECO_TOURISM',
  FULL_SERVICE: 'FULL_SERVICE',
} as const;

export type AgencyCategory =
  typeof AGENCY_CATEGORIES[keyof typeof AGENCY_CATEGORIES];

export const AGENCY_DOCUMENT_TYPES = {
  BUSINESS_REGISTRATION_CERTIFICATE: 'BUSINESS_REGISTRATION_CERTIFICATE',
  GST_CERTIFICATE: 'GST_CERTIFICATE',
  TOURISM_DEPARTMENT_REGISTRATION: 'TOURISM_DEPARTMENT_REGISTRATION',
  OTHER_SUPPORTING_DOCUMENT: 'OTHER_SUPPORTING_DOCUMENT',
} as const;

export type AgencyDocumentType =
  typeof AGENCY_DOCUMENT_TYPES[keyof typeof AGENCY_DOCUMENT_TYPES];

export const AGENCY_DOCUMENT_MIME_TYPES = {
  PDF: 'application/pdf',
  JPEG: 'image/jpeg',
  PNG: 'image/png',
  WEBP: 'image/webp',
} as const;

export type AgencyDocumentMimeType =
  typeof AGENCY_DOCUMENT_MIME_TYPES[keyof typeof AGENCY_DOCUMENT_MIME_TYPES];

export const AGENCY_DOCUMENT_UPLOAD_STATUSES = {
  METADATA_REGISTERED: 'METADATA_REGISTERED',
  STORED: 'STORED',
} as const;

export type AgencyDocumentUploadStatus =
  typeof AGENCY_DOCUMENT_UPLOAD_STATUSES[keyof typeof AGENCY_DOCUMENT_UPLOAD_STATUSES];

export const MAX_AGENCY_DOCUMENT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Travel Package Constants
 */
export const PACKAGE_STATUSES = {
  DRAFT: 'DRAFT',
  PENDING_REVIEW: 'PENDING_REVIEW',
  PUBLISHED: 'PUBLISHED',
  REJECTED: 'REJECTED',
  ARCHIVED: 'ARCHIVED',
} as const;

export type PackageStatus =
  typeof PACKAGE_STATUSES[keyof typeof PACKAGE_STATUSES];

export const PACKAGE_CATEGORIES = {
  BACKWATERS: 'BACKWATERS',
  HILL_STATION: 'HILL_STATION',
  WILDLIFE: 'WILDLIFE',
  BEACH: 'BEACH',
  HERITAGE: 'HERITAGE',
  AYURVEDA: 'AYURVEDA',
  ADVENTURE: 'ADVENTURE',
  ECO_TOURISM: 'ECO_TOURISM',
  FAMILY: 'FAMILY',
  HONEYMOON: 'HONEYMOON',
  CULTURAL: 'CULTURAL',
} as const;

export type PackageCategory =
  typeof PACKAGE_CATEGORIES[keyof typeof PACKAGE_CATEGORIES];

export const PACKAGE_PRICING_UNITS = {
  PER_PERSON: 'PER_PERSON',
  PER_COUPLE: 'PER_COUPLE',
  PER_GROUP: 'PER_GROUP',
} as const;

export type PackagePricingUnit =
  typeof PACKAGE_PRICING_UNITS[keyof typeof PACKAGE_PRICING_UNITS];

/**
 * Property & Accommodation Management Constants (Day 21)
 */
export const ELIGIBLE_PROPERTY_BUSINESS_TYPES = [
  BUSINESS_TYPES.HOTEL,
  BUSINESS_TYPES.RESORT,
  BUSINESS_TYPES.HOMESTAY,
  BUSINESS_TYPES.OTHER,
] as const;

export type EligiblePropertyBusinessType =
  typeof ELIGIBLE_PROPERTY_BUSINESS_TYPES[number];

export const PROPERTY_TYPES = {
  HOTEL: BUSINESS_TYPES.HOTEL,
  RESORT: BUSINESS_TYPES.RESORT,
  HOMESTAY: BUSINESS_TYPES.HOMESTAY,
  VILLA: 'VILLA',
  GUESTHOUSE: 'GUESTHOUSE',
  HOSTEL: 'HOSTEL',
  OTHER: BUSINESS_TYPES.OTHER,
} as const;

export type PropertyType = typeof PROPERTY_TYPES[keyof typeof PROPERTY_TYPES];

export const PROPERTY_FACILITIES = {
  WIFI: 'WIFI',
  PARKING: 'PARKING',
  SWIMMING_POOL: 'SWIMMING_POOL',
  RESTAURANT: 'RESTAURANT',
  AIR_CONDITIONING: 'AIR_CONDITIONING',
  ROOM_SERVICE: 'ROOM_SERVICE',
  PET_FRIENDLY: 'PET_FRIENDLY',
  WHEELCHAIR_ACCESSIBLE: 'WHEELCHAIR_ACCESSIBLE',
  SPA: 'SPA',
  GYM: 'GYM',
  POWER_BACKUP: 'POWER_BACKUP',
  CCTV_SECURITY: 'CCTV_SECURITY',
  GARDEN: 'GARDEN',
  BEACH_ACCESS: 'BEACH_ACCESS',
  LAKE_VIEW: 'LAKE_VIEW',
  BREAKFAST_INCLUDED: 'BREAKFAST_INCLUDED',
  AIRPORT_SHUTTLE: 'AIRPORT_SHUTTLE',
  LAUNDRY: 'LAUNDRY',
} as const;

export type PropertyFacility =
  typeof PROPERTY_FACILITIES[keyof typeof PROPERTY_FACILITIES];

export const PROPERTY_STATUSES = {
  DRAFT: 'DRAFT',
  PENDING_REVIEW: 'PENDING_REVIEW',
  PUBLISHED: 'PUBLISHED',
  REJECTED: 'REJECTED',
  ARCHIVED: 'ARCHIVED',
} as const;

export type PropertyStatus =
  typeof PROPERTY_STATUSES[keyof typeof PROPERTY_STATUSES];

/**
 * Room Types, Inventory & Availability Constants (Day 22)
 */
export const ROOM_CATEGORIES = {
  STANDARD: 'STANDARD',
  DELUXE: 'DELUXE',
  SUITE: 'SUITE',
  VILLA: 'VILLA',
  DORMITORY: 'DORMITORY',
  COTTAGE: 'COTTAGE',
  FAMILY_ROOM: 'FAMILY_ROOM',
  OTHER: 'OTHER',
} as const;

export type RoomCategory = typeof ROOM_CATEGORIES[keyof typeof ROOM_CATEGORIES];

export const ROOM_FACILITIES = {
  WIFI: 'WIFI',
  AIR_CONDITIONING: 'AIR_CONDITIONING',
  TV: 'TV',
  PRIVATE_BATHROOM: 'PRIVATE_BATHROOM',
  BALCONY: 'BALCONY',
  SEA_VIEW: 'SEA_VIEW',
  MOUNTAIN_VIEW: 'MOUNTAIN_VIEW',
  KITCHEN: 'KITCHEN',
  MINIBAR: 'MINIBAR',
  WORK_DESK: 'WORK_DESK',
  HOT_WATER: 'HOT_WATER',
  SAFE_BOX: 'SAFE_BOX',
} as const;

export type RoomFacility = typeof ROOM_FACILITIES[keyof typeof ROOM_FACILITIES];

export const ROOM_SIZE_UNITS = {
  SQ_FT: 'SQ_FT',
  SQ_M: 'SQ_M',
} as const;

export type RoomSizeUnit = typeof ROOM_SIZE_UNITS[keyof typeof ROOM_SIZE_UNITS];

export const ROOM_PRICING_UNITS = {
  PER_NIGHT: 'PER_NIGHT',
  PER_BED: 'PER_BED',
  PER_PERSON: 'PER_PERSON',
} as const;

export type RoomPricingUnit =
  typeof ROOM_PRICING_UNITS[keyof typeof ROOM_PRICING_UNITS];

export const ROOM_TYPE_STATUSES = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
  ARCHIVED: 'ARCHIVED',
} as const;

export type RoomTypeStatus =
  typeof ROOM_TYPE_STATUSES[keyof typeof ROOM_TYPE_STATUSES];

export const IST_TIMEZONE = 'Asia/Kolkata' as const;
export const MAX_CALENDAR_RANGE_DAYS = 90 as const;
export const MAX_CALENDAR_ADVANCE_DAYS = 365 as const;

/**
 * Booking Engine & Inventory Hold Constants (Day 23)
 */
export const BOOKING_STATUSES = {
  AWAITING_PAYMENT: 'AWAITING_PAYMENT',
  CONFIRMED: 'CONFIRMED',
  EXPIRED: 'EXPIRED',
  RELEASED: 'RELEASED',
  CANCELLED: 'CANCELLED',
} as const;

export type BookingStatus =
  typeof BOOKING_STATUSES[keyof typeof BOOKING_STATUSES];

export const PAYMENT_STATUSES = {
  UNPAID: 'UNPAID',
  PENDING: 'PENDING',
  PAID: 'PAID',
  FAILED: 'FAILED',
  RECONCILIATION_REQUIRED: 'RECONCILIATION_REQUIRED',
  REFUNDED: 'REFUNDED',
} as const;

export type PaymentStatus =
  typeof PAYMENT_STATUSES[keyof typeof PAYMENT_STATUSES];

export const PAYMENT_PROVIDERS = {
  RAZORPAY: 'RAZORPAY',
} as const;

export type PaymentProvider =
  typeof PAYMENT_PROVIDERS[keyof typeof PAYMENT_PROVIDERS];

export const PAYMENT_TRANSACTION_STATUSES = {
  CREATED: 'CREATED',
  PENDING: 'PENDING',
  AUTHORIZED: 'AUTHORIZED',
  CAPTURED: 'CAPTURED',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
  REFUND_PENDING: 'REFUND_PENDING',
  REFUNDED: 'REFUNDED',
} as const;

export type PaymentTransactionStatus =
  typeof PAYMENT_TRANSACTION_STATUSES[keyof typeof PAYMENT_TRANSACTION_STATUSES];

export const PAYMENT_RECONCILIATION_STATES = {
  NONE: 'NONE',
  LATE_PAYMENT_HOLD_EXPIRED: 'LATE_PAYMENT_HOLD_EXPIRED',
} as const;

export type PaymentReconciliationState =
  typeof PAYMENT_RECONCILIATION_STATES[keyof typeof PAYMENT_RECONCILIATION_STATES];

export const WEBHOOK_EVENT_STATUSES = {
  PROCESSING: 'PROCESSING',
  PROCESSED: 'PROCESSED',
  IGNORED: 'IGNORED',
  FAILED: 'FAILED',
} as const;

export type WebhookEventStatus =
  typeof WEBHOOK_EVENT_STATUSES[keyof typeof WEBHOOK_EVENT_STATUSES];

export const RAZORPAY_WEBHOOK_EVENTS = {
  PAYMENT_AUTHORIZED: 'payment.authorized',
  PAYMENT_CAPTURED: 'payment.captured',
  PAYMENT_FAILED: 'payment.failed',
} as const;

export type RazorpayWebhookEventType =
  typeof RAZORPAY_WEBHOOK_EVENTS[keyof typeof RAZORPAY_WEBHOOK_EVENTS];

export const HOLD_STATUSES = {
  ACTIVE: 'ACTIVE',
  CONSUMED: 'CONSUMED',
  RELEASED: 'RELEASED',
  EXPIRED: 'EXPIRED',
} as const;

export type HoldStatus = typeof HOLD_STATUSES[keyof typeof HOLD_STATUSES];

export const MAX_BOOKING_STAY_NIGHTS = 30 as const;
export const MAX_BOOKING_ROOMS_PER_HOLD = 10 as const;
export const DEFAULT_INVENTORY_HOLD_TTL_SECONDS = 900 as const;
export const IDEMPOTENCY_KEY_TTL_HOURS = 24 as const;

/**
 * Push Notifications, FCM & Outbox Constants (Day 26)
 */
export const DEVICE_PLATFORMS = {
  ANDROID: 'ANDROID',
  IOS: 'IOS',
} as const;

export type DevicePlatform =
  typeof DEVICE_PLATFORMS[keyof typeof DEVICE_PLATFORMS];

export const PUSH_PROVIDERS = {
  FCM: 'FCM',
} as const;

export type PushProvider =
  typeof PUSH_PROVIDERS[keyof typeof PUSH_PROVIDERS];

export const NOTIFICATION_CATEGORIES = {
  BOOKING: 'BOOKING',
  PAYMENT: 'PAYMENT',
  SOCIAL: 'SOCIAL',
  SECURITY: 'SECURITY',
} as const;

export type NotificationCategory =
  typeof NOTIFICATION_CATEGORIES[keyof typeof NOTIFICATION_CATEGORIES];

export const NOTIFICATION_TYPES = {
  BOOKING_CONFIRMED: 'BOOKING_CONFIRMED',
  PAYMENT_CAPTURED: 'PAYMENT_CAPTURED',
  PAYMENT_FAILED: 'PAYMENT_FAILED',
  PAYMENT_RECONCILIATION_REQUIRED: 'PAYMENT_RECONCILIATION_REQUIRED',
  SOCIAL_NEW_FOLLOWER: 'SOCIAL_NEW_FOLLOWER',
  SOCIAL_POST_COMMENT: 'SOCIAL_POST_COMMENT',
  SOCIAL_POST_LIKE: 'SOCIAL_POST_LIKE',
} as const;

export type NotificationType =
  typeof NOTIFICATION_TYPES[keyof typeof NOTIFICATION_TYPES];

export const NOTIFICATION_RESOURCE_TYPES = {
  BOOKING: 'BOOKING',
  PAYMENT: 'PAYMENT',
  POST: 'POST',
  PROFILE: 'PROFILE',
} as const;

export type NotificationResourceType =
  typeof NOTIFICATION_RESOURCE_TYPES[keyof typeof NOTIFICATION_RESOURCE_TYPES];

export const NOTIFICATION_DELIVERY_STATUSES = {
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  SENT: 'SENT',
  PARTIAL: 'PARTIAL',
  FAILED: 'FAILED',
  SKIPPED: 'SKIPPED',
} as const;

export type NotificationDeliveryStatus =
  typeof NOTIFICATION_DELIVERY_STATUSES[keyof typeof NOTIFICATION_DELIVERY_STATUSES];

export const OUTBOX_EVENT_STATUSES = {
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
} as const;

export type OutboxEventStatus =
  typeof OUTBOX_EVENT_STATUSES[keyof typeof OUTBOX_EVENT_STATUSES];

export const MAX_NOTIFICATION_DELIVERY_ATTEMPTS = 5 as const;





