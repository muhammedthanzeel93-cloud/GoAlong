import { Types } from 'mongoose';
import { ValidationError } from '../../shared/errors/index.js';

export interface DecodedPostCursor {
  publishedAt: Date;
  id: Types.ObjectId;
}

/**
 * Encodes post's publishedAt date and _id into an opaque URL-safe Base64 cursor string.
 */
export function encodePostCursor(
  publishedAt: Date | string,
  id: string | Types.ObjectId
): string {
  const dateObj = publishedAt instanceof Date ? publishedAt : new Date(publishedAt);
  const payload = {
    p: dateObj.toISOString(),
    id: id.toString(),
  };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

/**
 * Decodes and validates an opaque cursor string into a valid Date and ObjectId.
 * Throws ValidationError (HTTP 400) if the cursor is malformed or invalid.
 */
export function decodePostCursor(cursor: string): DecodedPostCursor {
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw);

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.p !== 'string' ||
      typeof parsed.id !== 'string'
    ) {
      throw new Error('Malformed cursor structure');
    }

    const publishedAt = new Date(parsed.p);
    if (isNaN(publishedAt.getTime())) {
      throw new Error('Invalid cursor timestamp');
    }

    if (!Types.ObjectId.isValid(parsed.id)) {
      throw new Error('Invalid cursor ObjectId');
    }

    return {
      publishedAt,
      id: new Types.ObjectId(parsed.id),
    };
  } catch {
    throw new ValidationError('Invalid pagination cursor');
  }
}
