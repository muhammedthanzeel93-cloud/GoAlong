import type { Document, Types } from 'mongoose';
import type {
  AgencyCategory,
  AgencyDocumentMimeType,
  AgencyDocumentType,
  AgencyDocumentUploadStatus,
  KeralaDistrict,
  VerificationStatus,
} from '@keram/constants';
import type { IStorageProvider } from '../../shared/storage/storage-provider.interface.js';

export interface IAgencyDocument extends Document {
  _id: Types.ObjectId;
  accountId: Types.ObjectId;
  businessProfileId: Types.ObjectId;
  agencyName: string;
  registrationNumber: string;
  businessCategory: AgencyCategory;
  description: string;
  contactEmail: string;
  contactPhone: string;
  website: string | null;
  address: string;
  district: KeralaDistrict;
  state: string;
  pincode: string;
  logoMediaId: Types.ObjectId | null;
  verificationStatus: VerificationStatus;
  verifiedAt: Date | null;
  reviewedAt: Date | null;
  reviewedBy: Types.ObjectId | null;
  rejectionReason: string | null;
  documentsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export type AgencyDocumentStorageProvider = 'NONE' | 'LOCAL' | 'S3' | 'TEST_STORAGE';

export interface IAgencyVerificationDocument extends Document {
  _id: Types.ObjectId;
  agencyId: Types.ObjectId;
  accountId: Types.ObjectId;
  documentType: AgencyDocumentType;
  fileName: string;
  mimeType: AgencyDocumentMimeType;
  fileSizeBytes: number;
  storageKey: string;
  storageProvider: AgencyDocumentStorageProvider;
  uploadStatus: AgencyDocumentUploadStatus;
  checksumSha256: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AgencyDTO {
  id: string;
  accountId: string;
  businessProfileId: string;
  agencyName: string;
  registrationNumber: string;
  businessCategory: AgencyCategory;
  description: string;
  contactEmail: string;
  contactPhone: string;
  website: string | null;
  address: string;
  district: KeralaDistrict;
  state: string;
  pincode: string;
  logoMediaId: string | null;
  verificationStatus: VerificationStatus;
  verifiedAt: Date | null;
  reviewedAt: Date | null;
  reviewedBy: string | null;
  rejectionReason: string | null;
  documentsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Public-safe metadata representation of a verification document.
 * Strictly omits storageKey and internal storageProvider details.
 */
export interface AgencyDocumentDTO {
  id: string;
  agencyId: string;
  documentType: AgencyDocumentType;
  fileName: string;
  mimeType: AgencyDocumentMimeType;
  fileSizeBytes: number;
  uploadStatus: AgencyDocumentUploadStatus;
  checksumSha256: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AgencyWithDocumentsDTO {
  agency: AgencyDTO;
  documents: AgencyDocumentDTO[];
}

export interface AdminAgencySummaryDTO {
  id: string;
  accountId: string;
  agencyName: string;
  registrationNumber: string;
  businessCategory: AgencyCategory;
  district: KeralaDistrict;
  contactEmail: string;
  contactPhone: string;
  verificationStatus: VerificationStatus;
  documentsCount: number;
  verifiedAt: Date | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AdminAgencyDetailsDTO {
  agency: AgencyDTO;
  businessProfile: {
    id: string;
    businessName: string;
    businessType: string;
    contactNumber: string;
    verificationStatus: VerificationStatus;
  } | null;
  documents: AgencyDocumentDTO[];
}

export interface AdminPaginatedAgenciesResult {
  agencies: AdminAgencySummaryDTO[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

export interface CreateAgencyDTO {
  agencyName: string;
  registrationNumber: string;
  businessCategory: AgencyCategory;
  description: string;
  contactEmail: string;
  contactPhone: string;
  website?: string | null;
  address: string;
  district: KeralaDistrict;
  state?: string;
  pincode: string;
  logoMediaId?: string | null;
}

export type UpdateAgencyDTO = Partial<CreateAgencyDTO>;

export interface UploadAgencyDocumentDTO {
  documentType: AgencyDocumentType;
  fileName: string;
  mimeType: AgencyDocumentMimeType;
  fileSizeBytes: number;
  fileHeaderBase64?: string;
  fileSignatureHex?: string;
  fileContentBase64?: string;
}

export interface AdminReviewAgencyDTO {
  status: VerificationStatus;
  rejectionReason?: string;
  notes?: string;
}

export interface AdminListAgenciesQuery {
  page?: number;
  limit?: number;
  verificationStatus?: VerificationStatus;
  district?: KeralaDistrict;
  businessCategory?: AgencyCategory;
  search?: string;
  sortBy?: 'createdAt' | 'updatedAt' | 'agencyName';
  sortOrder?: 'asc' | 'desc';
}

export interface AgencyRequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

export interface IAgencyDocumentStorageAdapter {
  readonly isConfigured: boolean;
  readonly providerName: AgencyDocumentStorageProvider;
  readonly provider?: IStorageProvider;
}

/**
 * Authoritative state transition table for Admin Agency Verification.
 */
export const ALLOWED_AGENCY_VERIFICATION_TRANSITIONS: Record<
  VerificationStatus,
  readonly VerificationStatus[]
> = {
  PENDING: ['UNDER_REVIEW', 'VERIFIED', 'REJECTED'],
  UNDER_REVIEW: ['VERIFIED', 'REJECTED'],
  REJECTED: ['UNDER_REVIEW'],
  VERIFIED: [],
};
