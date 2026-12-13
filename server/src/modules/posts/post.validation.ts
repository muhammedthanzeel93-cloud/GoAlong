import { z } from 'zod';
import { POST_VISIBILITIES, POST_STATUSES } from '@keram/constants';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

export const PostIdParamSchema = z
  .object({
    postId: z
      .string({ required_error: 'Post ID is required' })
      .regex(OBJECT_ID_REGEX, { message: 'Invalid post ID format' }),
  })
  .strict();

export const CreatePostSchema = z
  .object({
    content: z
      .string({ required_error: 'Post content is required' })
      .trim()
      .min(1, { message: 'Post content must be at least 1 character long' })
      .max(2000, { message: 'Post content cannot exceed 2000 characters' }),
    mediaIds: z
      .array(
        z
          .string()
          .regex(OBJECT_ID_REGEX, { message: 'Invalid media ID format' })
      )
      .max(10, { message: 'A post cannot contain more than 10 media items' })
      .optional()
      .default([]),
    destinationId: z
      .string()
      .regex(OBJECT_ID_REGEX, { message: 'Invalid destination ID format' })
      .optional(),
    visibility: z
      .nativeEnum(POST_VISIBILITIES, {
        errorMap: () => ({ message: 'Invalid post visibility option' }),
      })
      .optional()
      .default(POST_VISIBILITIES.PUBLIC),
  })
  .strict();

export const UpdatePostSchema = z
  .object({
    content: z
      .string()
      .trim()
      .min(1, { message: 'Post content must be at least 1 character long' })
      .max(2000, { message: 'Post content cannot exceed 2000 characters' })
      .optional(),
    mediaIds: z
      .array(
        z
          .string()
          .regex(OBJECT_ID_REGEX, { message: 'Invalid media ID format' })
      )
      .max(10, { message: 'A post cannot contain more than 10 media items' })
      .optional(),
    destinationId: z
      .string()
      .regex(OBJECT_ID_REGEX, { message: 'Invalid destination ID format' })
      .nullable()
      .optional(),
    visibility: z
      .nativeEnum(POST_VISIBILITIES, {
        errorMap: () => ({ message: 'Invalid post visibility option' }),
      })
      .optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.content !== undefined ||
      data.mediaIds !== undefined ||
      data.destinationId !== undefined ||
      data.visibility !== undefined,
    {
      message: 'At least one field (content, mediaIds, destinationId, visibility) must be provided for update',
    }
  );

export const PublicFeedQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(50).default(10),
  })
  .strict();

export const TouristPostsQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(50).default(10),
    status: z.nativeEnum(POST_STATUSES).optional(),
  })
  .strict();

export const FollowingFeedQuerySchema = z
  .object({
    limit: z.coerce.number().int().positive().max(50).default(20),
    cursor: z.string().trim().min(1).optional(),
  })
  .strict();
