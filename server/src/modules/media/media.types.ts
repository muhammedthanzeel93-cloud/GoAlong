import type { Document, Types } from 'mongoose';

export const SUPPORTED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type SupportedImageMimeType = typeof SUPPORTED_IMAGE_MIME_TYPES[number];

export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const MEDIA_ENTITY_TYPES = [
  'DESTINATION',
  'USER_AVATAR',
  'BUSINESS_DOCUMENT',
  'COMMUNITY_POST',
  'TRAVEL_PACKAGE',
  'PROPERTY',
  'ROOM_TYPE',
] as const;

export type MediaEntityType = typeof MEDIA_ENTITY_TYPES[number];

export const STORAGE_PROVIDERS = [
  'LOCAL',
  'S3',
  'CLOUDINARY',
  'TEST_STORAGE',
] as const;

export type StorageProvider = typeof STORAGE_PROVIDERS[number];

export interface IMediaDocument extends Document {
  _id: Types.ObjectId;
  uploaderId: Types.ObjectId;
  entityType: MediaEntityType;
  entityId: Types.ObjectId;
  storageProvider: StorageProvider;
  storageKey: string;
  url: string;
  mimeType: SupportedImageMimeType;
  fileSizeBytes: number;
  width?: number;
  height?: number;
  altText?: string;
  isPrimary: boolean;
  displayOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface AttachDestinationMediaDTO {
  storageKey: string;
  url: string;
  mimeType: SupportedImageMimeType;
  fileSizeBytes: number;
  width?: number;
  height?: number;
  altText?: string;
  isPrimary?: boolean;
  displayOrder?: number;
}
