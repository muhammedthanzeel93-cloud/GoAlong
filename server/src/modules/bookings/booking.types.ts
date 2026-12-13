import type { Document, Types } from 'mongoose';
import type {
  BookingStatus,
  HoldStatus,
  PaymentStatus,
  RoomPricingUnit,
} from '@keram/constants';

export interface IPriceSnapshot {
  currency: 'INR';
  basePricePaise: number;
  pricingUnit: RoomPricingUnit;
  numberOfRooms: number;
  nights: number;
  subtotalPaise: number;
  taxPaise: number;
  taxApplied: boolean;
  grandTotalPaise: number;
  quotedAt: Date;
}

export interface IGuestDetails {
  primaryGuestName: string;
  contactEmail: string;
  contactPhone: string;
  specialRequests?: string | null;
}

export interface IBookingDocument extends Document {
  _id: Types.ObjectId;
  bookingReference: string;
  touristAccountId: Types.ObjectId;
  propertyId: Types.ObjectId;
  roomTypeId: Types.ObjectId;
  businessProfileId: Types.ObjectId;
  checkInDate: Date; // UTC midnight representing Asia/Kolkata calendar day (inclusive)
  checkOutDate: Date; // UTC midnight representing Asia/Kolkata calendar day (exclusive)
  numberOfRooms: number;
  adults: number;
  children: number;
  nights: number;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  holdId: Types.ObjectId;
  priceSnapshot: IPriceSnapshot;
  guestDetails: IGuestDetails;
  createdAt: Date;
  updatedAt: Date;
}

export interface IInventoryHoldDocument extends Document {
  _id: Types.ObjectId;
  bookingId: Types.ObjectId;
  touristAccountId: Types.ObjectId;
  propertyId: Types.ObjectId;
  roomTypeId: Types.ObjectId;
  businessProfileId: Types.ObjectId;
  checkInDate: Date;
  checkOutDate: Date;
  stayDates: Date[];
  numberOfRooms: number;
  status: HoldStatus;
  expiresAt: Date;
  releasedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type IdempotencyRecordStatus = 'IN_PROGRESS' | 'COMPLETED';

export interface IBookingIdempotencyDocument extends Document {
  _id: Types.ObjectId;
  touristAccountId: Types.ObjectId;
  idempotencyKey: string;
  requestHash: string;
  status: IdempotencyRecordStatus;
  bookingId: Types.ObjectId | null;
  holdId: Types.ObjectId | null;
  responseStatus: number | null;
  responseSnapshot: HoldResponseDTO | null;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateHoldInputDTO {
  propertyId: string;
  roomTypeId: string;
  checkInDate: string;
  checkOutDate: string;
  numberOfRooms: number;
  adults: number;
  children: number;
  guestDetails: IGuestDetails;
}

export interface PriceSnapshotDTO {
  currency: 'INR';
  basePricePaise: number;
  pricingUnit: RoomPricingUnit;
  numberOfRooms: number;
  nights: number;
  subtotalPaise: number;
  taxPaise: number;
  taxApplied: boolean;
  grandTotalPaise: number;
  quotedAt: Date;
}

export interface BookingSummaryDTO {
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
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  priceSnapshot: PriceSnapshotDTO;
  guestDetails: IGuestDetails;
  createdAt: Date;
  updatedAt: Date;
}

export interface BookingPropertyDisplayDTO {
  id: string;
  name: string;
  slug: string;
  district: string;
  city: string;
}

export interface BookingRoomDisplayDTO {
  id: string;
  name: string;
  slug: string;
  roomCategory: string;
}

export interface TouristBookingListItemDTO extends BookingSummaryDTO {
  holdId: string;
  property: BookingPropertyDisplayDTO | null;
  roomType: BookingRoomDisplayDTO | null;
}

export interface TouristBookingDetailDTO extends TouristBookingListItemDTO {
  hold: {
    id: string;
    status: HoldStatus;
    expiresAt: Date;
    releasedAt: Date | null;
  } | null;
  latestPayment: {
    id: string;
    paymentReference: string;
    status: string;
    providerOrderId: string | null;
    providerPaymentId: string | null;
    reconciliationState: string;
    requiresManualReconciliation: boolean;
    paidAt: Date | null;
  } | null;
}

export interface ListTouristBookingsQueryDTO {
  page: number;
  limit: number;
  scope: 'upcoming' | 'past' | 'all';
  status?: BookingStatus;
}

export interface PaginatedTouristBookingsDTO {
  items: TouristBookingListItemDTO[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

export interface HoldDetailDTO {
  id: string;
  bookingId: string;
  touristAccountId: string;
  propertyId: string;
  roomTypeId: string;
  checkInDate: string;
  checkOutDate: string;
  numberOfRooms: number;
  status: HoldStatus;
  expiresAt: Date;
  releasedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface HoldResponseDTO {
  hold: HoldDetailDTO;
  booking: BookingSummaryDTO;
}

export interface HoldRequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

export interface HoldExpiryBatchResult {
  scannedCount: number;
  expiredCount: number;
  skippedCount: number;
  failedCount: number;
}
