import type { Document, Types } from 'mongoose';
import {
  PROPERTY_STATUSES,
  type KeralaDistrict,
  type PropertyFacility,
  type PropertyStatus,
  type PropertyType,
} from '@keram/constants';

export const EDITABLE_PROPERTY_STATUSES: PropertyStatus[] = [
  PROPERTY_STATUSES.DRAFT,
  PROPERTY_STATUSES.REJECTED,
];

export const SUBMITTABLE_PROPERTY_STATUSES: PropertyStatus[] = [
  PROPERTY_STATUSES.DRAFT,
];

export interface IPropertyGeoPoint {
  type: 'Point';
  coordinates: [number, number]; // [longitude, latitude]
}

export interface IPropertyDocument extends Document {
  _id: Types.ObjectId;
  businessProfileId: Types.ObjectId;
  accountId: Types.ObjectId;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
  name: string;
  slug: string;
  propertyType: PropertyType;
  shortDescription: string;
  description: string;
  address: string;
  district: KeralaDistrict;
  city: string;
  state: string;
  postalCode: string;
  location: IPropertyGeoPoint;
  contactPhone: string;
  contactEmail: string;
  website?: string | null;
  facilities: PropertyFacility[];
  coverMediaId: Types.ObjectId;
  galleryMediaIds: Types.ObjectId[];
  status: PropertyStatus;
  submittedAt?: Date | null;
  publishedAt?: Date | null;
  reviewedAt?: Date | null;
  reviewedBy?: Types.ObjectId | null;
  rejectionReason?: string | null;
  deletedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreatePropertyDTO {
  name: string;
  propertyType: PropertyType;
  shortDescription: string;
  description: string;
  address: string;
  district: KeralaDistrict;
  city: string;
  state?: string;
  postalCode: string;
  location: {
    type: 'Point';
    coordinates: [number, number];
  };
  contactPhone: string;
  contactEmail: string;
  website?: string | null;
  facilities?: PropertyFacility[];
  coverMediaId: string;
  galleryMediaIds?: string[];
}

export type UpdatePropertyDTO = Partial<CreatePropertyDTO>;

export interface BusinessListPropertiesQuery {
  page: number;
  limit: number;
  status?: PropertyStatus;
  propertyType?: PropertyType;
  search?: string;
  sortBy: 'createdAt' | 'updatedAt' | 'name';
  sortOrder: 'asc' | 'desc';
}

export interface PublicPropertiesQuery {
  page: number;
  limit: number;
  district?: KeralaDistrict;
  propertyType?: PropertyType;
  facilities?: PropertyFacility[];
  search?: string;
  sortBy: 'newest' | 'name_asc' | 'name_desc';
}

export interface NearbyPropertiesQuery {
  latitude: number;
  longitude: number;
  radius: number;
  district?: KeralaDistrict;
  propertyType?: PropertyType;
  facilities?: PropertyFacility[];
  page: number;
  limit: number;
}

export interface AdminListPropertiesQuery {
  page: number;
  limit: number;
  status?: PropertyStatus;
  businessProfileId?: string;
  district?: KeralaDistrict;
  propertyType?: PropertyType;
  search?: string;
  sortBy: 'submittedAt' | 'createdAt' | 'updatedAt';
  sortOrder: 'asc' | 'desc';
}

export interface AdminReviewPropertyDTO {
  action: 'APPROVE' | 'REJECT';
  reason?: string;
}

export interface PropertyRequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

export interface BusinessPropertyDTO {
  id: string;
  businessProfileId: string;
  accountId: string;
  createdBy: string;
  updatedBy: string;
  name: string;
  slug: string;
  propertyType: PropertyType;
  shortDescription: string;
  description: string;
  address: string;
  district: KeralaDistrict;
  city: string;
  state: string;
  postalCode: string;
  location: IPropertyGeoPoint;
  contactPhone: string;
  contactEmail: string;
  website: string | null;
  facilities: PropertyFacility[];
  coverMediaId: string;
  galleryMediaIds: string[];
  status: PropertyStatus;
  submittedAt: Date | null;
  publishedAt: Date | null;
  reviewedAt: Date | null;
  reviewedBy: string | null;
  rejectionReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicPropertyMediaSummary {
  id: string;
  url: string;
  altText?: string;
}

export interface PublicPropertyBusinessSummary {
  id: string;
  businessName: string;
  businessType: string;
}

export interface PublicPropertySummaryDTO {
  id: string;
  name: string;
  slug: string;
  propertyType: PropertyType;
  shortDescription: string;
  district: KeralaDistrict;
  city: string;
  state: string;
  location: IPropertyGeoPoint;
  facilities: PropertyFacility[];
  coverMedia: PublicPropertyMediaSummary | null;
  business: PublicPropertyBusinessSummary;
  publishedAt: Date | null;
}

export interface NearbyPropertySummaryDTO extends PublicPropertySummaryDTO {
  distanceMeters: number;
  distanceKm: number;
}

export interface PublicPropertyDetailDTO extends PublicPropertySummaryDTO {
  description: string;
  address: string;
  postalCode: string;
  contactPhone: string;
  contactEmail: string;
  website: string | null;
  galleryMedia: PublicPropertyMediaSummary[];
}

export interface AdminPropertySummaryDTO {
  id: string;
  name: string;
  slug: string;
  propertyType: PropertyType;
  businessProfileId: string;
  businessName?: string;
  district: KeralaDistrict;
  city: string;
  status: PropertyStatus;
  submittedAt: Date | null;
  publishedAt: Date | null;
  reviewedAt: Date | null;
  rejectionReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AdminPropertyDetailDTO {
  property: BusinessPropertyDTO;
  business: {
    id: string;
    businessName: string;
    businessType: string;
    verificationStatus: string;
  } | null;
}

export interface PropertyPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface PaginatedPropertiesResult<T> {
  items: T[];
  pagination: PropertyPaginationMeta;
}

export interface NearbyPropertiesResult extends PaginatedPropertiesResult<NearbyPropertySummaryDTO> {
  radiusKm: number;
  searchCenter: {
    latitude: number;
    longitude: number;
  };
}
