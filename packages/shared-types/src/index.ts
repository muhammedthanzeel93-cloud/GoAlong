import type {
  KeralaDistrict,
  AccountType,
  AccountStatus,
  BusinessType,
  VerificationStatus,
  AdminLevel,
  AdminPermission,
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
