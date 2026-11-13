import { Router } from 'express';
import { healthRoutes } from '../../modules/health/health.routes.js';
import { authRoutes } from '../../modules/auth/auth.routes.js';
import { usersRoutes } from '../../modules/users/users.routes.js';
import { destinationsRoutes } from '../../modules/destinations/destinations.routes.js';
import { socialRoutes } from '../../modules/social/social.routes.js';
import { messagingRoutes } from '../../modules/messaging/messaging.routes.js';
import { agenciesRoutes } from '../../modules/agencies/agencies.routes.js';
import { propertiesRoutes } from '../../modules/properties/properties.routes.js';
import { bookingsRoutes } from '../../modules/bookings/bookings.routes.js';
import { paymentsRoutes } from '../../modules/payments/payments.routes.js';

const router = Router();

// Versioned API Route Groups (/api/v1/...)
router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/users', usersRoutes);
router.use('/destinations', destinationsRoutes);
router.use('/social', socialRoutes);
router.use('/messaging', messagingRoutes);
router.use('/agencies', agenciesRoutes);
router.use('/properties', propertiesRoutes);
router.use('/bookings', bookingsRoutes);
router.use('/payments', paymentsRoutes);

export const v1ApiRoutes = router;
