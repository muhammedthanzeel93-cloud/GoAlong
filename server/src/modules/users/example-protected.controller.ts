import type { Request, Response, NextFunction } from 'express';
import { HTTP_STATUS } from '@keram/constants';
import { TouristProfileModel } from './tourist-profile.model.js';
import { BusinessProfileModel } from './business-profile.model.js';
import { AccountModel } from '../auth/account.model.js';
import { NotFoundError } from '../../shared/errors/not-found.error.js';
import { OwnershipService } from '../../shared/utils/ownership.util.js';

export class ExampleProtectedController {
  // --- Tourist Endpoints ---

  public getTouristProfile = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const profile = await TouristProfileModel.findOne({
        accountId: req.user!.id,
      }).exec();

      if (!profile) {
        throw new NotFoundError('Tourist profile not found');
      }

      res.status(HTTP_STATUS.OK).json({
        success: true,
        data: profile,
      });
    } catch (err) {
      next(err);
    }
  };

  public updateTouristProfile = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      // Defensive sanitization: never trust client to mutate accountId or role
      const sanitizedBody = OwnershipService.sanitizeOwnershipFields(req.body);

      const profile = await TouristProfileModel.findOneAndUpdate(
        { accountId: req.user!.id },
        { $set: sanitizedBody },
        { new: true, runValidators: true }
      ).exec();

      if (!profile) {
        throw new NotFoundError('Tourist profile not found');
      }

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Tourist profile updated successfully',
        data: profile,
      });
    } catch (err) {
      next(err);
    }
  };

  // --- Business Endpoints ---

  public getBusinessProfile = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const profile = await BusinessProfileModel.findOne({
        accountId: req.user!.id,
      }).exec();

      if (!profile) {
        throw new NotFoundError('Business profile not found');
      }

      res.status(HTTP_STATUS.OK).json({
        success: true,
        data: profile,
      });
    } catch (err) {
      next(err);
    }
  };

  public updateBusinessProfile = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      // Defensive sanitization: cannot mutate verificationStatus, accountId, etc.
      const sanitizedBody = OwnershipService.sanitizeOwnershipFields(req.body);

      const profile = await BusinessProfileModel.findOneAndUpdate(
        { accountId: req.user!.id },
        { $set: sanitizedBody },
        { new: true, runValidators: true }
      ).exec();

      if (!profile) {
        throw new NotFoundError('Business profile not found');
      }

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Business profile updated successfully',
        data: profile,
      });
    } catch (err) {
      next(err);
    }
  };

  public getBusinessDashboard = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Business dashboard data retrieved',
        data: {
          accountId: req.user!.id,
          totalListings: 5,
          activeBookings: 12,
          revenueMonthlyInr: 154000,
        },
      });
    } catch (err) {
      next(err);
    }
  };

  // --- Verified Business Endpoints ---

  public createPackage = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      // Ownership is bound directly to the verified business account
      const travelPackage = {
        id: 'pkg_' + Date.now(),
        businessAccountId: req.user!.id,
        businessName: req.businessProfile?.businessName || 'Verified Partner',
        ...req.body,
        createdAt: new Date().toISOString(),
      };

      res.status(HTTP_STATUS.CREATED).json({
        success: true,
        message: 'Package created successfully',
        data: travelPackage,
      });
    } catch (err) {
      next(err);
    }
  };

  // --- Admin Endpoints ---

  public getAdminDashboard = async (
    _req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: 'Administrative analytics retrieved',
        data: {
          totalUsers: 1420,
          pendingVerifications: 8,
          activeDisputes: 2,
          systemHealth: 'OPTIMAL',
        },
      });
    } catch (err) {
      next(err);
    }
  };

  public getAdminUsers = async (
    _req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const users = await AccountModel.find()
        .select('-passwordHash')
        .limit(50)
        .exec();

      res.status(HTTP_STATUS.OK).json({
        success: true,
        data: users,
      });
    } catch (err) {
      next(err);
    }
  };

  public verifyBusiness = async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const { businessId } = req.params;
      const { status } = req.body;

      const updated = await BusinessProfileModel.findByIdAndUpdate(
        businessId,
        { $set: { verificationStatus: status } },
        { new: true }
      ).exec();

      if (!updated) {
        throw new NotFoundError('Business profile not found');
      }

      res.status(HTTP_STATUS.OK).json({
        success: true,
        message: `Business verification status updated to ${status}`,
        data: updated,
      });
    } catch (err) {
      next(err);
    }
  };
}

export const exampleProtectedController = new ExampleProtectedController();
