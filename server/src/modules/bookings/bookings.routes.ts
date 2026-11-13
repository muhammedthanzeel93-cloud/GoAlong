import { Router } from 'express';
import { bookingsController } from './bookings.controller.js';

const router = Router();

// GET /api/v1/bookings (Placeholder route)
router.get('/', bookingsController.getStatus);

export const bookingsRoutes = router;
