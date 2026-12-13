import { Router } from 'express';
import { authController } from './auth.controller.js';
import {
  TouristRegistrationSchema,
  BusinessRegistrationSchema,
  LoginSchema,
  RefreshSessionSchema,
  LogoutSchema,
} from './auth.validation.js';
import { validateBody } from '../../middlewares/validate.middleware.js';
import {
  registrationRateLimiter,
  loginRateLimiter,
  refreshRateLimiter,
} from '../../middlewares/rate-limit.middleware.js';
import { requireCookieCsrfProtection } from '../../middlewares/csrf.middleware.js';
import { authenticate } from '../../middlewares/auth.middleware.js';

const router = Router();

// GET /api/v1/auth (Module status check)
router.get('/', authController.getStatus);

// POST /api/v1/auth/register/tourist
router.post(
  '/register/tourist',
  registrationRateLimiter,
  validateBody(TouristRegistrationSchema),
  authController.registerTourist
);

// POST /api/v1/auth/register/business
router.post(
  '/register/business',
  registrationRateLimiter,
  validateBody(BusinessRegistrationSchema),
  authController.registerBusiness
);

// POST /api/v1/auth/login
router.post(
  '/login',
  loginRateLimiter,
  validateBody(LoginSchema),
  authController.login
);

// POST /api/v1/auth/refresh
router.post(
  '/refresh',
  refreshRateLimiter,
  requireCookieCsrfProtection,
  validateBody(RefreshSessionSchema),
  authController.refresh
);

// POST /api/v1/auth/logout
router.post(
  '/logout',
  requireCookieCsrfProtection,
  validateBody(LogoutSchema),
  authController.logout
);

// POST /api/v1/auth/logout-all
router.post('/logout-all', authenticate, authController.logoutAll);

// GET /api/v1/auth/me
router.get('/me', authenticate, authController.getCurrentAccount);

export const authRoutes = router;
