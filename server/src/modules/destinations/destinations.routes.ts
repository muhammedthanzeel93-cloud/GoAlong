import { Router } from 'express';
import { destinationsController } from './destinations.controller.js';

const router = Router();

// GET /api/v1/destinations (Placeholder route)
router.get('/', destinationsController.getStatus);

export const destinationsRoutes = router;
