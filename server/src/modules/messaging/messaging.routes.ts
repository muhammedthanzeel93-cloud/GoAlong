import { Router } from 'express';
import { messagingController } from './messaging.controller.js';

const router = Router();

// GET /api/v1/messaging (Placeholder route)
router.get('/', messagingController.getStatus);

export const messagingRoutes = router;
