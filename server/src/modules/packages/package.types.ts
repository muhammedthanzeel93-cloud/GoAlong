import type { Document, Types } from 'mongoose';
import type {
  KeralaDistrict,
  PackageCategory,
  PackagePricingUnit,
  PackageStatus,
} from '@keram/constants';

export interface ITravelPackageItineraryDay {
  dayNumber: number;
  title: string;
  description: string;
  activities: string[];
  destinationId?: Types.ObjectId | null;
  estimatedDuration?: string;
}

export interface ITravelPackageGroupPricing {
  minGroupSize: number;
  maxGroupSize?: number | null;
  pricePerPerson: number;
}

export interface ITravelPackageDocument extends Document {
  _id: Types.ObjectId;
  agencyId: Types.ObjectId;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;

  title: string;
  slug: string;
  shortDescription: string;
  description: string;
  packageCategory: PackageCategory;
  tags: string[];

  destinationIds: Types.ObjectId[];
  districts: KeralaDistrict[];
  startLocation: string;
  endLocation: string;
  itinerary: ITravelPackageItineraryDay[];

  durationDays: number;
  durationNights: number;
  inclusions: string[];
  exclusions: string[];
  importantInformation?: string | null;
  cancellationPolicy: string;

  currency: 'INR';
  basePrice: number;
  childPrice?: number | null;
  groupPricing?: ITravelPackageGroupPricing | null;
  pricingUnit: PackagePricingUnit;

  coverMediaId: Types.ObjectId;
  galleryMediaIds: Types.ObjectId[];

  status: PackageStatus;
  submittedAt: Date | null;
  publishedAt: Date | null;
  reviewedAt: Date | null;
  reviewedBy: Types.ObjectId | null;
  rejectionReason: string | null;
  deletedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export interface PackageItineraryDayDTO {
  dayNumber: number;
  title: string;
  description: string;
  activities: string[];
  destinationId: string | null;
  estimatedDuration?: string;
}

export interface PackageGroupPricingDTO {
  minGroupSize: number;
  maxGroupSize?: number | null;
  pricePerPerson: number;
}

export interface BusinessPackageDTO {
  id: string;
  agencyId: string;
  createdBy: string;
  updatedBy: string;
  title: string;
  slug: string;
  shortDescription: string;
  description: string;
  packageCategory: PackageCategory;
  tags: string[];
  destinationIds: string[];
  districts: KeralaDistrict[];
  startLocation: string;
  endLocation: string;
  itinerary: PackageItineraryDayDTO[];
  durationDays: number;
  durationNights: number;
  inclusions: string[];
  exclusions: string[];
  importantInformation?: string | null;
  cancellationPolicy: string;
  currency: 'INR';
  basePrice: number;
  childPrice?: number | null;
  groupPricing?: PackageGroupPricingDTO | null;
  pricingUnit: PackagePricingUnit;
  coverMediaId: string;
  galleryMediaIds: string[];
  status: PackageStatus;
  submittedAt: Date | null;
  publishedAt: Date | null;
  reviewedAt: Date | null;
  reviewedBy: string | null;
  rejectionReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicPackageAgencySummary {
  id: string;
  agencyName: string;
  district: KeralaDistrict;
  businessCategory: string;
}

export interface PublicPackageDestinationSummary {
  id: string;
  name: string;
  slug: string;
  district: KeralaDistrict;
}

export interface PublicPackageMediaSummary {
  id: string;
  url: string;
  altText?: string;
}

/**
 * Strictly sanitized public package representation.
 * Never includes private agency documents, account info, review notes, or storage keys.
 */
export interface PublicPackageSummaryDTO {
  id: string;
  title: string;
  slug: string;
  shortDescription: string;
  packageCategory: PackageCategory;
  tags: string[];
  districts: KeralaDistrict[];
  startLocation: string;
  endLocation: string;
  durationDays: number;
  durationNights: number;
  currency: 'INR';
  basePrice: number;
  childPrice?: number | null;
  pricingUnit: PackagePricingUnit;
  coverMedia: PublicPackageMediaSummary | null;
  agency: PublicPackageAgencySummary;
  destinations: PublicPackageDestinationSummary[];
  publishedAt: Date | null;
}

export interface PublicPackageDetailDTO extends PublicPackageSummaryDTO {
  description: string;
  itinerary: PackageItineraryDayDTO[];
  inclusions: string[];
  exclusions: string[];
  importantInformation?: string | null;
  cancellationPolicy: string;
  groupPricing?: PackageGroupPricingDTO | null;
  galleryMedia: PublicPackageMediaSummary[];
}

export interface AdminPackageSummaryDTO {
  id: string;
  agencyId: string;
  agencyName?: string;
  title: string;
  slug: string;
  packageCategory: PackageCategory;
  districts: KeralaDistrict[];
  durationDays: number;
  durationNights: number;
  currency: 'INR';
  basePrice: number;
  status: PackageStatus;
  submittedAt: Date | null;
  publishedAt: Date | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AdminPackageDetailDTO {
  package: BusinessPackageDTO;
  agency: {
    id: string;
    agencyName: string;
    registrationNumber: string;
    verificationStatus: string;
    district: KeralaDistrict;
  } | null;
  destinations: PublicPackageDestinationSummary[];
}

export interface PaginatedResult<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

export interface CreatePackageItineraryDayInput {
  dayNumber: number;
  title: string;
  description: string;
  activities: string[];
  destinationId?: string | null;
  estimatedDuration?: string;
}

export interface CreatePackageDTO {
  title: string;
  shortDescription: string;
  description: string;
  packageCategory: PackageCategory;
  tags?: string[];
  destinationIds: string[];
  startLocation: string;
  endLocation: string;
  itinerary: CreatePackageItineraryDayInput[];
  durationDays: number;
  durationNights: number;
  inclusions: string[];
  exclusions: string[];
  importantInformation?: string | null;
  cancellationPolicy: string;
  currency?: 'INR';
  basePrice: number;
  childPrice?: number | null;
  groupPricing?: PackageGroupPricingDTO | null;
  pricingUnit?: PackagePricingUnit;
  coverMediaId: string;
  galleryMediaIds?: string[];
}

export type UpdatePackageDTO = Partial<CreatePackageDTO>;

export interface BusinessListPackagesQuery {
  page?: number;
  limit?: number;
  status?: PackageStatus;
  packageCategory?: PackageCategory;
  search?: string;
  sortBy?: 'createdAt' | 'updatedAt' | 'basePrice';
  sortOrder?: 'asc' | 'desc';
}

export interface PublicPackagesQuery {
  page?: number;
  limit?: number;
  destinationId?: string;
  district?: KeralaDistrict;
  packageCategory?: PackageCategory;
  minDays?: number;
  maxDays?: number;
  minPrice?: number;
  maxPrice?: number;
  sortBy?: 'newest' | 'price_asc' | 'price_desc' | 'duration_asc' | 'duration_desc';
}

export interface PublicSearchPackagesQuery extends PublicPackagesQuery {
  q: string;
}

export interface AdminListPackagesQuery {
  page?: number;
  limit?: number;
  status?: PackageStatus;
  agencyId?: string;
  packageCategory?: PackageCategory;
  search?: string;
  sortBy?: 'submittedAt' | 'createdAt' | 'updatedAt';
  sortOrder?: 'asc' | 'desc';
}

export interface AdminReviewPackageDTO {
  action: 'APPROVE' | 'REJECT';
  reason?: string;
}

export interface PackageRequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

export const EDITABLE_PACKAGE_STATUSES: readonly PackageStatus[] = ['DRAFT', 'REJECTED'];
export const SUBMITTABLE_PACKAGE_STATUSES: readonly PackageStatus[] = ['DRAFT', 'REJECTED'];
