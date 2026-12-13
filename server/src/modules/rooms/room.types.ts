import type { Document, Types } from 'mongoose';
import {
  PROPERTY_STATUSES,
  ROOM_TYPE_STATUSES,
  type PropertyStatus,
  type RoomCategory,
  type RoomFacility,
  type RoomPricingUnit,
  type RoomSizeUnit,
  type RoomTypeStatus,
} from '@keram/constants';

export const AUTHORABLE_PROPERTY_STATUSES: PropertyStatus[] = [
  PROPERTY_STATUSES.DRAFT,
  PROPERTY_STATUSES.REJECTED,
  PROPERTY_STATUSES.PUBLISHED,
];

export const EDITABLE_ROOM_STATUSES: RoomTypeStatus[] = [
  ROOM_TYPE_STATUSES.ACTIVE,
  ROOM_TYPE_STATUSES.INACTIVE,
];

export interface IRoomTypeDocument extends Document {
  _id: Types.ObjectId;
  propertyId: Types.ObjectId;
  businessProfileId: Types.ObjectId;
  accountId: Types.ObjectId;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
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
  coverMediaId?: Types.ObjectId | null;
  galleryMediaIds: Types.ObjectId[];
  status: RoomTypeStatus;
  deletedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateRoomTypeDTO {
  name: string;
  description: string;
  roomCategory: RoomCategory;
  maxAdults: number;
  maxChildren: number;
  maxOccupancy: number;
  bedConfiguration: string;
  bedCount: number;
  roomSize: number;
  roomSizeUnit?: RoomSizeUnit;
  facilities?: RoomFacility[];
  basePricePaise: number;
  currency?: 'INR';
  pricingUnit?: RoomPricingUnit;
  coverMediaId?: string | null;
  galleryMediaIds?: string[];
  status?: 'ACTIVE' | 'INACTIVE';
}

export type UpdateRoomTypeDTO = Partial<CreateRoomTypeDTO>;

export interface BusinessListRoomsQuery {
  page: number;
  limit: number;
  status?: RoomTypeStatus;
  roomCategory?: RoomCategory;
  sortBy: 'createdAt' | 'updatedAt' | 'basePricePaise' | 'name';
  sortOrder: 'asc' | 'desc';
}

export interface PublicListPropertyRoomsQuery {
  page: number;
  limit: number;
  roomCategory?: RoomCategory;
  minOccupancy?: number;
  sortBy: 'price_asc' | 'price_desc' | 'occupancy_desc' | 'newest';
}

export interface RoomRequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

export interface BusinessRoomTypeDTO {
  id: string;
  propertyId: string;
  businessProfileId: string;
  accountId: string;
  createdBy: string;
  updatedBy: string;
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
  coverMediaId: string | null;
  galleryMediaIds: string[];
  status: RoomTypeStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicRoomMediaSummary {
  id: string;
  url: string;
  altText?: string;
}

export interface PublicRoomTypeSummaryDTO {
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
  coverMedia: PublicRoomMediaSummary | null;
}

export interface PublicRoomTypeDetailDTO extends PublicRoomTypeSummaryDTO {
  galleryMedia: PublicRoomMediaSummary[];
  property: {
    id: string;
    name: string;
    slug: string;
    district: string;
    city: string;
  };
}

export interface RoomPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface PaginatedRoomsResult<T> {
  items: T[];
  pagination: RoomPaginationMeta;
}
