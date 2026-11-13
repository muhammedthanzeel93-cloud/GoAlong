import mongoose, { Schema, Document, Model, Types } from 'mongoose';
import {
  ADMIN_LEVELS,
  ADMIN_PERMISSIONS,
  type AdminLevel,
  type AdminPermission,
} from '@keram/constants';

export interface IAdminProfileDocument extends Document {
  accountId: Types.ObjectId;
  displayName: string;
  permissions: AdminPermission[];
  adminLevel: AdminLevel;
  mfaEnabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const AdminProfileSchema = new Schema<IAdminProfileDocument>(
  {
    accountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Account ID is required'],
      unique: true, // Enforces 1 admin profile per account
      index: true,
    },
    displayName: {
      type: String,
      required: [true, 'Display name is required'],
      trim: true,
      minlength: [2, 'Display name must be at least 2 characters long'],
      maxlength: [50, 'Display name cannot exceed 50 characters'],
    },
    permissions: {
      type: [String],
      required: [true, 'Administrative permissions are required'],
      validate: [
        {
          validator: (arr: string[]) => Array.isArray(arr) && arr.length > 0,
          message: 'At least one administrative permission must be assigned',
        },
        {
          validator: (arr: string[]) =>
            arr.every((perm) => (Object.values(ADMIN_PERMISSIONS) as string[]).includes(perm)),
          message: 'All permissions must be recognized system permissions',
        },
      ],
    },
    adminLevel: {
      type: String,
      required: [true, 'Admin authority level is required'],
      enum: {
        values: Object.values(ADMIN_LEVELS),
        message: 'Admin level must be one of: {VALUES}',
      },
      index: true,
    },
    mfaEnabled: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

export const AdminProfileModel: Model<IAdminProfileDocument> =
  mongoose.models.AdminProfile ||
  mongoose.model<IAdminProfileDocument>('AdminProfile', AdminProfileSchema);
