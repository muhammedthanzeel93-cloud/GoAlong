import { Router } from 'express';
import { usersController } from './users.controller.js';

const router = Router();

// GET /api/v1/users (Placeholder route)
router.get('/', usersController.getStatus);

export const usersRoutes = router;
