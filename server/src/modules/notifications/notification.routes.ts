import { Router } from 'express';
import { ACCOUNT_TYPES } from '@keram/constants';
import {
  authenticate,
  deviceRegistrationRateLimiter,
  notificationMutationRateLimiter,
  requireAccountType,
  requireActiveAccount,
  validateBody,
  validateParams,
  validateQuery,
} from '../../middlewares/index.js';
import { notificationController } from './notification.controller.js';
import {
  DeviceIdParamSchema,
  ListNotificationsQuerySchema,
  NotificationIdParamSchema,
  RegisterDeviceSchema,
  UpdateNotificationPreferencesSchema,
} from './notification.validation.js';

// --- Tourist Device Token Routes (/api/v1/tourist/devices) ---
const touristDevicesRouter = Router();

touristDevicesRouter.use(
  authenticate,
  requireActiveAccount,
  requireAccountType(ACCOUNT_TYPES.TOURIST)
);

touristDevicesRouter.post(
  '/',
  deviceRegistrationRateLimiter,
  validateBody(RegisterDeviceSchema),
  notificationController.registerDevice
);

touristDevicesRouter.get('/', notificationController.listDevices);

touristDevicesRouter.delete(
  '/:deviceId',
  deviceRegistrationRateLimiter,
  validateParams(DeviceIdParamSchema),
  notificationController.unregisterDevice
);

export const touristDeviceRoutes = touristDevicesRouter;

// --- Tourist Notification Inbox & Preferences Routes (/api/v1/tourist/notifications) ---
const touristNotificationsRouter = Router();

touristNotificationsRouter.use(
  authenticate,
  requireActiveAccount,
  requireAccountType(ACCOUNT_TYPES.TOURIST)
);

touristNotificationsRouter.get(
  '/',
  validateQuery(ListNotificationsQuerySchema),
  notificationController.listNotifications
);

// Static sub-routes MUST precede /:notificationId parameter routes
touristNotificationsRouter.get(
  '/unread-count',
  notificationController.getUnreadCount
);

touristNotificationsRouter.patch(
  '/read-all',
  notificationMutationRateLimiter,
  notificationController.markAllAsRead
);

touristNotificationsRouter.get(
  '/preferences',
  notificationController.getPreferences
);

touristNotificationsRouter.patch(
  '/preferences',
  notificationMutationRateLimiter,
  validateBody(UpdateNotificationPreferencesSchema),
  notificationController.updatePreferences
);

touristNotificationsRouter.patch(
  '/:notificationId/read',
  notificationMutationRateLimiter,
  validateParams(NotificationIdParamSchema),
  notificationController.markAsRead
);

touristNotificationsRouter.delete(
  '/:notificationId',
  notificationMutationRateLimiter,
  validateParams(NotificationIdParamSchema),
  notificationController.deleteNotification
);

export const touristNotificationRoutes = touristNotificationsRouter;
