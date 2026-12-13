import type { Request, Response, NextFunction } from 'express';
import { HTTP_STATUS } from '@keram/constants';
import { destinationsService, DestinationsService } from './destinations.service.js';
import type {
  DestinationsQuerySchema,
  SearchDestinationsQuerySchema,
  NearbyDestinationsQuerySchema,
  CreateDestinationSubmissionSchema,
  AdminCreateDestinationSchema,
  AdminUpdateDestinationSchema,
  AdminReviewSubmissionSchema,
} from './destinations.validation.js';
import type { z } from 'zod';

export class DestinationsController {
  constructor(private readonly service: DestinationsService = destinationsService) {}

  // --- Public APIs ---

  public getDestinations = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const query = req.query as unknown as z.infer<typeof DestinationsQuerySchema>;
      const result = await this.service.getPublicDestinations(query);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Destinations retrieved successfully',
        data: result.destinations,
        meta: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          totalPages: result.totalPages,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getDestinationBySlug = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const destination = await this.service.getPublicDestinationBySlug(req.params.slug);
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Destination retrieved successfully',
        data: destination,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public searchDestinations = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const query = req.query as unknown as z.infer<typeof SearchDestinationsQuerySchema>;
      const result = await this.service.searchPublicDestinations(
        query.q,
        query.district,
        query.categoryId,
        query.page,
        query.limit
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Destinations search results retrieved successfully',
        data: result.destinations,
        meta: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          totalPages: result.totalPages,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getNearbyDestinations = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const query = req.query as unknown as z.infer<typeof NearbyDestinationsQuerySchema>;
      const result = await this.service.getNearbyDestinations(query);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Nearby destinations retrieved successfully',
        data: result.destinations,
        meta: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          totalPages: result.totalPages,
          radiusKm: result.radiusKm,
          searchCenter: result.searchCenter,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };


  public getCategories = async (
    _req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const categories = await this.service.getActiveCategories();
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Destination categories retrieved successfully',
        data: categories,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  // --- Tourist Submission APIs ---

  public createTouristSubmission = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const touristAccountId = req.user!.id;
      const body = req.body as z.infer<typeof CreateDestinationSubmissionSchema>;
      const submission = await this.service.createTouristSubmission(touristAccountId, body);

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Destination suggestion submitted successfully',
        data: submission,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getTouristSubmissions = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const touristAccountId = req.user!.id;
      const page = req.query.page ? Number(req.query.page) : 1;
      const limit = req.query.limit ? Number(req.query.limit) : 20;

      const result = await this.service.getTouristSubmissions(touristAccountId, page, limit);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Your destination submissions retrieved successfully',
        data: result.submissions,
        meta: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          totalPages: result.totalPages,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getTouristSubmissionById = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const touristAccountId = req.user!.id;
      const submission = await this.service.getTouristSubmissionById(
        touristAccountId,
        req.params.id
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Destination submission retrieved successfully',
        data: submission,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  // --- Admin Destination Management ---

  public adminCreateDestination = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const adminAccountId = req.user!.id;
      const body = req.body as z.infer<typeof AdminCreateDestinationSchema>;
      const destination = await this.service.createDestination(adminAccountId, body);

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Destination created successfully',
        data: destination,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public adminUpdateDestination = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const body = req.body as z.infer<typeof AdminUpdateDestinationSchema>;
      const destination = await this.service.updateDestination(req.params.id, body);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Destination updated successfully',
        data: destination,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public adminPublishDestination = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const destination = await this.service.publishDestination(req.params.id);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Destination published successfully',
        data: destination,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public adminArchiveDestination = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const destination = await this.service.archiveDestination(req.params.id);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Destination archived successfully',
        data: destination,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public adminGetSubmissions = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const status = req.query.status as string | undefined;
      const page = req.query.page ? Number(req.query.page) : 1;
      const limit = req.query.limit ? Number(req.query.limit) : 20;

      const result = await this.service.getAdminSubmissions(status, page, limit);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Submissions retrieved successfully',
        data: result.submissions,
        meta: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          totalPages: result.totalPages,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public adminReviewSubmission = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const adminAccountId = req.user!.id;
      const body = req.body as z.infer<typeof AdminReviewSubmissionSchema>;
      const result = await this.service.reviewSubmission(adminAccountId, req.params.id, body);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: `Submission ${body.action === 'APPROVE' ? 'approved' : 'rejected'} successfully`,
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const destinationsController = new DestinationsController();
