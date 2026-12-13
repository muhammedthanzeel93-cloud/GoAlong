import { Router } from 'express';
import { ACCOUNT_TYPES, ADMIN_PERMISSIONS } from '@keram/constants';
import {
  authenticate,
  requireAccountType,
  requireActiveAccount,
  requirePermission,
  requireVerifiedBusiness,
  requireVerifiedAccommodationBusiness,
  validateBody,
  validateParams,
  validateQuery,
  propertyMutationRateLimiter,
  adminPropertyReviewRateLimiter,
  searchRateLimiter,
} from '../../middlewares/index.js';
import { propertyController } from './property.controller.js';
import {
  AdminListPropertiesQuerySchema,
  AdminReviewPropertySchema,
  BusinessListPropertiesQuerySchema,
  CreatePropertySchema,
  NearbyPropertiesQuerySchema,
  PropertyIdParamSchema,
  PropertySlugParamSchema,
  PublicPropertiesQuerySchema,
  UpdatePropertySchema,
} from './property.validation.js';

// --- 1. Business Property Management Router (/api/v1/business/properties) ---
const businessRouter = Router();

businessRouter.use(
  authenticate,
  requireVerifiedBusiness,
  requireVerifiedAccommodationBusiness
);

businessRouter.post(
  '/',
  propertyMutationRateLimiter,
  validateBody(CreatePropertySchema),
  propertyController.createProperty
);

businessRouter.get(
  '/',
  validateQuery(BusinessListPropertiesQuerySchema),
  propertyController.listOwnProperties
);

businessRouter.get(
  '/:propertyId',
  validateParams(PropertyIdParamSchema),
  propertyController.getOwnProperty
);

businessRouter.patch(
  '/:propertyId',
  propertyMutationRateLimiter,
  validateParams(PropertyIdParamSchema),
  validateBody(UpdatePropertySchema),
  propertyController.updateOwnProperty
);

businessRouter.delete(
  '/:propertyId',
  propertyMutationRateLimiter,
  validateParams(PropertyIdParamSchema),
  propertyController.archiveOwnProperty
);

businessRouter.post(
  '/:propertyId/submit-review',
  propertyMutationRateLimiter,
  validateParams(PropertyIdParamSchema),
  propertyController.submitForReview
);

export const businessPropertyRoutes = businessRouter;

// --- 2. Public Property Discovery Router (/api/v1/properties) ---
const publicRouter = Router();

publicRouter.get(
  '/',
  searchRateLimiter,
  validateQuery(PublicPropertiesQuerySchema),
  propertyController.listPublicProperties
);

// /nearby must be mounted BEFORE /:slug
publicRouter.get(
  '/nearby',
  searchRateLimiter,
  validateQuery(NearbyPropertiesQuerySchema),
  propertyController.findNearbyProperties
);

publicRouter.get(
  '/:slug',
  validateParams(PropertySlugParamSchema),
  propertyController.getPublicPropertyBySlug
);

export const publicPropertyRoutes = publicRouter;

// --- 3. Admin Property Moderation Router (/api/v1/admin/properties) ---
const adminRouter = Router();

adminRouter.use(
  authenticate,
  requireActiveAccount,
  requireAccountType(ACCOUNT_TYPES.ADMIN)
);

adminRouter.get(
  '/',
  requirePermission(ADMIN_PERMISSIONS.VIEW_PROPERTIES),
  validateQuery(AdminListPropertiesQuerySchema),
  propertyController.adminListProperties
);

adminRouter.get(
  '/:propertyId',
  requirePermission(ADMIN_PERMISSIONS.VIEW_PROPERTIES),
  validateParams(PropertyIdParamSchema),
  propertyController.adminGetProperty
);

adminRouter.patch(
  '/:propertyId/review',
  adminPropertyReviewRateLimiter,
  requirePermission(ADMIN_PERMISSIONS.MODERATE_PROPERTIES),
  validateParams(PropertyIdParamSchema),
  validateBody(AdminReviewPropertySchema),
  propertyController.adminReviewProperty
);

export const adminPropertyRoutes = adminRouter;
