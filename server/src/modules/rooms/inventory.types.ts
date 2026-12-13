import type { Document, Types } from 'mongoose';

export interface IRoomInventoryDocument extends Document {
  _id: Types.ObjectId;
  propertyId: Types.ObjectId;
  roomTypeId: Types.ObjectId;
  businessProfileId: Types.ObjectId;
  date: Date; // Normalized UTC midnight representing Asia/Kolkata calendar day
  totalUnits: number;
  availableUnits: number;
  blockedUnits: number;
  maintenanceUnits: number;
  __v?: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface GetBusinessInventoryQuery {
  startDate: string;
  endDate: string;
  page: number;
  limit: number;
}

export interface BulkUpsertInventoryDTO {
  startDate: string;
  endDate: string;
  totalUnits: number;
  blockedUnits?: number;
  maintenanceUnits?: number;
}

export interface PatchInventoryDTO {
  totalUnits?: number;
  availableUnits?: number;
  blockedUnits?: number;
  maintenanceUnits?: number;
}

export interface BlockDatesDTO {
  startDate: string;
  endDate: string;
  units: number;
  blockType: 'MAINTENANCE' | 'OWNER_BLOCK';
  reason: string;
}

export interface UnblockDatesDTO {
  startDate: string;
  endDate: string;
  units: number;
  blockType: 'MAINTENANCE' | 'OWNER_BLOCK';
  reason?: string;
}

export interface PublicAvailabilityQuery {
  startDate: string;
  endDate: string;
  roomTypeId?: string;
  adults?: number;
  children?: number;
}

export interface BusinessRoomInventoryDTO {
  id: string;
  propertyId: string;
  roomTypeId: string;
  businessProfileId: string;
  date: string; // YYYY-MM-DD (Asia/Kolkata)
  totalUnits: number;
  availableUnits: number;
  blockedUnits: number;
  maintenanceUnits: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicRoomDateAvailabilityDTO {
  date: string; // YYYY-MM-DD (Asia/Kolkata)
  isAvailable: boolean;
  availableUnits: number;
}

export interface PublicRoomAvailabilitySummaryDTO {
  roomTypeId: string;
  name: string;
  slug: string;
  roomCategory: string;
  maxAdults: number;
  maxChildren: number;
  maxOccupancy: number;
  basePricePaise: number;
  currency: 'INR';
  pricingUnit: string;
  dates: PublicRoomDateAvailabilityDTO[];
}

export interface PublicPropertyAvailabilityResult {
  propertyId: string;
  timezone: 'Asia/Kolkata';
  startDate: string;
  endDate: string;
  rooms: PublicRoomAvailabilitySummaryDTO[];
}
