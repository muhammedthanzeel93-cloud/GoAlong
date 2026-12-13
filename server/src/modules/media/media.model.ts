import mongoose, { Schema } from 'mongoose';
import {
  SUPPORTED_IMAGE_MIME_TYPES,
  MEDIA_ENTITY_TYPES,
  STORAGE_PROVIDERS,
  MAX_FILE_SIZE_BYTES,
  type IMediaDocument,
} from './media.types.js';

const MediaSchema = new Schema<IMediaDocument>(
  {
    uploaderId: {
      type: Schema.Types.ObjectId,
      ref: 'Account',
      required: [true, 'Uploader ID is required'],
      index: true,
    },
    entityType: {
      type: String,
      enum: {
        values: MEDIA_ENTITY_TYPES,
        message: '{VALUE} is not a valid media entity type',
      },
      required: [true, 'Entity type is required'],
      index: true,
    },
    entityId: {
      type: Schema.Types.ObjectId,
      required: [true, 'Entity ID is required'],
      index: true,
    },
    storageProvider: {
      type: String,
      enum: STORAGE_PROVIDERS,
      default: 'TEST_STORAGE',
    },
    storageKey: {
      type: String,
      required: [true, 'Storage key is required'],
      trim: true,
    },
    url: {
      type: String,
      required: [true, 'Public URL is required'],
      trim: true,
    },
    mimeType: {
      type: String,
      enum: {
        values: SUPPORTED_IMAGE_MIME_TYPES,
        message: '{VALUE} is not a supported image MIME type',
      },
      required: [true, 'MIME type is required'],
    },
    fileSizeBytes: {
      type: Number,
      required: [true, 'File size in bytes is required'],
      min: [1, 'File size must be greater than 0'],
      max: [MAX_FILE_SIZE_BYTES, 'File size exceeds maximum allowed size (5MB)'],
    },
    width: {
      type: Number,
      min: 1,
    },
    height: {
      type: Number,
      min: 1,
    },
    altText: {
      type: String,
      trim: true,
      maxlength: [200, 'Alt text cannot exceed 200 characters'],
    },
    isPrimary: {
      type: Boolean,
      default: false,
      index: true,
    },
    displayOrder: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
    collection: 'media',
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, unknown>) => {
        delete ret.__v;
        return ret;
      },
    },
  }
);

MediaSchema.index({ entityType: 1, entityId: 1, isPrimary: -1 });
MediaSchema.index({ uploaderId: 1, createdAt: -1 });

export const MediaModel =
  mongoose.models.Media || mongoose.model<IMediaDocument>('Media', MediaSchema);
