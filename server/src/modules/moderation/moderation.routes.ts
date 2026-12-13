import { Router } from 'express';
import { ACCOUNT_TYPES, ADMIN_PERMISSIONS } from '@keram/constants';
import {
  authenticate,
  requireAccountType,
  requireActiveAccount,
  requirePermission,
  validateBody,
  validateQuery,
  validateParams,
} from '../../middlewares/index.js';
import { moderationController } from './moderation.controller.js';
import {
  PostIdParamSchema,
  CommentIdParamSchema,
} from '../posts/index.js';
import {
  ModerationQueueQuerySchema,
  SubmissionIdParamSchema,
  ModerateDestinationApproveSchema,
  ModerateDestinationRejectSchema,
  ModeratePostActionSchema,
  ModerateCommentActionSchema,
  ReportIdParamSchema,
  CreateReportSchema,
  ReviewReportSchema,
  AdminListReportsQuerySchema,
  TouristListReportsQuerySchema,
} from './moderation.validation.js';

// --- Admin Moderation Router (/api/v1/admin/moderation) ---
const adminRouter = Router();

adminRouter.use(
  authenticate,
  requireActiveAccount,
  requireAccountType(ACCOUNT_TYPES.ADMIN)
);

// 1. Centralized Queue
adminRouter.get(
  '/queue',
  requirePermission(ADMIN_PERMISSIONS.VIEW_MODERATION_QUEUE),
  validateQuery(ModerationQueueQuerySchema),
  moderationController.getModerationQueue
);

// 2. Destination Submissions
adminRouter.get(
  '/destinations',
  requirePermission(ADMIN_PERMISSIONS.MODERATE_DESTINATIONS),
  moderationController.getDestinationSubmissions
);

adminRouter.patch(
  '/destinations/:submissionId/approve',
  requirePermission(ADMIN_PERMISSIONS.MODERATE_DESTINATIONS),
  validateParams(SubmissionIdParamSchema),
  validateBody(ModerateDestinationApproveSchema),
  moderationController.approveDestinationSubmission
);

adminRouter.patch(
  '/destinations/:submissionId/reject',
  requirePermission(ADMIN_PERMISSIONS.MODERATE_DESTINATIONS),
  validateParams(SubmissionIdParamSchema),
  validateBody(ModerateDestinationRejectSchema),
  moderationController.rejectDestinationSubmission
);

// 3. Social Posts
adminRouter.get(
  '/posts',
  requirePermission(ADMIN_PERMISSIONS.MODERATE_POSTS),
  moderationController.getModerationPosts
);

adminRouter.patch(
  '/posts/:postId/approve',
  requirePermission(ADMIN_PERMISSIONS.MODERATE_POSTS),
  validateParams(PostIdParamSchema),
  moderationController.approvePost
);

adminRouter.patch(
  '/posts/:postId/reject',
  requirePermission(ADMIN_PERMISSIONS.MODERATE_POSTS),
  validateParams(PostIdParamSchema),
  validateBody(ModeratePostActionSchema),
  moderationController.rejectPost
);

adminRouter.patch(
  '/posts/:postId/remove',
  requirePermission(ADMIN_PERMISSIONS.MODERATE_POSTS),
  validateParams(PostIdParamSchema),
  validateBody(ModeratePostActionSchema),
  moderationController.removePost
);

// 4. Comments
adminRouter.get(
  '/comments',
  requirePermission(ADMIN_PERMISSIONS.MODERATE_COMMENTS),
  moderationController.getModerationComments
);

adminRouter.patch(
  '/comments/:commentId/remove',
  requirePermission(ADMIN_PERMISSIONS.MODERATE_COMMENTS),
  validateParams(CommentIdParamSchema),
  validateBody(ModerateCommentActionSchema),
  moderationController.removeComment
);

adminRouter.patch(
  '/comments/:commentId/restore',
  requirePermission(ADMIN_PERMISSIONS.MODERATE_COMMENTS),
  validateParams(CommentIdParamSchema),
  moderationController.restoreComment
);

// 5. User Reports (Admin View)
adminRouter.get(
  '/reports',
  requirePermission(ADMIN_PERMISSIONS.REVIEW_REPORTS),
  validateQuery(AdminListReportsQuerySchema),
  moderationController.listAdminReports
);

adminRouter.patch(
  '/reports/:reportId/review',
  requirePermission(ADMIN_PERMISSIONS.REVIEW_REPORTS),
  validateParams(ReportIdParamSchema),
  validateBody(ReviewReportSchema),
  moderationController.reviewReport
);

export const adminModerationRoutes = adminRouter;

// --- Tourist Reports Router (/api/v1/tourist/reports) ---
const touristRouter = Router();

touristRouter.use(
  authenticate,
  requireActiveAccount,
  requireAccountType(ACCOUNT_TYPES.TOURIST)
);

touristRouter.post(
  '/',
  validateBody(CreateReportSchema),
  moderationController.createReport
);

touristRouter.get(
  '/',
  validateQuery(TouristListReportsQuerySchema),
  moderationController.listTouristReports
);

export const touristReportsRoutes = touristRouter;
