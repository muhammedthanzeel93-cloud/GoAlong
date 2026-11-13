import { Router } from 'express';
import { agenciesController } from './agencies.controller.js';

const router = Router();

// GET /api/v1/agencies (Placeholder route)
router.get('/', agenciesController.getStatus);

export const agenciesRoutes = router;
