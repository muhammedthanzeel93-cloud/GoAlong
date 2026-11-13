import { Router } from 'express';
import { authController } from './auth.controller.js';

const router = Router();

// GET /api/v1/auth (Placeholder route)
router.get('/', authController.getStatus);

export const authRoutes = router;
