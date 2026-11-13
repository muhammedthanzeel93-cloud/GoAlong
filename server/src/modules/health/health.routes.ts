import { Router } from 'express';
import { healthController } from './health.controller.js';

const router = Router();

// GET /api/v1/health
router.get('/', healthController.getHealth);

export const healthRoutes = router;
