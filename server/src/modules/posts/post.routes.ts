import { Router } from 'express';
import { ACCOUNT_TYPES } from '@keram/constants';
import {
  authenticate,
  requireAccountType,
  requireActiveAccount,
  validateBody,
  validateQuery,
  validateParams,
  createPostRateLimiter,
  createEngagementRateLimiter,
} from '../../middlewares/index.js';
import { postController } from './post.controller.js';
import { postEngagementController } from './post-engagement.controller.js';
import {
  CreatePostSchema,
  UpdatePostSchema,
  PublicFeedQuerySchema,
  TouristPostsQuerySchema,
  PostIdParamSchema,
  FollowingFeedQuerySchema,
} from './post.validation.js';
import {
  CreateCommentSchema,
  UpdateCommentSchema,
  CommentsQuerySchema,
  CommentIdParamSchema,
} from './post-engagement.validation.js';

// --- Public Posts Routes (/api/v1/posts) ---
const publicRouter = Router();

publicRouter.get(
  '/',
  validateQuery(PublicFeedQuerySchema),
  postController.getPublicFeed
);

publicRouter.get(
  '/:postId',
  validateParams(PostIdParamSchema),
  postController.getPublicPostById
);

// GET /api/v1/posts/:postId/comments (Public active comments)
publicRouter.get(
  '/:postId/comments',
  validateParams(PostIdParamSchema),
  validateQuery(CommentsQuerySchema),
  postEngagementController.getPostComments
);

export const publicPostsRoutes = publicRouter;

// --- Tourist Posts Routes (/api/v1/tourist/posts) ---
const touristRouter = Router();

touristRouter.use(
  authenticate,
  requireAccountType(ACCOUNT_TYPES.TOURIST),
  requireActiveAccount
);

touristRouter.post(
  '/',
  createPostRateLimiter,
  validateBody(CreatePostSchema),
  postController.createPost
);

touristRouter.get(
  '/',
  validateQuery(TouristPostsQuerySchema),
  postController.getTouristPosts
);

touristRouter.get(
  '/:postId',
  validateParams(PostIdParamSchema),
  postController.getTouristPostById
);

touristRouter.patch(
  '/:postId',
  validateParams(PostIdParamSchema),
  validateBody(UpdatePostSchema),
  postController.updateTouristPost
);

touristRouter.delete(
  '/:postId',
  validateParams(PostIdParamSchema),
  postController.deleteTouristPost
);

// --- Likes Endpoints ---
touristRouter.post(
  '/:postId/likes',
  createEngagementRateLimiter,
  validateParams(PostIdParamSchema),
  postEngagementController.likePost
);

touristRouter.delete(
  '/:postId/likes',
  validateParams(PostIdParamSchema),
  postEngagementController.unlikePost
);

// --- Comments Endpoints ---
touristRouter.post(
  '/:postId/comments',
  createEngagementRateLimiter,
  validateParams(PostIdParamSchema),
  validateBody(CreateCommentSchema),
  postEngagementController.createComment
);

// --- Reposts Endpoints ---
touristRouter.post(
  '/:postId/reposts',
  createEngagementRateLimiter,
  validateParams(PostIdParamSchema),
  postEngagementController.repostPost
);

touristRouter.delete(
  '/:postId/reposts',
  validateParams(PostIdParamSchema),
  postEngagementController.unrepostPost
);

export const touristPostsRoutes = touristRouter;

// --- Tourist Comments Routes (/api/v1/tourist/comments) ---
const touristCommentsRouter = Router();

touristCommentsRouter.use(
  authenticate,
  requireAccountType(ACCOUNT_TYPES.TOURIST),
  requireActiveAccount
);

touristCommentsRouter.patch(
  '/:commentId',
  validateParams(CommentIdParamSchema),
  validateBody(UpdateCommentSchema),
  postEngagementController.updateComment
);

touristCommentsRouter.delete(
  '/:commentId',
  validateParams(CommentIdParamSchema),
  postEngagementController.deleteComment
);

export const touristCommentsRoutes = touristCommentsRouter;

// --- Tourist Following Feed Routes (/api/v1/tourist/feed) ---
const touristFeedRouter = Router();

touristFeedRouter.use(
  authenticate,
  requireAccountType(ACCOUNT_TYPES.TOURIST),
  requireActiveAccount
);

touristFeedRouter.get(
  '/following',
  validateQuery(FollowingFeedQuerySchema),
  postController.getFollowingFeed
);

export const touristFeedRoutes = touristFeedRouter;
