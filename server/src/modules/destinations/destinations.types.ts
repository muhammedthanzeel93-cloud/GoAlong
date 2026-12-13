import type { Document, Types } from 'mongoose';
import type {
  KeralaDistrict,
  DestinationVerificationStatus,
  DestinationPublicationStatus,
  DestinationSubmissionStatus,
} from '@keram/constants';

export interface IGeoPoint {
  type: 'Point';
  coordinates: [number, number]; // [longitude, latitude]
}

export interface IDestinationImage {
  url: string;
  caption?: string;
  isCover?: boolean;
}

export interface IEntryFee {
  amount: number;
  currency: string;
  isFree: boolean;
}

export interface IDestinationDocument extends Document {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  description: string;
  shortDescription: string;
  categoryIds: Types.ObjectId[];
  location: IGeoPoint;
  address: string;
  district: KeralaDistrict;
  locality?: string;
  images: IDestinationImage[];
  facilities: string[];
  bestTimeToVisit?: string;
  entryFee: IEntryFee;
  verificationStatus: DestinationVerificationStatus;
  publicationStatus: DestinationPublicationStatus;
  createdBy: Types.ObjectId;
  verifiedBy?: Types.ObjectId;
  publishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface IDestinationCategoryDocument extends Document {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  description?: string;
  icon?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IDestinationSubmissionDocument extends Document {
  _id: Types.ObjectId;
  submittedBy: Types.ObjectId;
  name: string;
  description: string;
  categoryIds: Types.ObjectId[];
  submittedLocation: IGeoPoint;
  submittedAddress: string;
  district: KeralaDistrict;
  imageMediaIds: string[];
  submissionStatus: DestinationSubmissionStatus;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  reviewNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface DestinationFilterQuery {
  page?: number;
  limit?: number;
  district?: KeralaDistrict;
  categoryId?: string;
  search?: string;
  sortBy?: 'name' | 'createdAt' | 'publishedAt';
  sortOrder?: 'asc' | 'desc';
}

export interface DestinationSearchResult {
  destinations: IDestinationDocument[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface NearbyDestinationQuery {
  latitude: number;
  longitude: number;
  radiusKm?: number;
  categoryId?: string;
  page?: number;
  limit?: number;
}

export interface IDestinationWithDistance extends Omit<IDestinationDocument, 'id'> {
  distanceKm: number;
  distanceMeters?: number;
}

export interface NearbyDestinationsResult {
  destinations: IDestinationWithDistance[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  radiusKm: number;
  searchCenter: {
    latitude: number;
    longitude: number;
  };
}

