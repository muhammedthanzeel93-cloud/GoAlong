import { Router } from 'express';
import { usersController } from './users.controller.js';
import { followController } from './follow.controller.js';
import { validateParams, validateQuery } from '../../middlewares/validate.middleware.js';
import { UserIdParamSchema, FollowQuerySchema } from './follow.validation.js';

const router = Router();

// GET /api/v1/users (Placeholder route)
router.get('/', usersController.getStatus);

// Public follow listings
router.get(
  '/:userId/followers',
  validateParams(UserIdParamSchema),
  validateQuery(FollowQuerySchema),
  followController.getFollowers
);

router.get(
  '/:userId/following',
  validateParams(UserIdParamSchema),
  validateQuery(FollowQuerySchema),
  followController.getFollowing
);

export const usersRoutes = router;
