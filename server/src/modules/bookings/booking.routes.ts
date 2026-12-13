import { Router } from 'express';
import { ACCOUNT_TYPES } from '@keram/constants';
import {
  authenticate,
  requireAccountType,
  requireActiveAccount,
  validateBody,
  validateParams,
  validateQuery,
  bookingHoldRateLimiter,
} from '../../middlewares/index.js';
import { bookingController } from './booking.controller.js';
import {
  CreateBookingHoldSchema,
  HoldIdParamSchema,
  ListTouristBookingsQuerySchema,
  TouristBookingIdParamSchema,
} from './booking.validation.js';

// --- Tourist Booking Holds Router (/api/v1/tourist/bookings) ---
const touristBookingsRouter = Router();

touristBookingsRouter.use(
  authenticate,
  requireActiveAccount,
  requireAccountType(ACCOUNT_TYPES.TOURIST)
);

touristBookingsRouter.post(
  '/holds',
  bookingHoldRateLimiter,
  validateBody(CreateBookingHoldSchema),
  bookingController.createHold
);

touristBookingsRouter.get(
  '/holds/:holdId',
  validateParams(HoldIdParamSchema),
  bookingController.getHold
);

touristBookingsRouter.delete(
  '/holds/:holdId',
  bookingHoldRateLimiter,
  validateParams(HoldIdParamSchema),
  bookingController.releaseHold
);

touristBookingsRouter.get(
  '/',
  validateQuery(ListTouristBookingsQuerySchema),
  bookingController.listOwnBookings
);

touristBookingsRouter.get(
  '/:bookingId',
  validateParams(TouristBookingIdParamSchema),
  bookingController.getOwnBooking
);

export const touristBookingRoutes = touristBookingsRouter;
