import type { Request, Response, NextFunction } from 'express';
import { HTTP_STATUS } from '@keram/constants';
import { agencyService, AgencyService } from './agency.service.js';
import type {
  AdminListAgenciesQuery,
  AdminReviewAgencyDTO,
  AgencyRequestMeta,
  CreateAgencyDTO,
  UpdateAgencyDTO,
  UploadAgencyDocumentDTO,
} from './agency.types.js';

function extractRequestMeta(req: Request): AgencyRequestMeta {
  return {
    ipAddress: req.ip,
    userAgent: req.get('user-agent') || undefined,
  };
}

export class AgencyController {
  constructor(private readonly service: AgencyService = agencyService) {}

  public getStatus = (_req: Request, res: Response, next: NextFunction): void => {
    try {
      const data = this.service.getStatus();
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Agencies module operational',
        data,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public registerAgency = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const body = req.body as CreateAgencyDTO;
      const agency = await this.service.registerAgency(
        accountId,
        body,
        extractRequestMeta(req)
      );

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Agency profile registered successfully and queued for verification',
        data: agency,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public getOwnAgency = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const result = await this.service.getOwnAgency(accountId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Agency profile retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public updateOwnAgency = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const body = req.body as UpdateAgencyDTO;
      const updated = await this.service.updateOwnAgency(
        accountId,
        body,
        extractRequestMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Agency profile updated successfully',
        data: updated,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public uploadDocument = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const body = req.body as UploadAgencyDocumentDTO;
      const doc = await this.service.uploadAgencyDocument(
        accountId,
        body,
        extractRequestMeta(req)
      );

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Agency verification document processed successfully',
        data: doc,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public deleteDocument = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const accountId = req.user!.id;
      const { documentId } = req.params;
      const result = await this.service.deleteAgencyDocument(
        accountId,
        documentId,
        extractRequestMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Agency verification document deleted successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public adminListAgencies = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const query = req.query as unknown as AdminListAgenciesQuery;
      const result = await this.service.adminListAgencies(query);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Agencies retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public adminGetAgencyDetails = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { agencyId } = req.params;
      const result = await this.service.adminGetAgencyDetails(agencyId);

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Agency details retrieved successfully',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };

  public adminReviewAgency = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const adminAccountId = req.user!.id;
      const { agencyId } = req.params;
      const body = req.body as AdminReviewAgencyDTO;
      const updated = await this.service.adminReviewAgency(
        adminAccountId,
        agencyId,
        body,
        extractRequestMeta(req)
      );

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: `Agency verification status updated to ${updated.verificationStatus}`,
        data: updated,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  };
}

export const agencyController = new AgencyController();
