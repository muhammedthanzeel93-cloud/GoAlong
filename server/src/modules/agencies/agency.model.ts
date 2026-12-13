import mongoose, { Schema, type Model } from 'mongoose';
import {
  AGENCY_CATEGORIES,
  AGENCY_DOCUMENT_MIME_TYPES,
  AGENCY_DOCUMENT_TYPES,
  AGENCY_DOCUMENT_UPLOAD_STATUSES,
  KERALA_DISTRICTS,
  MAX_AGENCY_DOCUMENT_SIZE_BYTES,
  VERIFICATION_STATUSES,
} from '@keram/constants';
import type {
  IAgencyDocument,
  IAgencyVerificationDocument,
} from './agency.types.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const E164_PHONE_REGEX = /^\+?[1-9]\d{1,14}$/;
const PINCODE_REGEX = /^[1-9][0-9]{5}$/;

const AgencySchema = new Schema<IAgencyDocument>(
  {
    accountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Business account ID is required'],
    },
    businessProfileId: {
      type: Schema.Types.ObjectId,
      ref: 'BusinessProfile',
      required: [true, 'Business profile ID is required'],
    },
    agencyName: {
      type: String,
      required: [true, 'Agency name is required'],
      trim: true,
      minlength: [2, 'Agency name must be at least 2 characters long'],
      maxlength: [120, 'Agency name cannot exceed 120 characters'],
    },
    registrationNumber: {
      type: String,
      required: [true, 'Official registration number is required'],
      trim: true,
      uppercase: true,
      minlength: [3, 'Registration number must be at least 3 characters long'],
      maxlength: [50, 'Registration number cannot exceed 50 characters'],
    },
    businessCategory: {
      type: String,
      required: [true, 'Business category is required'],
      enum: {
        values: Object.values(AGENCY_CATEGORIES),
        message: 'Business category must be one of: {VALUES}',
      },
    },
    description: {
      type: String,
      required: [true, 'Agency description is required'],
      trim: true,
      minlength: [10, 'Description must be at least 10 characters long'],
      maxlength: [2000, 'Description cannot exceed 2000 characters'],
    },
    contactEmail: {
      type: String,
      required: [true, 'Contact email is required'],
      trim: true,
      lowercase: true,
      validate: {
        validator: (value: string) => EMAIL_REGEX.test(value),
        message: 'Invalid contact email address format',
      },
    },
    contactPhone: {
      type: String,
      required: [true, 'Contact phone number is required'],
      trim: true,
      validate: {
        validator: (value: string) => E164_PHONE_REGEX.test(value),
        message: 'Contact phone must be a valid E.164 phone number format',
      },
    },
    website: {
      type: String,
      trim: true,
      default: null,
      validate: {
        validator: (value: string | null) =>
          value === null ||
          value === undefined ||
          /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(value),
        message: 'Website must be a valid HTTP/HTTPS URL',
      },
    },
    address: {
      type: String,
      required: [true, 'Agency office address is required'],
      trim: true,
      minlength: [5, 'Address must be at least 5 characters long'],
      maxlength: [300, 'Address cannot exceed 300 characters'],
    },
    district: {
      type: String,
      required: [true, 'Kerala district is required'],
      enum: {
        values: KERALA_DISTRICTS,
        message: 'District must be one of the 14 official Kerala districts',
      },
    },
    state: {
      type: String,
      trim: true,
      default: 'Kerala',
      maxlength: [100, 'State cannot exceed 100 characters'],
    },
    pincode: {
      type: String,
      required: [true, 'Postal PIN code is required'],
      trim: true,
      validate: {
        validator: (value: string) => PINCODE_REGEX.test(value),
        message: 'PIN code must be a valid 6-digit Indian postal code',
      },
    },
    logoMediaId: {
      type: Schema.Types.ObjectId,
      ref: 'Media',
      default: null,
    },
    verificationStatus: {
      type: String,
      required: [true, 'Verification status is required'],
      enum: {
        values: Object.values(VERIFICATION_STATUSES),
        message: 'Verification status must be one of: {VALUES}',
      },
      default: VERIFICATION_STATUSES.PENDING,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      default: null,
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: [1000, 'Rejection reason cannot exceed 1000 characters'],
      default: null,
    },
    documentsCount: {
      type: Number,
      default: 0,
      min: [0, 'Documents count cannot be negative'],
    },
  },
  {
    collection: 'agencies',
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Authoritative uniqueness & ESR query indexes
AgencySchema.index({ accountId: 1 }, { unique: true, name: 'idx_agencies_account_unique' });
AgencySchema.index(
  { businessProfileId: 1 },
  { unique: true, name: 'idx_agencies_business_profile_unique' }
);
AgencySchema.index(
  { registrationNumber: 1 },
  { unique: true, name: 'idx_agencies_registration_number_unique' }
);
AgencySchema.index(
  { verificationStatus: 1, createdAt: -1 },
  { name: 'idx_agencies_status_created' }
);
AgencySchema.index(
  { district: 1, verificationStatus: 1, createdAt: -1 },
  { name: 'idx_agencies_district_status_created' }
);
AgencySchema.index(
  { businessCategory: 1, verificationStatus: 1, createdAt: -1 },
  { name: 'idx_agencies_category_status_created' }
);

export const AgencyModel: Model<IAgencyDocument> =
  (mongoose.models.Agency as Model<IAgencyDocument>) ||
  mongoose.model<IAgencyDocument>('Agency', AgencySchema);

const AgencyDocumentSchema = new Schema<IAgencyVerificationDocument>(
  {
    agencyId: {
      type: Schema.Types.ObjectId,
      ref: 'Agency',
      required: [true, 'Agency ID is required'],
      index: true,
    },
    accountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Owner account ID is required'],
      index: true,
    },
    documentType: {
      type: String,
      required: [true, 'Document type is required'],
      enum: {
        values: Object.values(AGENCY_DOCUMENT_TYPES),
        message: 'Document type must be one of: {VALUES}',
      },
    },
    fileName: {
      type: String,
      required: [true, 'Sanitized file name is required'],
      trim: true,
      maxlength: [255, 'File name cannot exceed 255 characters'],
    },
    mimeType: {
      type: String,
      required: [true, 'Allowlisted MIME type is required'],
      enum: {
        values: Object.values(AGENCY_DOCUMENT_MIME_TYPES),
        message: 'MIME type must be one of: {VALUES}',
      },
    },
    fileSizeBytes: {
      type: Number,
      required: [true, 'File size in bytes is required'],
      min: [1, 'File size must be at least 1 byte'],
      max: [
        MAX_AGENCY_DOCUMENT_SIZE_BYTES,
        `File size cannot exceed ${MAX_AGENCY_DOCUMENT_SIZE_BYTES} bytes (5 MB)`,
      ],
    },
    storageKey: {
      type: String,
      required: [true, 'Internal private storage key is required'],
      trim: true,
      select: false,
      validate: {
        validator: (val: string) =>
          !val.startsWith('http://') && !val.startsWith('https://'),
        message: 'Storage key must be a server-generated private object key, never a URL',
      },
    },
    storageProvider: {
      type: String,
      enum: ['NONE', 'LOCAL', 'S3', 'TEST_STORAGE'],
      default: 'NONE',
      select: false,
    },
    uploadStatus: {
      type: String,
      required: [true, 'Upload status is required'],
      enum: {
        values: Object.values(AGENCY_DOCUMENT_UPLOAD_STATUSES),
        message: 'Upload status must be one of: {VALUES}',
      },
      default: AGENCY_DOCUMENT_UPLOAD_STATUSES.METADATA_REGISTERED,
    },
    checksumSha256: {
      type: String,
      default: null,
      trim: true,
      validate: {
        validator: (val: string | null) =>
          val === null || val === undefined || /^[a-fA-F0-9]{64}$/.test(val),
        message: 'Checksum must be a valid 64-character SHA-256 hex digest',
      },
    },
  },
  {
    collection: 'agencyDocuments',
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.storageKey;
        delete ret.storageProvider;
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.storageKey;
        delete ret.storageProvider;
        delete ret.__v;
        return ret;
      },
    },
  }
);

AgencyDocumentSchema.index(
  { agencyId: 1, createdAt: -1 },
  { name: 'idx_agency_docs_agency_created' }
);
AgencyDocumentSchema.index(
  { accountId: 1, agencyId: 1, createdAt: -1 },
  { name: 'idx_agency_docs_owner_agency_created' }
);

export const AgencyDocumentModel: Model<IAgencyVerificationDocument> =
  (mongoose.models.AgencyDocument as Model<IAgencyVerificationDocument>) ||
  mongoose.model<IAgencyVerificationDocument>('AgencyDocument', AgencyDocumentSchema);
