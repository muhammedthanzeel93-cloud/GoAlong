import { z } from 'zod';
import { DEVICE_PLATFORMS } from '@keram/constants';

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;
const DevicePlatformTuple = Object.values(DEVICE_PLATFORMS) as [string, ...string[]];

const ObjectIdSchema = z
  .string()
  .trim()
  .regex(OBJECT_ID_REGEX, { message: 'Must be a valid 24-character ObjectId' });

export const DeviceIdParamSchema = z
  .object({
    deviceId: ObjectIdSchema,
  })
  .strict();

export const NotificationIdParamSchema = z
  .object({
    notificationId: ObjectIdSchema,
  })
  .strict();

export const RegisterDeviceSchema = z
  .object({
    deviceToken: z
      .string()
      .trim()
      .min(20, 'Device push token appears too short')
      .max(512, 'Device push token cannot exceed 512 characters'),
    platform: z.enum(DevicePlatformTuple, {
      errorMap: () => ({
        message: `Platform must be one of: ${DevicePlatformTuple.join(', ')}`,
      }),
    }),
    deviceId: z
      .string()
      .trim()
      .min(2)
      .max(120)
      .nullable()
      .optional(),
  })
  .strict({ message: 'Unrecognized or unauthorized fields in device registration' });

export const ListNotificationsQuerySchema = z
  .object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(50).default(20),
    unreadOnly: z
      .enum(['true', 'false'])
      .optional()
      .transform((val) => (val === 'true' ? true : val === 'false' ? false : undefined)),
  })
  .strict();

export const UpdateNotificationPreferencesSchema = z
  .object({
    bookingUpdates: z.boolean().optional(),
    paymentUpdates: z.boolean().optional(),
    socialActivity: z.boolean().optional(),
  })
  .strict({ message: 'Unrecognized fields in notification preferences' })
  .superRefine((data, ctx) => {
    if (
      data.bookingUpdates === undefined &&
      data.paymentUpdates === undefined &&
      data.socialActivity === undefined
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'At least one notification preference field must be provided',
      });
    }
  });

export type RegisterDeviceInput = z.infer<typeof RegisterDeviceSchema>;
export type ListNotificationsQueryInput = z.infer<typeof ListNotificationsQuerySchema>;
export type UpdateNotificationPreferencesInput = z.infer<
  typeof UpdateNotificationPreferencesSchema
>;
