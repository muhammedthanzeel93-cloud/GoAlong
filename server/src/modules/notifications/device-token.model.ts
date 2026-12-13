import mongoose, { Schema, type Model } from 'mongoose';
import { DEVICE_PLATFORMS, PUSH_PROVIDERS } from '@keram/constants';
import type { IDeviceTokenDocument } from './notification.types.js';

const DeviceTokenSchema = new Schema<IDeviceTokenDocument>(
  {
    accountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: true,
    },
    deviceToken: {
      type: String,
      required: true,
      trim: true,
      maxlength: 512,
      select: false,
    },
    tokenHash: {
      type: String,
      required: true,
      minlength: 64,
      maxlength: 64,
    },
    maskedToken: {
      type: String,
      required: true,
      maxlength: 32,
    },
    platform: {
      type: String,
      enum: Object.values(DEVICE_PLATFORMS),
      required: true,
    },
    provider: {
      type: String,
      enum: Object.values(PUSH_PROVIDERS),
      default: PUSH_PROVIDERS.FCM,
      required: true,
    },
    deviceId: {
      type: String,
      default: null,
      trim: true,
      maxlength: 120,
    },
    isActive: {
      type: Boolean,
      default: true,
      required: true,
    },
    lastSeenAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
  },
  {
    timestamps: true,
    collection: 'deviceTokens',
    toJSON: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.deviceToken;
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.deviceToken;
        delete ret.__v;
        return ret;
      },
    },
  }
);

DeviceTokenSchema.index(
  { tokenHash: 1 },
  { unique: true, name: 'idx_device_tokens_hash_unique' }
);

DeviceTokenSchema.index(
  { accountId: 1, isActive: 1, lastSeenAt: -1 },
  { name: 'idx_device_tokens_account_active' }
);

DeviceTokenSchema.index(
  { accountId: 1, deviceId: 1 },
  { name: 'idx_device_tokens_account_device' }
);

export const DeviceTokenModel: Model<IDeviceTokenDocument> =
  mongoose.models.DeviceToken ||
  mongoose.model<IDeviceTokenDocument>('DeviceToken', DeviceTokenSchema);
