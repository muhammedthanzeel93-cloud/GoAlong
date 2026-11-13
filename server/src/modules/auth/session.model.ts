import mongoose, { Schema, Document, Model, Types } from 'mongoose';
import type { IDeviceInformation } from '@keram/shared-types';

export interface ISessionDocument extends Document {
  accountId: Types.ObjectId;
  refreshTokenHash: string;
  deviceInformation: IDeviceInformation;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  isRevoked(): boolean;
}

const DeviceInformationSchema = new Schema<IDeviceInformation>(
  {
    userAgent: { type: String, trim: true },
    ipAddress: { type: String, trim: true },
    platform: { type: String, trim: true },
    deviceName: { type: String, trim: true },
  },
  { _id: false }
);

const SessionSchema = new Schema<ISessionDocument>(
  {
    accountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Account ID is required'],
      index: true,
    },
    refreshTokenHash: {
      type: String,
      required: [true, 'Refresh token hash is required'],
      unique: true,
      trim: true,
      validate: {
        validator: (value: string) => /^[a-f0-9]{64}$/i.test(value),
        message: 'Refresh token hash must be a valid 64-character SHA-256 hexadecimal string',
      },
    },
    deviceInformation: {
      type: DeviceInformationSchema,
      default: () => ({}),
    },
    expiresAt: {
      type: Date,
      required: [true, 'Session expiry date is required'],
      index: { expires: 0 }, // Native MongoDB TTL index: documents expire when expiresAt <= current date
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Method to verify if session has been revoked or has passed expiration
SessionSchema.methods.isRevoked = function (): boolean {
  if (this.revokedAt !== null && this.revokedAt !== undefined) {
    return true;
  }
  if (this.expiresAt && this.expiresAt.getTime() <= Date.now()) {
    return true;
  }
  return false;
};

export const SessionModel: Model<ISessionDocument> =
  mongoose.models.Session || mongoose.model<ISessionDocument>('Session', SessionSchema);
