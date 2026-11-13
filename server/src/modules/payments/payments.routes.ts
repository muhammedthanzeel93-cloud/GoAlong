import { Router } from 'express';
import { paymentsController } from './payments.controller.js';

const router = Router();

// GET /api/v1/payments (Placeholder route)
router.get('/', paymentsController.getStatus);

export const paymentsRoutes = router;
