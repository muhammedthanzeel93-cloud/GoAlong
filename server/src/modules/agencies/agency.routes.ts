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
  agencyMutationRateLimiter,
  adminAgencyReviewRateLimiter,
} from '../../middlewares/index.js';
import { agencyController } from './agency.controller.js';
import {
  AdminListAgenciesQuerySchema,
  AdminReviewAgencySchema,
  AgencyIdParamSchema,
  CreateAgencySchema,
  DocumentIdParamSchema,
  UpdateAgencySchema,
  UploadAgencyDocumentSchema,
} from './agency.validation.js';

// --- Business Agency Router (/api/v1/business/agency) ---
const businessRouter = Router();

businessRouter.use(
  authenticate,
  requireActiveAccount,
  requireAccountType(ACCOUNT_TYPES.BUSINESS)
);

businessRouter.post(
  '/',
  agencyMutationRateLimiter,
  validateBody(CreateAgencySchema),
  agencyController.registerAgency
);

businessRouter.get('/', agencyController.getOwnAgency);

businessRouter.patch(
  '/',
  agencyMutationRateLimiter,
  validateBody(UpdateAgencySchema),
  agencyController.updateOwnAgency
);

businessRouter.post(
  '/documents',
  agencyMutationRateLimiter,
  validateBody(UploadAgencyDocumentSchema),
  agencyController.uploadDocument
);

businessRouter.delete(
  '/documents/:documentId',
  agencyMutationRateLimiter,
  validateParams(DocumentIdParamSchema),
  agencyController.deleteDocument
);

export const businessAgencyRoutes = businessRouter;

// --- Admin Agency Verification Router (/api/v1/admin/agencies) ---
const adminRouter = Router();

adminRouter.use(
  authenticate,
  requireActiveAccount,
  requireAccountType(ACCOUNT_TYPES.ADMIN)
);

adminRouter.get(
  '/',
  requirePermission(ADMIN_PERMISSIONS.VIEW_AGENCIES),
  validateQuery(AdminListAgenciesQuerySchema),
  agencyController.adminListAgencies
);

adminRouter.get(
  '/:agencyId',
  requirePermission(ADMIN_PERMISSIONS.VIEW_AGENCIES),
  validateParams(AgencyIdParamSchema),
  agencyController.adminGetAgencyDetails
);

adminRouter.patch(
  '/:agencyId/review',
  adminAgencyReviewRateLimiter,
  requirePermission(ADMIN_PERMISSIONS.VERIFY_AGENCIES),
  validateParams(AgencyIdParamSchema),
  validateBody(AdminReviewAgencySchema),
  agencyController.adminReviewAgency
);

export const adminAgencyRoutes = adminRouter;

// --- Public Module Status Placeholder (/api/v1/agencies) ---
// Strictly never exposes unverified agencies or private verification documents.
const statusRouter = Router();
statusRouter.get('/', agencyController.getStatus);

export const agenciesRoutes = statusRouter;
