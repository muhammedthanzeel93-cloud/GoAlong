import { Router } from 'express';
import { ACCOUNT_TYPES, ADMIN_PERMISSIONS } from '@keram/constants';
import {
  authenticate,
  requireAccountType,
  requireActiveAccount,
  requirePermission,
  requireVerifiedBusiness,
  requireVerifiedAgency,
  validateBody,
  validateParams,
  validateQuery,
  packageMutationRateLimiter,
  adminPackageReviewRateLimiter,
  searchRateLimiter,
} from '../../middlewares/index.js';
import { packageController } from './package.controller.js';
import {
  AdminListPackagesQuerySchema,
  AdminReviewPackageSchema,
  BusinessListPackagesQuerySchema,
  CreatePackageSchema,
  PackageIdParamSchema,
  PackageSlugParamSchema,
  PublicPackagesQuerySchema,
  PublicSearchPackagesQuerySchema,
  UpdatePackageSchema,
} from './package.validation.js';

// --- 1. Business Agency Packages Router (/api/v1/business/packages) ---
const businessRouter = Router();

businessRouter.use(
  authenticate,
  requireVerifiedBusiness,
  requireVerifiedAgency
);

businessRouter.post(
  '/',
  packageMutationRateLimiter,
  validateBody(CreatePackageSchema),
  packageController.createPackage
);

businessRouter.get(
  '/',
  validateQuery(BusinessListPackagesQuerySchema),
  packageController.listOwnPackages
);

businessRouter.get(
  '/:packageId',
  validateParams(PackageIdParamSchema),
  packageController.getOwnPackage
);

businessRouter.patch(
  '/:packageId',
  packageMutationRateLimiter,
  validateParams(PackageIdParamSchema),
  validateBody(UpdatePackageSchema),
  packageController.updateOwnPackage
);

businessRouter.delete(
  '/:packageId',
  packageMutationRateLimiter,
  validateParams(PackageIdParamSchema),
  packageController.archiveOwnPackage
);

businessRouter.post(
  '/:packageId/submit-review',
  packageMutationRateLimiter,
  validateParams(PackageIdParamSchema),
  packageController.submitForReview
);

export const businessPackageRoutes = businessRouter;

// --- 2. Public Travel Packages Discovery Router (/api/v1/packages) ---
const publicRouter = Router();

publicRouter.get(
  '/',
  searchRateLimiter,
  validateQuery(PublicPackagesQuerySchema),
  packageController.listPublicPackages
);

// /search must be mounted BEFORE /:slug
publicRouter.get(
  '/search',
  searchRateLimiter,
  validateQuery(PublicSearchPackagesQuerySchema),
  packageController.searchPublicPackages
);

publicRouter.get(
  '/:slug',
  validateParams(PackageSlugParamSchema),
  packageController.getPublicPackageBySlug
);

export const publicPackageRoutes = publicRouter;

// --- 3. Admin Package Moderation Router (/api/v1/admin/packages) ---
const adminRouter = Router();

adminRouter.use(
  authenticate,
  requireActiveAccount,
  requireAccountType(ACCOUNT_TYPES.ADMIN)
);

adminRouter.get(
  '/',
  requirePermission(ADMIN_PERMISSIONS.VIEW_PACKAGES),
  validateQuery(AdminListPackagesQuerySchema),
  packageController.adminListPackages
);

adminRouter.get(
  '/:packageId',
  requirePermission(ADMIN_PERMISSIONS.VIEW_PACKAGES),
  validateParams(PackageIdParamSchema),
  packageController.adminGetPackage
);

adminRouter.patch(
  '/:packageId/review',
  adminPackageReviewRateLimiter,
  requirePermission(ADMIN_PERMISSIONS.MODERATE_PACKAGES),
  validateParams(PackageIdParamSchema),
  validateBody(AdminReviewPackageSchema),
  packageController.adminReviewPackage
);

export const adminPackageRoutes = adminRouter;
