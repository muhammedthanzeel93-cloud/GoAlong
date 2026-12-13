import { Router } from 'express';
import { ACCOUNT_TYPES, ADMIN_PERMISSIONS } from '@keram/constants';
import { authenticate } from '../../middlewares/auth.middleware.js';
import {
  requireAccountType,
  requirePermission,
  requireActiveAccount,
} from '../../middlewares/authorization.middleware.js';
import { validateBody, validateParams } from '../../middlewares/validate.middleware.js';
import { createEngagementRateLimiter } from '../../middlewares/rate-limit.middleware.js';
import {
  UpdateTouristProfileSchema,
  UpdateBusinessProfileSchema,
  VerifyBusinessSchema,
} from './users.validation.js';
import { UserIdParamSchema } from './follow.validation.js';
import { exampleProtectedController } from './example-protected.controller.js';
import { followController } from './follow.controller.js';

// --- Tourist Router (/api/v1/tourist) ---
const touristRouter = Router();

touristRouter.get(
  '/profile',
  authenticate,
  requireAccountType(ACCOUNT_TYPES.TOURIST),
  exampleProtectedController.getTouristProfile
);

touristRouter.patch(
  '/profile',
  authenticate,
  requireAccountType(ACCOUNT_TYPES.TOURIST),
  validateBody(UpdateTouristProfileSchema),
  exampleProtectedController.updateTouristProfile
);

touristRouter.post(
  '/users/:userId/follow',
  authenticate,
  requireAccountType(ACCOUNT_TYPES.TOURIST),
  requireActiveAccount,
  createEngagementRateLimiter,
  validateParams(UserIdParamSchema),
  followController.followUser
);

touristRouter.delete(
  '/users/:userId/follow',
  authenticate,
  requireAccountType(ACCOUNT_TYPES.TOURIST),
  requireActiveAccount,
  validateParams(UserIdParamSchema),
  followController.unfollowUser
);

export const touristRoutes = touristRouter;

// --- Business Router (/api/v1/business) ---
const businessRouter = Router();

businessRouter.get(
  '/profile',
  authenticate,
  requireAccountType(ACCOUNT_TYPES.BUSINESS),
  exampleProtectedController.getBusinessProfile
);

businessRouter.patch(
  '/profile',
  authenticate,
  requireAccountType(ACCOUNT_TYPES.BUSINESS),
  validateBody(UpdateBusinessProfileSchema),
  exampleProtectedController.updateBusinessProfile
);

businessRouter.get(
  '/dashboard',
  authenticate,
  requireAccountType(ACCOUNT_TYPES.BUSINESS),
  exampleProtectedController.getBusinessDashboard
);

export const businessRoutes = businessRouter;

// --- Admin Router (/api/v1/admin) ---
const adminRouter = Router();

adminRouter.get(
  '/dashboard',
  authenticate,
  requirePermission(ADMIN_PERMISSIONS.VIEW_ANALYTICS),
  exampleProtectedController.getAdminDashboard
);

adminRouter.get(
  '/users',
  authenticate,
  requirePermission(ADMIN_PERMISSIONS.MANAGE_USERS),
  exampleProtectedController.getAdminUsers
);

adminRouter.patch(
  '/businesses/:businessId/verify',
  authenticate,
  requirePermission(ADMIN_PERMISSIONS.VERIFY_BUSINESSES),
  validateBody(VerifyBusinessSchema),
  exampleProtectedController.verifyBusiness
);

export const adminRoutes = adminRouter;
