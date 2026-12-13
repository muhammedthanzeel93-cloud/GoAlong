import { Router } from 'express';
import { ACCOUNT_TYPES, ADMIN_PERMISSIONS } from '@keram/constants';
import {
  authenticate,
  requireAccountType,
  requireActiveAccount,
  requirePermission,
  validateBody,
  validateQuery,
  validateParams,
} from '../../middlewares/index.js';
import { adminController } from './admin.controller.js';
import {
  AdminListUsersQuerySchema,
  SuspendUserSchema,
  ReactivateUserSchema,
  BusinessIdParamSchema,
} from './admin.validation.js';
import { UserIdParamSchema } from '../users/follow.validation.js';
import { exampleProtectedController } from '../users/example-protected.controller.js';
import { VerifyBusinessSchema } from '../users/users.validation.js';

const router = Router();

// Base middleware for all administrative routes
router.use(
  authenticate,
  requireAccountType(ACCOUNT_TYPES.ADMIN),
  requireActiveAccount
);

// 1. Dashboard Overview
router.get(
  '/dashboard/overview',
  requirePermission(ADMIN_PERMISSIONS.VIEW_DASHBOARD),
  adminController.getDashboardOverview
);

// Legacy dashboard alias
router.get(
  '/dashboard',
  requirePermission(ADMIN_PERMISSIONS.VIEW_ANALYTICS),
  exampleProtectedController.getAdminDashboard
);

// 2. User Directory & Details
router.get(
  '/users',
  requirePermission(ADMIN_PERMISSIONS.VIEW_USERS),
  validateQuery(AdminListUsersQuerySchema),
  adminController.listUsers
);

router.get(
  '/users/:userId',
  requirePermission(ADMIN_PERMISSIONS.VIEW_USERS),
  validateParams(UserIdParamSchema),
  adminController.getUserDetails
);

// 3. User Suspension & Reactivation
router.patch(
  '/users/:userId/suspend',
  requirePermission(ADMIN_PERMISSIONS.SUSPEND_USERS),
  validateParams(UserIdParamSchema),
  validateBody(SuspendUserSchema),
  adminController.suspendUser
);

router.patch(
  '/users/:userId/reactivate',
  requirePermission(ADMIN_PERMISSIONS.SUSPEND_USERS),
  validateParams(UserIdParamSchema),
  validateBody(ReactivateUserSchema),
  adminController.reactivateUser
);

// Legacy business verification endpoint
router.patch(
  '/businesses/:businessId/verify',
  requirePermission(ADMIN_PERMISSIONS.VERIFY_BUSINESSES),
  validateParams(BusinessIdParamSchema),
  validateBody(VerifyBusinessSchema),
  exampleProtectedController.verifyBusiness
);

export const adminRoutes = router;
