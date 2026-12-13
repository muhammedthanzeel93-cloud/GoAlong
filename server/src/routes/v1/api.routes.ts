import { Router } from 'express';
import { healthRoutes } from '../../modules/health/health.routes.js';
import { authRoutes } from '../../modules/auth/auth.routes.js';
import { usersRoutes } from '../../modules/users/users.routes.js';
import {
  destinationsRoutes,
  destinationCategoriesRoutes,
  touristDestinationSubmissionsRoutes,
  adminDestinationsRoutes,
  adminDestinationSubmissionsRoutes,
} from '../../modules/destinations/destinations.routes.js';
import { destinationMediaRoutes } from '../../modules/media/media.routes.js';
import {
  publicPostsRoutes,
  touristPostsRoutes,
  touristCommentsRoutes,
  touristFeedRoutes,
} from '../../modules/posts/post.routes.js';

import { socialRoutes } from '../../modules/social/social.routes.js';
import { messagingRoutes } from '../../modules/messaging/messaging.routes.js';
import {
  agenciesRoutes,
  businessAgencyRoutes,
  adminAgencyRoutes,
} from '../../modules/agencies/agency.routes.js';
import {
  businessPackageRoutes,
  publicPackageRoutes,
  adminPackageRoutes,
} from '../../modules/packages/package.routes.js';
import {
  businessPropertyRoutes,
  publicPropertyRoutes,
  adminPropertyRoutes,
} from '../../modules/properties/property.routes.js';
import {
  businessPropertyRoomRoutes,
  businessRoomRoutes,
  publicPropertyRoomRoutes,
  publicRoomRoutes,
} from '../../modules/rooms/room.routes.js';
import { touristBookingRoutes } from '../../modules/bookings/booking.routes.js';
import {
  touristBookingPaymentRoutes,
  touristPaymentRoutes,
} from '../../modules/payments/payment.routes.js';
import {
  touristDeviceRoutes,
  touristNotificationRoutes,
} from '../../modules/notifications/notification.routes.js';
import {
  touristRoutes,
  businessRoutes,
} from '../../modules/users/example-protected.routes.js';
import { adminRoutes } from '../../modules/admin/admin.routes.js';
import {
  adminModerationRoutes,
  touristReportsRoutes,
} from '../../modules/moderation/moderation.routes.js';

const router = Router();

// Versioned API Route Groups (/api/v1/...)
router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/users', usersRoutes);

// Destinations Module Subsystems
router.use('/destinations/:id/media', destinationMediaRoutes);
router.use('/destinations', destinationsRoutes);

router.use('/destination-categories', destinationCategoriesRoutes);
router.use('/tourist/destination-submissions', touristDestinationSubmissionsRoutes);
router.use('/admin/destinations', adminDestinationsRoutes);
router.use('/admin/destination-submissions', adminDestinationSubmissionsRoutes);

// Role & Entity Route Groups
router.use('/posts', publicPostsRoutes);
router.use('/tourist/posts', touristPostsRoutes);
router.use('/tourist/comments', touristCommentsRoutes);
router.use('/tourist/feed', touristFeedRoutes);
router.use('/tourist/reports', touristReportsRoutes);
router.use('/tourist/bookings', touristBookingRoutes);
router.use('/tourist/bookings', touristBookingPaymentRoutes);
router.use('/tourist/payments', touristPaymentRoutes);
router.use('/tourist/devices', touristDeviceRoutes);
router.use('/tourist/notifications', touristNotificationRoutes);
router.use('/tourist', touristRoutes);
router.use('/business/agency', businessAgencyRoutes);
router.use('/business/packages', businessPackageRoutes);
router.use('/business/properties/:propertyId/rooms', businessPropertyRoomRoutes);
router.use('/business/properties', businessPropertyRoutes);
router.use('/business/rooms', businessRoomRoutes);
router.use('/business', businessRoutes);
router.use('/admin/agencies', adminAgencyRoutes);
router.use('/admin/packages', adminPackageRoutes);
router.use('/admin/properties', adminPropertyRoutes);
router.use('/admin/moderation', adminModerationRoutes);
router.use('/admin', adminRoutes);

// Other Feature Modules
router.use('/packages', publicPackageRoutes);
router.use('/social', socialRoutes);
router.use('/messaging', messagingRoutes);
router.use('/agencies', agenciesRoutes);
router.use('/properties/:propertyId', publicPropertyRoomRoutes);
router.use('/properties', publicPropertyRoutes);
router.use('/rooms', publicRoomRoutes);

export const v1ApiRoutes = router;
