import { z } from 'zod';
import {
  KERALA_DISTRICTS,
  DESTINATION_PUBLICATION_STATUSES,
  REPORT_TARGET_TYPES,
  REPORT_REASONS,
  REPORT_STATUSES,
} from '@keram/constants';

const ObjectIdRegex = /^[0-9a-fA-F]{24}$/;

export const SubmissionIdParamSchema = z.object({
  submissionId: z.string().regex(ObjectIdRegex, 'Invalid submission ID format'),
});

export const ReportIdParamSchema = z.object({
  reportId: z.string().regex(ObjectIdRegex, 'Invalid report ID format'),
});

export const ModerationQueueQuerySchema = z.object({
  contentType: z.enum(['DESTINATION', 'POST', 'COMMENT']).optional(),
  moderationStatus: z.string().trim().optional(),
  district: z.enum(KERALA_DISTRICTS).optional(),
  creatorId: z.string().regex(ObjectIdRegex, 'Invalid creator account ID').optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const ModerateDestinationApproveSchema = z.object({
  notes: z.string().trim().max(1000).optional(),
  publicationStatus: z
    .enum(Object.values(DESTINATION_PUBLICATION_STATUSES) as [string, ...string[]])
    .optional()
    .default(DESTINATION_PUBLICATION_STATUSES.DRAFT),
  shortDescription: z.string().trim().max(500).optional(),
});

export const ModerateDestinationRejectSchema = z.object({
  notes: z
    .string()
    .trim()
    .min(5, 'Review notes are required when rejecting a submission (minimum 5 characters)')
    .max(1000, 'Review notes cannot exceed 1000 characters'),
});

export const ModeratePostActionSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, 'Moderation reason must be at least 5 characters long')
    .max(1000, 'Moderation reason cannot exceed 1000 characters'),
});

export const ModerateCommentActionSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, 'Moderation reason must be at least 5 characters long')
    .max(1000, 'Moderation reason cannot exceed 1000 characters'),
});

export const CreateReportSchema = z
  .object({
    targetType: z.enum(Object.values(REPORT_TARGET_TYPES) as [string, ...string[]]),
    targetId: z.string().regex(ObjectIdRegex, 'Invalid target ID format'),
    reason: z.enum(Object.values(REPORT_REASONS) as [string, ...string[]]),
    description: z.string().trim().max(1000).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.reason === REPORT_REASONS.OTHER &&
      (!data.description || data.description.trim().length < 5)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Description is required when reason is OTHER (minimum 5 characters)',
        path: ['description'],
      });
    }
  });

export const ReviewReportSchema = z
  .object({
    action: z.enum(['UNDER_REVIEW', 'RESOLVED', 'DISMISSED']),
    notes: z.string().trim().max(1000).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      (data.action === 'RESOLVED' || data.action === 'DISMISSED') &&
      (!data.notes || data.notes.trim().length < 5)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Moderator notes are required when resolving or dismissing a report (minimum 5 characters)',
        path: ['notes'],
      });
    }
  });

export const AdminListReportsQuerySchema = z.object({
  status: z.enum(Object.values(REPORT_STATUSES) as [string, ...string[]]).optional(),
  targetType: z.enum(Object.values(REPORT_TARGET_TYPES) as [string, ...string[]]).optional(),
  reason: z.enum(Object.values(REPORT_REASONS) as [string, ...string[]]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const TouristListReportsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});
