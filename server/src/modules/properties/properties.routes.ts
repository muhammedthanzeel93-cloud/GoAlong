import { Router } from 'express';
import { propertiesController } from './properties.controller.js';

const router = Router();

// GET /api/v1/properties (Placeholder route)
router.get('/', propertiesController.getStatus);

export const propertiesRoutes = router;
