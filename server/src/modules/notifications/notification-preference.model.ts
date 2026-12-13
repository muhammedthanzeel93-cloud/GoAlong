import mongoose, { Schema, type Model } from 'mongoose';
import type { INotificationPreferenceDocument } from './notification.types.js';

const NotificationPreferenceSchema = new Schema<INotificationPreferenceDocument>(
  {
    accountId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: true,
    },
    bookingUpdates: {
      type: Boolean,
      default: true,
      required: true,
    },
    paymentUpdates: {
      type: Boolean,
      default: true,
      required: true,
    },
    socialActivity: {
      type: Boolean,
      default: true,
      required: true,
    },
  },
  {
    timestamps: true,
    collection: 'notificationPreferences',
  }
);

NotificationPreferenceSchema.index(
  { accountId: 1 },
  { unique: true, name: 'idx_notif_prefs_account_unique' }
);

export const NotificationPreferenceModel: Model<INotificationPreferenceDocument> =
  mongoose.models.NotificationPreference ||
  mongoose.model<INotificationPreferenceDocument>(
    'NotificationPreference',
    NotificationPreferenceSchema
  );
