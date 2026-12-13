import mongoose, { Schema, Document, Model, Types } from 'mongoose';
import {
  BUSINESS_TYPES,
  VERIFICATION_STATUSES,
  KERALA_DISTRICTS,
  type BusinessType,
  type VerificationStatus,
} from '@keram/constants';
import type { IBusinessAddress, IBusinessDocument } from '@keram/shared-types';

export interface IBusinessProfileDocument extends Document {
  accountId: Types.ObjectId;
  businessName: string;
  businessType: BusinessType;
  businessAddress?: IBusinessAddress;
  contactNumber: string;
  verificationStatus: VerificationStatus;
  verifiedAt?: Date | null;
  reviewedAt?: Date | null;
  reviewedBy?: Types.ObjectId | null;
  rejectionReason?: string | null;
  documents: IBusinessDocument[];
  createdAt: Date;
  updatedAt: Date;
}

const PHONE_REGEX = /^\+?[1-9]\d{1,14}$/;
const PINCODE_REGEX = /^[1-9][0-9]{5}$/;

const BusinessAddressSchema = new Schema<IBusinessAddress>(
  {
    street: {
      type: String,
      required: [true, 'Street address is required'],
      trim: true,
      maxlength: [200, 'Street address cannot exceed 200 characters'],
    },
    city: {
      type: String,
      required: [true, 'City/Town is required'],
      trim: true,
      maxlength: [100, 'City cannot exceed 100 characters'],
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
      default: 'Kerala',
      trim: true,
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
  },
  { _id: false }
);

const BusinessDocumentSchema = new Schema<IBusinessDocument>(
  {
    documentType: {
      type: String,
      required: [true, 'Document type is required'],
      trim: true,
    },
    storageKey: {
      type: String,
      required: [true, 'Secure storage reference key is required'],
      trim: true,
      validate: {
        validator: (val: string) => !val.startsWith('http://') && !val.startsWith('https://'),
        message: 'Storage key must be an internal object storage identifier, not a public URL',
      },
    },
    fileName: {
      type: String,
      required: [true, 'Original file name is required'],
      trim: true,
    },
    mimeType: {
      type: String,
      required: [true, 'MIME type is required'],
      trim: true,
    },
    uploadedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const BusinessProfileSchema = new Schema<IBusinessProfileDocument>(
  {
    accountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Account ID is required'],
      unique: true, // Enforces 1 business profile per account
      index: true,
    },
    businessName: {
      type: String,
      required: [true, 'Business legal name is required'],
      trim: true,
      minlength: [2, 'Business name must be at least 2 characters long'],
      maxlength: [100, 'Business name cannot exceed 100 characters'],
    },
    businessType: {
      type: String,
      required: [true, 'Business type is required'],
      enum: {
        values: Object.values(BUSINESS_TYPES),
        message: 'Business type must be one of: {VALUES}',
      },
    },
    businessAddress: {
      type: BusinessAddressSchema,
      required: false,
    },
    contactNumber: {
      type: String,
      required: [true, 'Business contact number is required'],
      trim: true,
      validate: {
        validator: (value: string) => PHONE_REGEX.test(value),
        message: 'Contact number must be a valid E.164 phone number format',
      },
    },
    verificationStatus: {
      type: String,
      required: [true, 'Verification status is required'],
      enum: {
        values: Object.values(VERIFICATION_STATUSES),
        message: 'Verification status must be one of: {VALUES}',
      },
      default: VERIFICATION_STATUSES.PENDING,
      index: true,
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
    documents: {
      type: [BusinessDocumentSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

export const BusinessProfileModel: Model<IBusinessProfileDocument> =
  mongoose.models.BusinessProfile ||
  mongoose.model<IBusinessProfileDocument>('BusinessProfile', BusinessProfileSchema);
