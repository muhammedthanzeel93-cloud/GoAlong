import { z } from 'zod';
import {
  AGENCY_CATEGORIES,
  AGENCY_DOCUMENT_MIME_TYPES,
  AGENCY_DOCUMENT_TYPES,
  KERALA_DISTRICTS,
  MAX_AGENCY_DOCUMENT_SIZE_BYTES,
  VERIFICATION_STATUSES,
} from '@keram/constants';
import { hasControlCharacters } from '../../shared/utils/file-signature.util.js';

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;
const E164_PHONE_REGEX = /^\+?[1-9]\d{1,14}$/;
const PINCODE_REGEX = /^[1-9][0-9]{5}$/;
const REGISTRATION_NUMBER_REGEX = /^[A-Za-z0-9][A-Za-z0-9\-/]{2,49}$/;

const AgencyCategoryTuple = Object.values(AGENCY_CATEGORIES) as [string, ...string[]];
const KeralaDistrictTuple = KERALA_DISTRICTS as unknown as [string, ...string[]];
const DocumentTypeTuple = Object.values(AGENCY_DOCUMENT_TYPES) as [string, ...string[]];
const DocumentMimeTuple = Object.values(AGENCY_DOCUMENT_MIME_TYPES) as [string, ...string[]];
const VerificationStatusTuple = Object.values(VERIFICATION_STATUSES) as [string, ...string[]];

const WebsiteUrlSchema = z
  .string()
  .trim()
  .url({ message: 'Website must be a valid URL' })
  .refine(
    (url) => url.startsWith('https://') || url.startsWith('http://'),
    { message: 'Website URL must use HTTP or HTTPS protocol' }
  );

const BaseAgencyFieldsSchema = z.object({
  agencyName: z
    .string()
    .trim()
    .min(2, { message: 'Agency name must be at least 2 characters long' })
    .max(120, { message: 'Agency name cannot exceed 120 characters' }),
  registrationNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(REGISTRATION_NUMBER_REGEX, {
      message:
        'Registration number must be 3 to 50 characters and contain only letters, digits, hyphens, or slashes',
    }),
  businessCategory: z.enum(AgencyCategoryTuple, {
    errorMap: () => ({
      message: `Business category must be one of: ${AgencyCategoryTuple.join(', ')}`,
    }),
  }),
  description: z
    .string()
    .trim()
    .min(10, { message: 'Description must be at least 10 characters long' })
    .max(2000, { message: 'Description cannot exceed 2000 characters' }),
  contactEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email({ message: 'A valid contact email address is required' }),
  contactPhone: z
    .string()
    .trim()
    .regex(E164_PHONE_REGEX, {
      message: 'Contact phone must be a valid E.164 international format',
    }),
  website: WebsiteUrlSchema.nullable().optional(),
  address: z
    .string()
    .trim()
    .min(5, { message: 'Office address must be at least 5 characters long' })
    .max(300, { message: 'Office address cannot exceed 300 characters' }),
  district: z.enum(KeralaDistrictTuple, {
    errorMap: () => ({
      message: 'District must be one of the 14 official Kerala districts',
    }),
  }),
  state: z
    .string()
    .trim()
    .min(2, { message: 'State must be at least 2 characters' })
    .max(100, { message: 'State cannot exceed 100 characters' })
    .optional()
    .default('Kerala'),
  pincode: z
    .string()
    .trim()
    .regex(PINCODE_REGEX, {
      message: 'PIN code must be a valid 6-digit Indian postal code',
    }),
  logoMediaId: z
    .string()
    .trim()
    .regex(OBJECT_ID_REGEX, { message: 'Invalid logoMediaId format' })
    .nullable()
    .optional(),
});

export const CreateAgencySchema = BaseAgencyFieldsSchema.strict({
  message: 'Unrecognized or unauthorized fields in request body',
});

export const UpdateAgencySchema = BaseAgencyFieldsSchema.partial()
  .strict({ message: 'Unrecognized or unauthorized fields in request body' })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one updatable field must be provided',
  });

export const UploadAgencyDocumentSchema = z
  .object({
    documentType: z.enum(DocumentTypeTuple, {
      errorMap: () => ({
        message: `Document type must be one of: ${DocumentTypeTuple.join(', ')}`,
      }),
    }),
    fileName: z
      .string()
      .trim()
      .min(1, { message: 'File name is required' })
      .max(255, { message: 'File name cannot exceed 255 characters' })
      .refine(
        (name) =>
          !name.includes('..') &&
          !name.includes('/') &&
          !name.includes('\\') &&
          !name.startsWith('.') &&
          !hasControlCharacters(name),
        { message: 'File name contains illegal characters or path traversal sequences' }
      ),
    mimeType: z.enum(DocumentMimeTuple, {
      errorMap: () => ({
        message: `Unsupported document MIME type. Allowed: ${DocumentMimeTuple.join(', ')}`,
      }),
    }),
    fileSizeBytes: z
      .number()
      .int({ message: 'File size must be an integer number of bytes' })
      .positive({ message: 'File size must be greater than 0' })
      .max(MAX_AGENCY_DOCUMENT_SIZE_BYTES, {
        message: `File size cannot exceed ${MAX_AGENCY_DOCUMENT_SIZE_BYTES} bytes (5 MB)`,
      }),
    fileHeaderBase64: z.string().trim().min(4).max(4096).optional(),
    fileSignatureHex: z.string().trim().min(6).max(4096).optional(),
    fileContentBase64: z.string().trim().min(4).max(1400000).optional(),
  })
  .strict({ message: 'Unrecognized or unauthorized fields in request body' })
  .superRefine((data, ctx) => {
    if (!data.fileHeaderBase64 && !data.fileSignatureHex && !data.fileContentBase64) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fileHeaderBase64'],
        message:
          'Binary file signature (fileHeaderBase64, fileSignatureHex, or fileContentBase64) is required for server verification',
      });
    }
  });

export const AgencyIdParamSchema = z
  .object({
    agencyId: z
      .string()
      .trim()
      .regex(OBJECT_ID_REGEX, { message: 'Invalid agencyId format' }),
  })
  .strict();

export const DocumentIdParamSchema = z
  .object({
    documentId: z
      .string()
      .trim()
      .regex(OBJECT_ID_REGEX, { message: 'Invalid documentId format' }),
  })
  .strict();

export const AdminListAgenciesQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
    verificationStatus: z.enum(VerificationStatusTuple).optional(),
    district: z.enum(KeralaDistrictTuple).optional(),
    businessCategory: z.enum(AgencyCategoryTuple).optional(),
    search: z.string().trim().max(100).optional(),
    sortBy: z.enum(['createdAt', 'updatedAt', 'agencyName']).default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

export const AdminReviewAgencySchema = z
  .object({
    status: z.enum(VerificationStatusTuple, {
      errorMap: () => ({
        message: `Review status must be one of: ${VerificationStatusTuple.join(', ')}`,
      }),
    }),
    rejectionReason: z
      .string()
      .trim()
      .min(5, { message: 'Rejection reason must be at least 5 characters long' })
      .max(1000, { message: 'Rejection reason cannot exceed 1000 characters' })
      .optional(),
    notes: z
      .string()
      .trim()
      .max(1000, { message: 'Notes cannot exceed 1000 characters' })
      .optional(),
  })
  .strict({ message: 'Unrecognized or unauthorized fields in request body' })
  .superRefine((data, ctx) => {
    if (
      data.status === VERIFICATION_STATUSES.REJECTED &&
      (!data.rejectionReason || data.rejectionReason.trim().length < 5)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['rejectionReason'],
        message: 'A meaningful rejectionReason (at least 5 characters) is required when rejecting an agency',
      });
    }
    if (data.status === VERIFICATION_STATUSES.VERIFIED && data.rejectionReason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['rejectionReason'],
        message: 'rejectionReason cannot be set when approving an agency as VERIFIED',
      });
    }
  });
