import { z } from 'zod';
import {
  SUPPORTED_IMAGE_MIME_TYPES,
  MAX_FILE_SIZE_BYTES,
} from './media.types.js';

const mimeTuple = SUPPORTED_IMAGE_MIME_TYPES as unknown as [string, ...string[]];

export const AttachDestinationMediaSchema = z
  .object({
    storageKey: z
      .string()
      .trim()
      .min(1, 'Storage key is required')
      .max(500, 'Storage key cannot exceed 500 characters'),
    url: z.string().url('Must be a valid URL'),
    mimeType: z.enum(mimeTuple, {
      errorMap: () => ({
        message: 'Unsupported image MIME type. Supported: image/jpeg, image/png, image/webp',
      }),
    }),
    fileSizeBytes: z
      .number()
      .int()
      .positive('File size must be greater than 0')
      .max(MAX_FILE_SIZE_BYTES, 'File size cannot exceed 5 MB (5,242,880 bytes)'),
    width: z.number().int().positive().optional(),
    height: z.number().int().positive().optional(),
    altText: z.string().trim().max(200, 'Alt text cannot exceed 200 characters').optional(),
    isPrimary: z.boolean().optional().default(false),
    displayOrder: z.number().int().min(0).optional().default(0),
  })
  .strict();
