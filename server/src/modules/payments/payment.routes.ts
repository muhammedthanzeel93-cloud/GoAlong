import { Router } from 'express';
import { ACCOUNT_TYPES } from '@keram/constants';
import {
  authenticate,
  paymentInitiationRateLimiter,
  paymentVerifyRateLimiter,
  requireAccountType,
  requireActiveAccount,
  validateBody,
  validateParams,
} from '../../middlewares/index.js';
import { paymentController } from './payment.controller.js';
import {
  InitiatePaymentSchema,
  PaymentBookingIdParamSchema,
  PaymentIdParamSchema,
  VerifyRazorpayPaymentSchema,
} from './payment.validation.js';

// --- Tourist Booking Payment Routes (/api/v1/tourist/bookings) ---
const touristBookingPaymentsRouter = Router();

touristBookingPaymentsRouter.use(
  authenticate,
  requireActiveAccount,
  requireAccountType(ACCOUNT_TYPES.TOURIST)
);

touristBookingPaymentsRouter.post(
  '/:bookingId/payments',
  paymentInitiationRateLimiter,
  validateParams(PaymentBookingIdParamSchema),
  validateBody(InitiatePaymentSchema),
  paymentController.initiatePayment
);

touristBookingPaymentsRouter.get(
  '/:bookingId/payment',
  validateParams(PaymentBookingIdParamSchema),
  paymentController.getBookingPayment
);

export const touristBookingPaymentRoutes = touristBookingPaymentsRouter;

// --- Tourist Payment Verification & Read Routes (/api/v1/tourist/payments) ---
const touristPaymentsRouter = Router();

touristPaymentsRouter.use(
  authenticate,
  requireActiveAccount,
  requireAccountType(ACCOUNT_TYPES.TOURIST)
);

touristPaymentsRouter.post(
  '/verify',
  paymentVerifyRateLimiter,
  validateBody(VerifyRazorpayPaymentSchema),
  paymentController.verifyPayment
);

touristPaymentsRouter.get(
  '/:paymentId',
  validateParams(PaymentIdParamSchema),
  paymentController.getOwnPayment
);

export const touristPaymentRoutes = touristPaymentsRouter;

// --- Raw-Body Webhook Router (/api/v1/webhooks) ---
// NOTE: Must be mounted in app.ts BEFORE express.json() with express.raw({ type: 'application/json' })
const webhooksRouter = Router();

webhooksRouter.post('/razorpay', paymentController.handleRazorpayWebhook);

export const razorpayWebhookRoutes = webhooksRouter;
