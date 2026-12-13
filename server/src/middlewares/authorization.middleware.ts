import type { Request, Response, NextFunction } from 'express';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  BUSINESS_TYPES,
  ELIGIBLE_PROPERTY_BUSINESS_TYPES,
  VERIFICATION_STATUSES,
  ADMIN_LEVELS,
  type AccountType,
  type AdminPermission,
} from '@keram/constants';
import { UnauthorizedError, ForbiddenError } from '../shared/errors/index.js';
import {
  BusinessProfileModel,
  type IBusinessProfileDocument,
} from '../modules/users/business-profile.model.js';
import {
  AdminProfileModel,
  type IAdminProfileDocument,
} from '../modules/users/admin-profile.model.js';
import { AgencyModel } from '../modules/agencies/agency.model.js';
import type { IAgencyDocument } from '../modules/agencies/agency.types.js';

export type BusinessProfileFetcher = (
  accountId: string
) => Promise<IBusinessProfileDocument | null>;

export type AdminProfileFetcher = (
  accountId: string
) => Promise<IAdminProfileDocument | null>;

export type AgencyFetcher = (
  accountId: string
) => Promise<IAgencyDocument | null>;

const defaultBusinessFetcher: BusinessProfileFetcher = (accountId) =>
  BusinessProfileModel.findOne({ accountId }).exec();

const defaultAdminFetcher: AdminProfileFetcher = (accountId) =>
  AdminProfileModel.findOne({ accountId }).exec();

const defaultAgencyFetcher: AgencyFetcher = (accountId) =>
  AgencyModel.findOne({ accountId }).exec();

/**
 * Ensures the authenticated user possesses one of the permitted account types.
 */
export const requireAccountType = (...permittedTypes: AccountType[]) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required to access this resource');
      }

      if (!permittedTypes.includes(req.user.accountType)) {
        throw new ForbiddenError(
          `Forbidden: Access restricted to ${permittedTypes.join(', ')} accounts`
        );
      }

      next();
    } catch (err) {
      next(err);
    }
  };
};

/**
 * Ensures the authenticated account is in ACTIVE status.
 */
export const requireActiveAccount = (
  req: Request,
  _res: Response,
  next: NextFunction
): void => {
  try {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required to access this resource');
    }

    if (req.user.status !== ACCOUNT_STATUSES.ACTIVE) {
      throw new ForbiddenError(`Account is ${req.user.status.toLowerCase()}`);
    }

    next();
  } catch (err) {
    next(err);
  }
};

/**
 * Factory for creating verified business middleware with injectable fetcher.
 */
export const createRequireVerifiedBusiness = (
  fetcher: BusinessProfileFetcher = defaultBusinessFetcher
) => {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required to access this resource');
      }

      if (req.user.accountType !== ACCOUNT_TYPES.BUSINESS) {
        throw new ForbiddenError('Access restricted to business accounts');
      }

      if (req.user.status !== ACCOUNT_STATUSES.ACTIVE) {
        throw new ForbiddenError(`Account is ${req.user.status.toLowerCase()}`);
      }

      const profile = await fetcher(req.user.id);
      if (!profile) {
        throw new ForbiddenError('Business profile not found');
      }

      if (profile.verificationStatus !== VERIFICATION_STATUSES.VERIFIED) {
        throw new ForbiddenError(
          `Verified business account required. Current verification status: ${profile.verificationStatus}`
        );
      }

      req.businessProfile = profile;
      next();
    } catch (err) {
      next(err);
    }
  };
};

export const requireVerifiedBusiness = createRequireVerifiedBusiness();

/**
 * Factory for creating verified travel agency middleware checking authoritative BusinessProfile and Agency records.
 */
export const createRequireVerifiedAgency = (
  businessFetcher: BusinessProfileFetcher = defaultBusinessFetcher,
  agencyFetcher: AgencyFetcher = defaultAgencyFetcher
) => {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required to access this resource');
      }

      if (req.user.accountType !== ACCOUNT_TYPES.BUSINESS) {
        throw new ForbiddenError('Access restricted to business accounts');
      }

      if (req.user.status !== ACCOUNT_STATUSES.ACTIVE) {
        throw new ForbiddenError(`Account is ${req.user.status.toLowerCase()}`);
      }

      const businessProfile = req.businessProfile || (await businessFetcher(req.user.id));
      if (!businessProfile) {
        throw new ForbiddenError('Business profile not found');
      }

      if (businessProfile.businessType !== BUSINESS_TYPES.TRAVEL_AGENCY) {
        throw new ForbiddenError('Access restricted to TRAVEL_AGENCY business accounts');
      }

      if (businessProfile.verificationStatus !== VERIFICATION_STATUSES.VERIFIED) {
        throw new ForbiddenError(
          `Verified business account required. Current verification status: ${businessProfile.verificationStatus}`
        );
      }

      const agency = await agencyFetcher(req.user.id);
      if (!agency) {
        throw new ForbiddenError('Travel agency profile not found for this business account');
      }

      if (agency.verificationStatus !== VERIFICATION_STATUSES.VERIFIED) {
        throw new ForbiddenError(
          `Verified travel agency required. Current agency status: ${agency.verificationStatus}`
        );
      }

      req.businessProfile = businessProfile;
      req.agency = agency;
      next();
    } catch (err) {
      next(err);
    }
  };
};

export const requireVerifiedAgency = createRequireVerifiedAgency();

/**
 * Factory for creating verified accommodation business middleware checking authoritative BusinessProfile records.
 */
export const createRequireVerifiedAccommodationBusiness = (
  businessFetcher: BusinessProfileFetcher = defaultBusinessFetcher
) => {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required to access this resource');
      }

      if (req.user.accountType !== ACCOUNT_TYPES.BUSINESS) {
        throw new ForbiddenError('Access restricted to business accounts');
      }

      if (req.user.status !== ACCOUNT_STATUSES.ACTIVE) {
        throw new ForbiddenError(`Account is ${req.user.status.toLowerCase()}`);
      }

      const businessProfile = req.businessProfile || (await businessFetcher(req.user.id));
      if (!businessProfile) {
        throw new ForbiddenError('Business profile not found');
      }

      if (
        !(ELIGIBLE_PROPERTY_BUSINESS_TYPES as readonly string[]).includes(
          businessProfile.businessType
        )
      ) {
        throw new ForbiddenError(
          `Access restricted to eligible accommodation business types (${ELIGIBLE_PROPERTY_BUSINESS_TYPES.join(', ')})`
        );
      }

      if (businessProfile.verificationStatus !== VERIFICATION_STATUSES.VERIFIED) {
        throw new ForbiddenError(
          `Verified business account required. Current verification status: ${businessProfile.verificationStatus}`
        );
      }

      req.businessProfile = businessProfile;
      next();
    } catch (err) {
      next(err);
    }
  };
};

export const requireVerifiedAccommodationBusiness =
  createRequireVerifiedAccommodationBusiness();

/**
 * Factory for creating admin permission middleware with injectable fetcher.
 */
export const createRequirePermission = (
  permission: AdminPermission,
  fetcher: AdminProfileFetcher = defaultAdminFetcher
) => {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        throw new UnauthorizedError('Authentication required to access this resource');
      }

      if (req.user.accountType !== ACCOUNT_TYPES.ADMIN) {
        throw new ForbiddenError('Access restricted to administrator accounts');
      }

      if (req.user.status !== ACCOUNT_STATUSES.ACTIVE) {
        throw new ForbiddenError(`Account is ${req.user.status.toLowerCase()}`);
      }

      const profile = await fetcher(req.user.id);
      if (!profile) {
        throw new ForbiddenError('Administrator profile not found');
      }

      const hasDirectPermission = profile.permissions.includes(permission);
      const isSuperAdmin = profile.adminLevel === ADMIN_LEVELS.SUPER_ADMIN;

      if (!hasDirectPermission && !isSuperAdmin) {
        throw new ForbiddenError(
          `Forbidden: Insufficient administrative privileges. Missing permission: ${permission}`
        );
      }

      req.adminProfile = profile;
      next();
    } catch (err) {
      next(err);
    }
  };
};

export const requirePermission = (permission: AdminPermission) =>
  createRequirePermission(permission);
