import { Router } from 'express';
import { healthRoutes } from './health.routes.js';

const router = Router();

// Mount API v1 sub-routers
router.use('/health', healthRoutes);

export const v1Router = router;
