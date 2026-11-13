import { Router } from 'express';
import { socialController } from './social.controller.js';

const router = Router();

// GET /api/v1/social (Placeholder route)
router.get('/', socialController.getStatus);

export const socialRoutes = router;
