import { Router } from 'express';
import { ADMIN_PERMISSIONS } from '@keram/constants';
import {
  authenticate,
  requirePermission,
  validateBody,
} from '../../middlewares/index.js';
import { mediaController } from './media.controller.js';
import { AttachDestinationMediaSchema } from './media.validation.js';

const router = Router({ mergeParams: true });

// GET /api/v1/destinations/:id/media (Public)
router.get('/', mediaController.getDestinationMedia);

// POST /api/v1/destinations/:id/media (Protected: MANAGE_DESTINATIONS)
router.post(
  '/',
  authenticate,
  requirePermission(ADMIN_PERMISSIONS.MANAGE_DESTINATIONS),
  validateBody(AttachDestinationMediaSchema),
  mediaController.attachDestinationMedia
);

// PATCH /api/v1/destinations/:id/media/:mediaId/primary (Protected: MANAGE_DESTINATIONS)
router.patch(
  '/:mediaId/primary',
  authenticate,
  requirePermission(ADMIN_PERMISSIONS.MANAGE_DESTINATIONS),
  mediaController.setPrimaryDestinationMedia
);

// DELETE /api/v1/destinations/:id/media/:mediaId (Protected: MANAGE_DESTINATIONS)
router.delete(
  '/:mediaId',
  authenticate,
  requirePermission(ADMIN_PERMISSIONS.MANAGE_DESTINATIONS),
  mediaController.deleteDestinationMedia
);

export const destinationMediaRoutes = router;
