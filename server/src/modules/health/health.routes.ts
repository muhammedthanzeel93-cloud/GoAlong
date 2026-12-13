import { Router } from 'express';
import { healthController } from './health.controller.js';

const router = Router();

// GET /api/v1/health
router.get('/', healthController.getHealth);

// GET /api/v1/health/live (process liveness)
router.get('/live', healthController.getLive);

// GET /api/v1/health/ready (database readiness probe - returns 503 if disconnected)
router.get('/ready', healthController.getReady);

export const healthRoutes = router;
