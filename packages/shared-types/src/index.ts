import type {
  KeralaDistrict,
  AccountType,
  AccountStatus,
  BusinessType,
  VerificationStatus,
  AdminLevel,
  AdminPermission,
  BookingStatus as CanonicalBookingStatus,
  HoldStatus,
  PaymentProvider,
  PaymentReconciliationState,
  PaymentStatus,
  PaymentTransactionStatus,
  PropertyFacility,
  PropertyType,
  RoomCategory,
  RoomFacility,
  RoomPricingUnit,
  RoomSizeUnit,
  DevicePlatform,
  PushProvider,
  NotificationCategory,
  NotificationType,
  NotificationResourceType,
  NotificationDeliveryStatus,
} from '@keram/constants';

/**
 * Standard API Response Envelopes
 */
export interface ApiResponse<T = unknown> {
  success: boolean;
  message?: string;
  data: T;
  timestamp: string;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
  code?: string;
  errors?: Array<{
    field: string;
    message: string;
  }>;
  timestamp: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface PaginatedResponse<T> extends ApiResponse<T[]> {
  meta: PaginationMeta;
}

/**
 * Health Check Response (Safe, no secrets)
 */
export interface DatabaseHealthStatus {
  status: 'connected' | 'disconnected' | 'connecting' | 'error';
  readyState: number;
}

export interface HealthResponseData {
  service: string;
  version: string;
  status: 'ok' | 'degraded';
  uptime: number;
  timestamp: string;
  database: DatabaseHealthStatus;
}

/**
 * User & Authentication Models
 */
export type UserRole =
  | 'TOURIST'
  | 'LOCAL_GUIDE'
  | 'HOMESTAY_HOST'
  | 'HOTELIER'
  | 'TRAVEL_AGENCY'
  | 'ADMIN'
  | 'RT_OFFICER';

export interface UserProfile {
  id: string;
  phone: string;
  fullName: string;
  email?: string;
  role: UserRole;
  isVerified: boolean;
  rtPledgeSigned: boolean;
  visitedDistricts: KeralaDistrict[];
  createdAt: string;
  updatedAt: string;
}

/**
 * Tourist Destination Models
 */
export interface GeoLocation {
  type: 'Point';
  coordinates: [number, number]; // [longitude, latitude]
  altitudeMeters?: number;
}

export interface TouristDestination {
  id: string;
  titleEnglish: string;
  titleMalayalam?: string;
  slug: string;
  district: KeralaDistrict;
  location: GeoLocation;
  categories: string[];
  description: string;
  carryingCapacityDaily: number;
  currentCapacityLoad?: number;
  isVerified: boolean;
  verifiedByPanchayat?: string;
  images: string[];
  ratingAverage: number;
  reviewsCount: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Accommodations & Room Booking Models
 */
export type BookingType = 'DAILY' | 'HOURLY';
export type BookingStatus = 'PENDING_APPROVAL' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED' | 'REFUNDED';

export interface AccommodationRoom {
  id: string;
  propertyId: string;
  name: string;
  maxOccupancy: number;
  dailyRate: number;
  hourlyRate3h?: number;
  hourlyRate6h?: number;
  hourlyRate12h?: number;
  amenities: string[];
  images: string[];
  isAvailable: boolean;
}

export interface Booking {
  id: string;
  bookingReference: string;
  userId: string;
  propertyId: string;
  roomId: string;
  bookingType: BookingType;
  checkInDate: string;
  checkOutDate?: string;
  hourlySlotDuration?: 3 | 6 | 12;
  status: BookingStatus;
  guestCount: number;
  baseAmount: number;
  ecoCessAmount: number;
  totalAmount: number;
  qrCodeVoucher?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Core Account & Identity Interfaces
 */
export interface IAccount {
  id: string;
  email: string;
  accountType: AccountType;
  status: AccountStatus;
  emailVerifiedAt: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ITouristProfile {
  id: string;
  accountId: string;
  firstName: string;
  lastName: string;
  profileImage: string | null;
  bio: string | null;
  phoneNumber: string | null;
  preferredLanguage: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface IBusinessAddress {
  street: string;
  city: string;
  district: KeralaDistrict;
  state: string;
  pincode: string;
}

export interface IBusinessDocument {
  documentType: string;
  storageKey: string;
  fileName: string;
  mimeType: string;
  uploadedAt: Date;
}

export interface IBusinessProfile {
  id: string;
  accountId: string;
  businessName: string;
  businessType: BusinessType;
  businessAddress: IBusinessAddress;
  contactNumber: string;
  verificationStatus: VerificationStatus;
  documents: IBusinessDocument[];
  createdAt: Date;
  updatedAt: Date;
}

export interface IAdminProfile {
  id: string;
  accountId: string;
  displayName: string;
  permissions: AdminPermission[];
  adminLevel: AdminLevel;
  mfaEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IDeviceInformation {
  userAgent?: string;
  ipAddress?: string;
  platform?: string;
  deviceName?: string;
}

export interface ISession {
  id: string;
  accountId: string;
  refreshTokenHash: string;
  deviceInformation: IDeviceInformation;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
}

/**
 * Day 25 Canonical Mobile & API Client Contracts
 * Matching server/src/modules/{auth,properties,rooms,bookings,payments}
 */
export type AccommodationBookingStatus = CanonicalBookingStatus;

export interface MobileAuthTokensDTO {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface MobileAuthAccountDTO {
  id: string;
  email: string;
  accountType: AccountType;
  status: AccountStatus;
  emailVerifiedAt?: string | null;
  lastLoginAt?: string | null;
}

export interface MobileTouristProfileDTO {
  id: string;
  accountId: string;
  firstName: string;
  lastName: string;
  preferredLanguage?: string;
}

export interface MobileLoginResponseDTO {
  tokens: MobileAuthTokensDTO;
  account: MobileAuthAccountDTO;
  profile: MobileTouristProfileDTO | Record<string, unknown> | null;
}

export interface MobileRefreshResponseDTO {
  tokens: MobileAuthTokensDTO;
}

export interface PublicPropertyMediaItemDTO {
  id: string;
  url: string;
  altText?: string;
}

export interface PublicPropertyListItemDTO {
  id: string;
  name: string;
  slug: string;
  propertyType: PropertyType;
  shortDescription: string;
  district: KeralaDistrict;
  city: string;
  state: string;
  location: {
    type: 'Point';
    coordinates: [number, number];
  };
  facilities: PropertyFacility[];
  coverMedia: PublicPropertyMediaItemDTO | null;
  business: {
    id: string;
    businessName: string;
    businessType: BusinessType;
    isVerified: boolean;
  };
  publishedAt: string | null;
}

export interface PublicPropertyDetailResponseDTO extends PublicPropertyListItemDTO {
  description: string;
  address: string;
  postalCode: string;
  contactPhone: string;
  contactEmail: string;
  website: string | null;
  galleryMedia: PublicPropertyMediaItemDTO[];
}

export interface PaginatedResultMetaDTO {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface PaginatedPublicPropertiesResponseDTO {
  items: PublicPropertyListItemDTO[];
  pagination: PaginatedResultMetaDTO;
}

export interface PublicRoomTypeItemDTO {
  id: string;
  propertyId: string;
  name: string;
  slug: string;
  description: string;
  roomCategory: RoomCategory;
  maxAdults: number;
  maxChildren: number;
  maxOccupancy: number;
  bedConfiguration: string;
  bedCount: number;
  roomSize: number;
  roomSizeUnit: RoomSizeUnit;
  facilities: RoomFacility[];
  basePricePaise: number;
  currency: 'INR';
  pricingUnit: RoomPricingUnit;
  coverMedia: PublicPropertyMediaItemDTO | null;
}

export interface PaginatedPublicRoomsResponseDTO {
  items: PublicRoomTypeItemDTO[];
  pagination: PaginatedResultMetaDTO;
}

export interface PublicRoomDateAvailabilityItemDTO {
  date: string;
  isAvailable: boolean;
  availableUnits: number;
}

export interface PublicRoomAvailabilitySummaryItemDTO {
  roomTypeId: string;
  name: string;
  slug: string;
  roomCategory: RoomCategory;
  maxAdults: number;
  maxChildren: number;
  maxOccupancy: number;
  basePricePaise: number;
  currency: 'INR';
  pricingUnit: RoomPricingUnit;
  dates: PublicRoomDateAvailabilityItemDTO[];
}

export interface PublicPropertyAvailabilityDTO {
  propertyId: string;
  timezone: 'Asia/Kolkata';
  startDate: string;
  endDate: string;
  rooms: PublicRoomAvailabilitySummaryItemDTO[];
}

export interface BookingPriceSnapshotDTO {
  currency: 'INR';
  basePricePaise: number;
  pricingUnit: RoomPricingUnit;
  numberOfRooms: number;
  nights: number;
  subtotalPaise: number;
  taxPaise: number;
  taxApplied: boolean;
  grandTotalPaise: number;
  quotedAt: string;
}

export interface TouristBookingGuestDetailsDTO {
  primaryGuestName: string;
  contactEmail: string;
  contactPhone: string;
  specialRequests?: string | null;
}

export interface CreateHoldRequestDTO {
  propertyId: string;
  roomTypeId: string;
  checkInDate: string;
  checkOutDate: string;
  numberOfRooms: number;
  adults: number;
  children: number;
  guestDetails: TouristBookingGuestDetailsDTO;
}

export interface TouristBookingSummaryDTO {
  id: string;
  bookingReference: string;
  touristAccountId: string;
  propertyId: string;
  roomTypeId: string;
  holdId?: string;
  checkInDate: string;
  checkOutDate: string;
  numberOfRooms: number;
  adults: number;
  children: number;
  nights: number;
  status: AccommodationBookingStatus;
  paymentStatus: PaymentStatus;
  priceSnapshot: BookingPriceSnapshotDTO;
  guestDetails: TouristBookingGuestDetailsDTO;
  createdAt: string;
  updatedAt: string;
}

export interface TouristHoldDTO {
  id: string;
  bookingId: string;
  touristAccountId: string;
  propertyId: string;
  roomTypeId: string;
  checkInDate: string;
  checkOutDate: string;
  numberOfRooms: number;
  status: HoldStatus;
  expiresAt: string;
  releasedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HoldBookingResponseDTO {
  hold: TouristHoldDTO;
  booking: TouristBookingSummaryDTO;
}

export interface BookingDisplayPropertyDTO {
  id: string;
  name: string;
  slug: string;
  district: string;
  city: string;
}

export interface BookingDisplayRoomDTO {
  id: string;
  name: string;
  slug: string;
  roomCategory: string;
}

export interface TouristBookingListItemDTO extends TouristBookingSummaryDTO {
  holdId: string;
  property: BookingDisplayPropertyDTO | null;
  roomType: BookingDisplayRoomDTO | null;
}

export interface TouristBookingDetailDTO extends TouristBookingListItemDTO {
  hold: {
    id: string;
    status: HoldStatus;
    expiresAt: string;
    releasedAt: string | null;
  } | null;
  latestPayment: {
    id: string;
    paymentReference: string;
    status: PaymentTransactionStatus;
    providerOrderId: string | null;
    providerPaymentId: string | null;
    reconciliationState: PaymentReconciliationState;
    requiresManualReconciliation: boolean;
    paidAt: string | null;
  } | null;
}

export interface PaginatedTouristBookingsResponseDTO {
  items: TouristBookingListItemDTO[];
  pagination: PaginatedResultMetaDTO;
}

export interface PaymentTransactionDTO {
  id: string;
  paymentReference: string;
  bookingId: string;
  holdId: string;
  provider: PaymentProvider;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  amountPaise: number;
  currency: 'INR';
  status: PaymentTransactionStatus;
  reconciliationState: PaymentReconciliationState;
  requiresManualReconciliation: boolean;
  failureCode: string | null;
  failureDescription: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CheckoutPublicParamsDTO {
  provider: PaymentProvider;
  keyId: string;
  orderId: string;
  amountPaise: number;
  currency: 'INR';
  bookingReference: string;
}

export interface InitiatePaymentResponseDTO {
  payment: PaymentTransactionDTO;
  checkout: CheckoutPublicParamsDTO;
  bookingStatus: AccommodationBookingStatus;
  bookingPaymentStatus: PaymentStatus;
}

export interface VerifyPaymentRequestDTO {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface VerifyPaymentResponseDTO {
  payment: PaymentTransactionDTO;
  bookingStatus: AccommodationBookingStatus;
  bookingPaymentStatus: PaymentStatus;
  holdStatus: HoldStatus;
  confirmed: boolean;
  requiresManualReconciliation: boolean;
}

/**
 * Day 26 Notification & Device Registration Contracts
 */
export interface DeviceRegistrationDTO {
  id: string;
  platform: DevicePlatform;
  provider: PushProvider;
  deviceId: string | null;
  maskedToken: string;
  isActive: boolean;
  lastSeenAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface RegisterDeviceRequestDTO {
  deviceToken: string;
  platform: DevicePlatform;
  deviceId?: string | null;
}

export interface NotificationRoutingPayloadDTO {
  type: NotificationType;
  category: NotificationCategory;
  relatedResourceType: NotificationResourceType;
  relatedResourceId: string;
  bookingId?: string;
}

export interface NotificationItemDTO {
  id: string;
  notificationType: NotificationType;
  category: NotificationCategory;
  title: string;
  body: string;
  dataPayload: NotificationRoutingPayloadDTO;
  relatedResourceType: NotificationResourceType;
  relatedResourceId: string;
  readAt: string | null;
  deliveryStatus: NotificationDeliveryStatus;
  deliveredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedNotificationsResponseDTO {
  items: NotificationItemDTO[];
  unreadCount: number;
  pagination: PaginatedResultMetaDTO;
}

export interface NotificationPreferencesDTO {
  bookingUpdates: boolean;
  paymentUpdates: boolean;
  socialActivity: boolean;
  updatedAt: string;
}

export interface UpdateNotificationPreferencesDTO {
  bookingUpdates?: boolean;
  paymentUpdates?: boolean;
  socialActivity?: boolean;
}
