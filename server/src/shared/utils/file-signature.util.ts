import { randomUUID, createHash } from 'crypto';
import {
  AGENCY_DOCUMENT_MIME_TYPES,
  type AgencyDocumentMimeType,
} from '@keram/constants';
import { ValidationError } from '../errors/index.js';

const PDF_MAGIC = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
const RIFF_MAGIC = Buffer.from([0x52, 0x49, 0x46, 0x46]); // RIFF
const WEBP_MAGIC = Buffer.from([0x57, 0x45, 0x42, 0x50]); // WEBP

const MIME_TO_EXTENSION: Record<AgencyDocumentMimeType, string> = {
  [AGENCY_DOCUMENT_MIME_TYPES.PDF]: 'pdf',
  [AGENCY_DOCUMENT_MIME_TYPES.JPEG]: 'jpg',
  [AGENCY_DOCUMENT_MIME_TYPES.PNG]: 'png',
  [AGENCY_DOCUMENT_MIME_TYPES.WEBP]: 'webp',
};

const STRICT_HEX_REGEX = /^[0-9a-fA-F]+$/;
const STRICT_BASE64_REGEX = /^[A-Za-z0-9+/]+={0,2}$/;

export function hasControlCharacters(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/**
 * Validates and sanitizes an uploaded verification document file name,
 * blocking directory traversal and control characters.
 */
export function sanitizeDocumentFileName(rawName: string): string {
  const trimmed = rawName.trim();
  if (
    !trimmed ||
    trimmed.length > 255 ||
    trimmed.includes('..') ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    hasControlCharacters(trimmed) ||
    trimmed.startsWith('.')
  ) {
    throw new ValidationError('Invalid document file name', [
      { field: 'fileName', message: 'File name contains invalid or unsafe characters' },
    ]);
  }
  return trimmed;
}

/**
 * Generates an unpredictable private internal storage key scoped to the agency.
 */
export function generatePrivateStorageKey(
  agencyId: string,
  mimeType: AgencyDocumentMimeType
): string {
  const extension = MIME_TO_EXTENSION[mimeType];
  return `private/agencies/${agencyId}/documents/${randomUUID()}.${extension}`;
}

export interface DecodedDocumentPayload {
  headerBuffer: Buffer;
  fullContentBuffer?: Buffer;
  checksumSha256: string;
}

/**
 * Decodes caller-provided file header or file content bytes for signature inspection.
 */
export function decodeDocumentSignaturePayload(input: {
  fileSignatureHex?: string;
  fileHeaderBase64?: string;
  fileContentBase64?: string;
}): DecodedDocumentPayload {
  if (input.fileContentBase64) {
    const cleaned = input.fileContentBase64.replace(/\s+/g, '');
    if (!STRICT_BASE64_REGEX.test(cleaned) || cleaned.length % 4 !== 0) {
      throw new ValidationError('Invalid fileContentBase64 encoding', [
        { field: 'fileContentBase64', message: 'Must be valid Base64 encoded binary content' },
      ]);
    }
    const buffer = Buffer.from(cleaned, 'base64');
    if (buffer.length === 0) {
      throw new ValidationError('Document content cannot be empty', [
        { field: 'fileContentBase64', message: 'Decoded binary buffer is empty' },
      ]);
    }
    return {
      headerBuffer: buffer,
      fullContentBuffer: buffer,
      checksumSha256: createHash('sha256').update(buffer).digest('hex'),
    };
  }

  if (input.fileHeaderBase64) {
    const cleaned = input.fileHeaderBase64.replace(/\s+/g, '');
    if (!STRICT_BASE64_REGEX.test(cleaned) || cleaned.length % 4 !== 0) {
      throw new ValidationError('Invalid fileHeaderBase64 encoding', [
        { field: 'fileHeaderBase64', message: 'Must be valid Base64 encoded header bytes' },
      ]);
    }
    const buffer = Buffer.from(cleaned, 'base64');
    if (buffer.length === 0) {
      throw new ValidationError('File header cannot be empty', [
        { field: 'fileHeaderBase64', message: 'Decoded header buffer is empty' },
      ]);
    }
    return {
      headerBuffer: buffer,
      checksumSha256: createHash('sha256').update(buffer).digest('hex'),
    };
  }

  if (input.fileSignatureHex) {
    const cleaned = input.fileSignatureHex.trim();
    if (!STRICT_HEX_REGEX.test(cleaned) || cleaned.length % 2 !== 0) {
      throw new ValidationError('Invalid fileSignatureHex format', [
        { field: 'fileSignatureHex', message: 'Must be a valid even-length hexadecimal string' },
      ]);
    }
    const buffer = Buffer.from(cleaned, 'hex');
    if (buffer.length === 0) {
      throw new ValidationError('File signature cannot be empty', [
        { field: 'fileSignatureHex', message: 'Decoded signature buffer is empty' },
      ]);
    }
    return {
      headerBuffer: buffer,
      checksumSha256: createHash('sha256').update(buffer).digest('hex'),
    };
  }

  throw new ValidationError(
    'File signature bytes (fileHeaderBase64, fileSignatureHex, or fileContentBase64) are required',
    [{ field: 'fileHeaderBase64', message: 'Binary file signature is required for verification' }]
  );
}

/**
 * Inspects actual magic bytes in the buffer to verify it matches the allowlisted MIME type.
 */
export function assertValidFileSignature(
  buffer: Buffer,
  claimedMimeType: AgencyDocumentMimeType
): void {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new ValidationError('File signature inspection failed: empty file buffer', [
      { field: 'fileHeaderBase64', message: 'File signature buffer cannot be empty' },
    ]);
  }

  let matched = false;
  switch (claimedMimeType) {
    case AGENCY_DOCUMENT_MIME_TYPES.PDF:
      matched = buffer.length >= PDF_MAGIC.length && buffer.subarray(0, 5).equals(PDF_MAGIC);
      break;
    case AGENCY_DOCUMENT_MIME_TYPES.PNG:
      matched = buffer.length >= PNG_MAGIC.length && buffer.subarray(0, 8).equals(PNG_MAGIC);
      break;
    case AGENCY_DOCUMENT_MIME_TYPES.JPEG:
      matched = buffer.length >= JPEG_MAGIC.length && buffer.subarray(0, 3).equals(JPEG_MAGIC);
      break;
    case AGENCY_DOCUMENT_MIME_TYPES.WEBP:
      matched =
        buffer.length >= 12 &&
        buffer.subarray(0, 4).equals(RIFF_MAGIC) &&
        buffer.subarray(8, 12).equals(WEBP_MAGIC);
      break;
    default:
      matched = false;
  }

  if (!matched) {
    throw new ValidationError(
      `Invalid file signature: binary header does not match declared MIME type '${claimedMimeType}'`,
      [
        {
          field: 'mimeType',
          message: `Actual file signature does not match '${claimedMimeType}'`,
        },
      ]
    );
  }
}
