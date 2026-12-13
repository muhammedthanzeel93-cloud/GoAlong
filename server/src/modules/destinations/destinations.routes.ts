import { Router } from 'express';
import { ACCOUNT_TYPES, ADMIN_PERMISSIONS } from '@keram/constants';
import {
  authenticate,
  requireAccountType,
  requireActiveAccount,
  requirePermission,
  validateBody,
  validateParams,
  validateQuery,
  searchRateLimiter,
} from '../../middlewares/index.js';
import { destinationsController } from './destinations.controller.js';
import {
  DestinationsQuerySchema,
  SearchDestinationsQuerySchema,
  NearbyDestinationsQuerySchema,
  CreateDestinationSubmissionSchema,
  AdminCreateDestinationSchema,
  AdminUpdateDestinationSchema,
  AdminReviewSubmissionSchema,
  DestinationIdParamSchema,
} from './destinations.validation.js';

// --- Public Destination Routes (/api/v1/destinations) ---
const publicDestinationsRouter = Router();

publicDestinationsRouter.get(
  '/',
  searchRateLimiter,
  validateQuery(DestinationsQuerySchema),
  destinationsController.getDestinations
);

publicDestinationsRouter.get(
  '/nearby',
  searchRateLimiter,
  validateQuery(NearbyDestinationsQuerySchema),
  destinationsController.getNearbyDestinations
);

publicDestinationsRouter.get(
  '/search',
  searchRateLimiter,
  validateQuery(SearchDestinationsQuerySchema),
  destinationsController.searchDestinations
);

publicDestinationsRouter.get('/:slug', destinationsController.getDestinationBySlug);


export const destinationsRoutes = publicDestinationsRouter;

// --- Public Destination Categories Routes (/api/v1/destination-categories) ---
const categoriesRouter = Router();
categoriesRouter.get('/', destinationsController.getCategories);

export const destinationCategoriesRoutes = categoriesRouter;

// --- Tourist Destination Submissions Routes (/api/v1/tourist/destination-submissions) ---
const touristSubmissionsRouter = Router();

touristSubmissionsRouter.use(
  authenticate,
  requireAccountType(ACCOUNT_TYPES.TOURIST),
  requireActiveAccount
);

touristSubmissionsRouter.post(
  '/',
  validateBody(CreateDestinationSubmissionSchema),
  destinationsController.createTouristSubmission
);

touristSubmissionsRouter.get('/', destinationsController.getTouristSubmissions);

touristSubmissionsRouter.get(
  '/:id',
  validateParams(DestinationIdParamSchema),
  destinationsController.getTouristSubmissionById
);

export const touristDestinationSubmissionsRoutes = touristSubmissionsRouter;

// --- Admin Destinations Routes (/api/v1/admin/destinations) ---
const adminDestinationsRouter = Router();

adminDestinationsRouter.use(
  authenticate,
  requirePermission(ADMIN_PERMISSIONS.MANAGE_DESTINATIONS)
);

adminDestinationsRouter.post(
  '/',
  validateBody(AdminCreateDestinationSchema),
  destinationsController.adminCreateDestination
);

adminDestinationsRouter.patch(
  '/:id',
  validateParams(DestinationIdParamSchema),
  validateBody(AdminUpdateDestinationSchema),
  destinationsController.adminUpdateDestination
);

adminDestinationsRouter.patch(
  '/:id/publish',
  validateParams(DestinationIdParamSchema),
  destinationsController.adminPublishDestination
);

adminDestinationsRouter.patch(
  '/:id/archive',
  validateParams(DestinationIdParamSchema),
  destinationsController.adminArchiveDestination
);

export const adminDestinationsRoutes = adminDestinationsRouter;

// --- Admin Destination Submissions Routes (/api/v1/admin/destination-submissions) ---
const adminSubmissionsRouter = Router();

adminSubmissionsRouter.use(
  authenticate,
  requirePermission(ADMIN_PERMISSIONS.VERIFY_DESTINATIONS)
);

adminSubmissionsRouter.get('/', destinationsController.adminGetSubmissions);

adminSubmissionsRouter.patch(
  '/:id/review',
  validateParams(DestinationIdParamSchema),
  validateBody(AdminReviewSubmissionSchema),
  destinationsController.adminReviewSubmission
);

export const adminDestinationSubmissionsRoutes = adminSubmissionsRouter;
