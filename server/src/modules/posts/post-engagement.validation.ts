import { z } from 'zod';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

export const CommentIdParamSchema = z
  .object({
    commentId: z
      .string({ required_error: 'Comment ID is required' })
      .regex(OBJECT_ID_REGEX, { message: 'Invalid comment ID format' }),
  })
  .strict();

export const CreateCommentSchema = z
  .object({
    content: z
      .string({ required_error: 'Comment content is required' })
      .trim()
      .min(1, { message: 'Comment content cannot be empty' })
      .max(1000, { message: 'Comment cannot exceed 1000 characters' }),
  })
  .strict();

export const UpdateCommentSchema = z
  .object({
    content: z
      .string({ required_error: 'Comment content is required' })
      .trim()
      .min(1, { message: 'Comment content cannot be empty' })
      .max(1000, { message: 'Comment cannot exceed 1000 characters' }),
  })
  .strict();

export const CommentsQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(50).default(10),
  })
  .strict();
