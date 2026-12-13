import mongoose, { Schema, Document, Model } from 'mongoose';
import {
  ACCOUNT_TYPES,
  ACCOUNT_STATUSES,
  type AccountType,
  type AccountStatus,
} from '@keram/constants';

export interface IAccountDocument extends Document {
  email: string;
  passwordHash: string;
  accountType: AccountType;
  status: AccountStatus;
  emailVerifiedAt: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const AccountSchema = new Schema<IAccountDocument>(
  {
    email: {
      type: String,
      required: [true, 'Email address is required'],
      unique: true,
      trim: true,
      lowercase: true,
      index: true,
      validate: {
        validator: (value: string) => EMAIL_REGEX.test(value),
        message: 'Invalid email address format',
      },
      set: (value: string) => (typeof value === 'string' ? value.trim().toLowerCase() : value),
    },
    passwordHash: {
      type: String,
      required: [true, 'Password hash is required'],
      select: false, // Prevents accidental exposure in find queries
    },
    accountType: {
      type: String,
      required: [true, 'Account type is required'],
      enum: {
        values: Object.values(ACCOUNT_TYPES),
        message: 'Account type must be one of: {VALUES}',
      },
    },
    status: {
      type: String,
      required: [true, 'Account status is required'],
      enum: {
        values: Object.values(ACCOUNT_STATUSES),
        message: 'Account status must be one of: {VALUES}',
      },
      default: ACCOUNT_STATUSES.ACTIVE,
    },
    emailVerifiedAt: {
      type: Date,
      default: null,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.passwordHash;
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.passwordHash;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Pre-save normalization hook to ensure email lowercase and trimmed before persistence
AccountSchema.pre('save', function (next) {
  if (this.isModified('email') && this.email) {
    this.email = this.email.trim().toLowerCase();
  }
  next();
});

// Compound index for admin directory search and filtering
AccountSchema.index(
  { accountType: 1, status: 1, createdAt: -1 },
  { name: 'idx_accounts_admin_listing' }
);

export const AccountModel: Model<IAccountDocument> =
  mongoose.models.Account || mongoose.model<IAccountDocument>('Account', AccountSchema);
