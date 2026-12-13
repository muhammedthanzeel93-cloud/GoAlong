import type { Request, Response, NextFunction } from 'express';
import { HTTP_STATUS } from '@keram/constants';
import { packageService, PackageService } from './package.service.js';
import type {
  AdminListPackagesQuery,
  AdminReviewPackageDTO,
  BusinessListPackagesQuery,
  CreatePackageDTO,
  PackageRequestMeta,
  PublicPackagesQuery,
  PublicSearchPackagesQuery,
  UpdatePackageDTO,
} from './package.types.js';

function extractMeta(req: Request): PackageRequestMeta {
  return {
    ipAddress: req.ip,
    userAgent: req.get('user-agent') || undefined,
  };
}

export class PackageController {
  constructor(private readonly service: PackageService = packageService) {}

  // --- Business Agency Package Endpoints ---

  public createPackage = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const agency = req.agency!;
      const body = req.body as CreatePackageDTO;

      const created = await this.service.createPackage(
        accountId,
        agency,
        body,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Travel package created as DRAFT successfully',
        data: created,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public listOwnPackages = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const agency = req.agency!;
      const query = req.query as unknown as BusinessListPackagesQuery;
      const result = await this.service.listOwnPackages(agency, query);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Agency travel packages retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getOwnPackage = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const agency = req.agency!;
      const { packageId } = req.params;
      const pkg = await this.service.getOwnPackage(agency, packageId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Travel package retrieved successfully',
        data: pkg,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public updateOwnPackage = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const agency = req.agency!;
      const { packageId } = req.params;
      const body = req.body as UpdatePackageDTO;

      const updated = await this.service.updateOwnPackage(
        accountId,
        agency,
        packageId,
        body,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Travel package updated successfully',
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
      const agency = req.agency!;
      const { packageId } = req.params;

      const updated = await this.service.submitPackageForReview(
        accountId,
        agency,
        packageId,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Travel package submitted for administrative review',
        data: updated,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public archiveOwnPackage = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const agency = req.agency!;
      const { packageId } = req.params;

      const result = await this.service.archiveOwnPackage(
        accountId,
        agency,
        packageId,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Travel package archived successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  // --- Public Discovery Endpoints ---

  public listPublicPackages = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const query = req.query as unknown as PublicPackagesQuery;
      const result = await this.service.listPublicPackages(query);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Published travel packages retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public searchPublicPackages = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const query = req.query as unknown as PublicSearchPackagesQuery;
      const result = await this.service.searchPublicPackages(query);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Travel package search completed successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getPublicPackageBySlug = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { slug } = req.params;
      const pkg = await this.service.getPublicPackageBySlug(slug);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Travel package details retrieved successfully',
        data: pkg,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  // --- Admin Package Moderation Endpoints ---

  public adminListPackages = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const query = req.query as unknown as AdminListPackagesQuery;
      const result = await this.service.adminListPackages(query);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Admin travel packages retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public adminGetPackage = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { packageId } = req.params;
      const result = await this.service.adminGetPackageById(packageId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Travel package moderation details retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public adminReviewPackage = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const adminId = req.user!.id;
      const { packageId } = req.params;
      const body = req.body as AdminReviewPackageDTO;

      const result = await this.service.adminReviewPackage(
        adminId,
        packageId,
        body,
        extractMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: `Travel package ${body.action === 'APPROVE' ? 'approved and published' : 'rejected'} successfully`,
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const packageController = new PackageController();
