import type { Request, Response, NextFunction } from 'express';
import { HTTP_STATUS } from '@keram/constants';
import { propertyService, PropertyService } from './property.service.js';
import type {
  AdminListPropertiesQuery,
  AdminReviewPropertyDTO,
  BusinessListPropertiesQuery,
  CreatePropertyDTO,
  NearbyPropertiesQuery,
  PropertyRequestMeta,
  PublicPropertiesQuery,
  UpdatePropertyDTO,
} from './property.types.js';

function extractMeta(req: Request): PropertyRequestMeta {
  return {
    ipAddress: req.ip,
    userAgent: req.get('user-agent') || undefined,
  };
}

export class PropertyController {
  constructor(private readonly service: PropertyService = propertyService) {}

  // --- Business Property Management Endpoints ---

  public createProperty = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const businessProfile = req.businessProfile!;
      const body = req.body as CreatePropertyDTO;

      const created = await this.service.createProperty(
        accountId,
        businessProfile,
        body,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Accommodation property created as DRAFT successfully',
        data: created,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public listOwnProperties = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const businessProfile = req.businessProfile!;
      const query = req.query as unknown as BusinessListPropertiesQuery;
      const result = await this.service.listOwnProperties(businessProfile, query);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Business properties retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getOwnProperty = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const businessProfile = req.businessProfile!;
      const { propertyId } = req.params;
      const property = await this.service.getOwnProperty(businessProfile, propertyId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Property retrieved successfully',
        data: property,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public updateOwnProperty = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const businessProfile = req.businessProfile!;
      const { propertyId } = req.params;
      const body = req.body as UpdatePropertyDTO;

      const updated = await this.service.updateOwnProperty(
        accountId,
        businessProfile,
        propertyId,
        body,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Property updated successfully',
        data: updated,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public submitForReview = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const businessProfile = req.businessProfile!;
      const { propertyId } = req.params;

      const updated = await this.service.submitPropertyForReview(
        accountId,
        businessProfile,
        propertyId,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Property submitted for administrative review',
        data: updated,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public archiveOwnProperty = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const businessProfile = req.businessProfile!;
      const { propertyId } = req.params;

      const result = await this.service.archiveOwnProperty(
        accountId,
        businessProfile,
        propertyId,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Property archived successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  // --- Public Discovery Endpoints ---

  public listPublicProperties = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const query = req.query as unknown as PublicPropertiesQuery;
      const result = await this.service.listPublicProperties(query);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Public properties retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public findNearbyProperties = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const query = req.query as unknown as NearbyPropertiesQuery;
      const result = await this.service.findNearbyPublicProperties(query);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Nearby properties retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getPublicPropertyBySlug = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { slug } = req.params;
      const result = await this.service.getPublicPropertyBySlug(slug);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Property details retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  // --- Admin Moderation Endpoints ---

  public adminListProperties = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const query = req.query as unknown as AdminListPropertiesQuery;
      const result = await this.service.adminListProperties(query);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Properties retrieved for administrative inspection',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public adminGetProperty = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { propertyId } = req.params;
      const result = await this.service.adminGetPropertyById(propertyId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Property detail retrieved for administrative review',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public adminReviewProperty = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const adminId = req.user!.id;
      const { propertyId } = req.params;
      const body = req.body as AdminReviewPropertyDTO;

      const updated = await this.service.adminReviewProperty(
        adminId,
        propertyId,
        body,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message:
          body.action === 'APPROVE'
            ? 'Property approved and published successfully'
            : 'Property rejected with feedback',
        data: updated,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const propertyController = new PropertyController();
