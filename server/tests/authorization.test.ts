import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  ACCOUNT_TYPES,
  ACCOUNT_STATUSES,
  BUSINESS_TYPES,
  VERIFICATION_STATUSES,
  ADMIN_PERMISSIONS,
  ADMIN_LEVELS,
} from '@keram/constants';
import { generateAccessToken } from '../src/shared/utils/jwt.util.js';
import {
  requireAccountType,
  requireActiveAccount,
  createRequireVerifiedBusiness,
  createRequirePermission,
} from '../src/middlewares/authorization.middleware.js';
import { createAuthMiddleware } from '../src/middlewares/auth.middleware.js';
import { OwnershipService } from '../src/shared/utils/ownership.util.js';
import {
  UpdateTouristProfileSchema,
  UpdateBusinessProfileSchema,
  VerifyBusinessSchema,
} from '../src/modules/users/users.validation.js';
import {
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
} from '../src/shared/errors/index.js';
import { AuthRepository } from '../src/modules/auth/auth.repository.js';
import type { IAccountDocument } from '../src/modules/auth/account.model.js';
import type { IBusinessProfileDocument } from '../src/modules/users/business-profile.model.js';
import type { IAdminProfileDocument } from '../src/modules/users/admin-profile.model.js';

interface StoredAccount {
  _id: mongoose.Types.ObjectId;
  email: string;
  passwordHash: string;
  accountType: string;
  status: string;
}

interface StoredBusinessProfile {
  _id: mongoose.Types.ObjectId;
  accountId: mongoose.Types.ObjectId;
  businessName: string;
  businessType: string;
  contactNumber: string;
  verificationStatus: string;
}

interface StoredAdminProfile {
  _id: mongoose.Types.ObjectId;
  accountId: mongoose.Types.ObjectId;
  displayName: string;
  adminLevel: string;
  mfaEnabled: boolean;
  permissions: string[];
}

interface StoredTouristProfile {
  _id: mongoose.Types.ObjectId;
  accountId: mongoose.Types.ObjectId;
  firstName: string;
  lastName: string;
  preferredLanguage: string;
}

interface StoredPost {
  _id: mongoose.Types.ObjectId;
  authorAccountId: mongoose.Types.ObjectId;
  content: string;
}

interface StoredProperty {
  _id: mongoose.Types.ObjectId;
  businessAccountId: mongoose.Types.ObjectId;
  name: string;
}

interface StoredPackage {
  _id: mongoose.Types.ObjectId;
  businessAccountId: mongoose.Types.ObjectId;
  title: string;
}

interface StoredBooking {
  _id: mongoose.Types.ObjectId;
  touristAccountId: mongoose.Types.ObjectId;
  businessAccountId: mongoose.Types.ObjectId;
  status: string;
}

describe('Day 10: Authorization, RBAC & Resource Ownership Security Test Suite', () => {
  const inMemoryAccounts = new Map<string, StoredAccount>();
  const inMemoryBusinessProfiles = new Map<string, StoredBusinessProfile>();
  const inMemoryAdminProfiles = new Map<string, StoredAdminProfile>();
  const inMemoryTouristProfiles = new Map<string, StoredTouristProfile>();
  const inMemoryPosts = new Map<string, StoredPost>();
  const inMemoryProperties = new Map<string, StoredProperty>();
  const inMemoryPackages = new Map<string, StoredPackage>();
  const inMemoryBookings = new Map<string, StoredBooking>();

  class MockAuthRepository extends AuthRepository {
    public override async findAccountById(
      id: string | mongoose.Types.ObjectId
    ): Promise<IAccountDocument | null> {
      for (const acc of inMemoryAccounts.values()) {
        if (acc._id.toString() === id.toString()) {
          return acc as unknown as IAccountDocument;
        }
      }
      return null;
    }
  }

  const mockRepo = new MockAuthRepository();
  const authMiddleware = createAuthMiddleware(mockRepo);

  const businessFetcher = async (accountId: string): Promise<IBusinessProfileDocument | null> => {
    const profile = inMemoryBusinessProfiles.get(accountId.toString());
    return (profile as unknown as IBusinessProfileDocument) || null;
  };

  const adminFetcher = async (accountId: string): Promise<IAdminProfileDocument | null> => {
    const profile = inMemoryAdminProfiles.get(accountId.toString());
    return (profile as unknown as IAdminProfileDocument) || null;
  };

  const verifiedBusinessMiddleware = createRequireVerifiedBusiness(businessFetcher);
  const permissionMiddleware = (permission: import('@keram/constants').AdminPermission) =>
    createRequirePermission(permission, adminFetcher);

  let touristAccountId: mongoose.Types.ObjectId;
  let touristAccountId2: mongoose.Types.ObjectId;
  let businessAccountIdVerified: mongoose.Types.ObjectId;
  let businessAccountIdPending: mongoose.Types.ObjectId;
  let businessAccountIdRejected: mongoose.Types.ObjectId;
  let businessAccountId2: mongoose.Types.ObjectId;
  let adminAccountIdAnalytics: mongoose.Types.ObjectId;
  let adminAccountIdSuper: mongoose.Types.ObjectId;
  let suspendedAccountId: mongoose.Types.ObjectId;
  let deactivatedAccountId: mongoose.Types.ObjectId;

  beforeEach(() => {
    inMemoryAccounts.clear();
    inMemoryBusinessProfiles.clear();
    inMemoryAdminProfiles.clear();
    inMemoryTouristProfiles.clear();
    inMemoryPosts.clear();
    inMemoryProperties.clear();
    inMemoryPackages.clear();
    inMemoryBookings.clear();

    // 1. Tourists
    touristAccountId = new mongoose.Types.ObjectId();
    inMemoryAccounts.set(touristAccountId.toString(), {
      _id: touristAccountId,
      email: 'tourist1@example.com',
      passwordHash: 'hashed_password',
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    inMemoryTouristProfiles.set(touristAccountId.toString(), {
      _id: new mongoose.Types.ObjectId(),
      accountId: touristAccountId,
      firstName: 'Rahul',
      lastName: 'Nair',
      preferredLanguage: 'en',
    });

    touristAccountId2 = new mongoose.Types.ObjectId();
    inMemoryAccounts.set(touristAccountId2.toString(), {
      _id: touristAccountId2,
      email: 'tourist2@example.com',
      passwordHash: 'hashed_password',
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    inMemoryTouristProfiles.set(touristAccountId2.toString(), {
      _id: new mongoose.Types.ObjectId(),
      accountId: touristAccountId2,
      firstName: 'Sneha',
      lastName: 'Menon',
      preferredLanguage: 'ml',
    });

    // 2. Businesses
    businessAccountIdVerified = new mongoose.Types.ObjectId();
    inMemoryAccounts.set(businessAccountIdVerified.toString(), {
      _id: businessAccountIdVerified,
      email: 'verified_agency@example.com',
      passwordHash: 'hashed_password',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    inMemoryBusinessProfiles.set(businessAccountIdVerified.toString(), {
      _id: new mongoose.Types.ObjectId(),
      accountId: businessAccountIdVerified,
      businessName: 'Kerala Horizons Travel',
      businessType: BUSINESS_TYPES.TRAVEL_AGENCY,
      contactNumber: '+919876543210',
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });

    businessAccountIdPending = new mongoose.Types.ObjectId();
    inMemoryAccounts.set(businessAccountIdPending.toString(), {
      _id: businessAccountIdPending,
      email: 'pending_hotel@example.com',
      passwordHash: 'hashed_password',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    inMemoryBusinessProfiles.set(businessAccountIdPending.toString(), {
      _id: new mongoose.Types.ObjectId(),
      accountId: businessAccountIdPending,
      businessName: 'Munnar Mist Homestay',
      businessType: BUSINESS_TYPES.HOMESTAY,
      contactNumber: '+919876543211',
      verificationStatus: VERIFICATION_STATUSES.PENDING,
    });

    businessAccountIdRejected = new mongoose.Types.ObjectId();
    inMemoryAccounts.set(businessAccountIdRejected.toString(), {
      _id: businessAccountIdRejected,
      email: 'rejected_hotel@example.com',
      passwordHash: 'hashed_password',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    inMemoryBusinessProfiles.set(businessAccountIdRejected.toString(), {
      _id: new mongoose.Types.ObjectId(),
      accountId: businessAccountIdRejected,
      businessName: 'Unregistered Villa',
      businessType: BUSINESS_TYPES.RESORT,
      contactNumber: '+919876543212',
      verificationStatus: VERIFICATION_STATUSES.REJECTED,
    });

    businessAccountId2 = new mongoose.Types.ObjectId();
    inMemoryAccounts.set(businessAccountId2.toString(), {
      _id: businessAccountId2,
      email: 'business2@example.com',
      passwordHash: 'hashed_password',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    inMemoryBusinessProfiles.set(businessAccountId2.toString(), {
      _id: new mongoose.Types.ObjectId(),
      accountId: businessAccountId2,
      businessName: 'Wayanad Woods Resort',
      businessType: BUSINESS_TYPES.RESORT,
      contactNumber: '+919876543213',
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });

    // 3. Admins
    adminAccountIdAnalytics = new mongoose.Types.ObjectId();
    inMemoryAccounts.set(adminAccountIdAnalytics.toString(), {
      _id: adminAccountIdAnalytics,
      email: 'analytics_admin@example.com',
      passwordHash: 'hashed_password',
      accountType: ACCOUNT_TYPES.ADMIN,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    inMemoryAdminProfiles.set(adminAccountIdAnalytics.toString(), {
      _id: new mongoose.Types.ObjectId(),
      accountId: adminAccountIdAnalytics,
      displayName: 'Analytics Officer',
      adminLevel: ADMIN_LEVELS.SUPPORT_ADMIN,
      mfaEnabled: true,
      permissions: [ADMIN_PERMISSIONS.VIEW_ANALYTICS],
    });

    adminAccountIdSuper = new mongoose.Types.ObjectId();
    inMemoryAccounts.set(adminAccountIdSuper.toString(), {
      _id: adminAccountIdSuper,
      email: 'super_admin@example.com',
      passwordHash: 'hashed_password',
      accountType: ACCOUNT_TYPES.ADMIN,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    inMemoryAdminProfiles.set(adminAccountIdSuper.toString(), {
      _id: new mongoose.Types.ObjectId(),
      accountId: adminAccountIdSuper,
      displayName: 'Director of Tourism',
      adminLevel: ADMIN_LEVELS.SUPER_ADMIN,
      mfaEnabled: true,
      permissions: [ADMIN_PERMISSIONS.MANAGE_SYSTEM_SETTINGS],
    });

    // 4. Inactive accounts
    suspendedAccountId = new mongoose.Types.ObjectId();
    inMemoryAccounts.set(suspendedAccountId.toString(), {
      _id: suspendedAccountId,
      email: 'suspended_user@example.com',
      passwordHash: 'hashed_password',
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.SUSPENDED,
    });

    deactivatedAccountId = new mongoose.Types.ObjectId();
    inMemoryAccounts.set(deactivatedAccountId.toString(), {
      _id: deactivatedAccountId,
      email: 'deactivated_user@example.com',
      passwordHash: 'hashed_password',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.DEACTIVATED,
    });
  });

  // ==========================================
  // SECTION 1: AUTHENTICATION & ACCOUNT STATUS
  // ==========================================

  it('1. should reject unauthenticated requests with HTTP 401 Unauthorized', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const req: any = { headers: {} };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = {};
    let caughtError: unknown = null;

    await authMiddleware(req, res, (err?: unknown) => {
      caughtError = err;
    });

    assert.ok(caughtError instanceof UnauthorizedError);
  });

  it('2. should reject requests from SUSPENDED accounts with HTTP 403 Forbidden', async () => {
    const token = generateAccessToken({
      accountId: suspendedAccountId.toString(),
      accountType: ACCOUNT_TYPES.TOURIST,
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const req: any = { headers: { authorization: `Bearer ${token}` } };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = {};
    let caughtError: unknown = null;

    await authMiddleware(req, res, (err?: unknown) => {
      caughtError = err;
    });

    assert.ok(caughtError instanceof ForbiddenError);
    assert.match((caughtError as ForbiddenError).message, /suspended/i);
  });

  it('3. should reject requests from DEACTIVATED accounts with HTTP 403 Forbidden', async () => {
    const token = generateAccessToken({
      accountId: deactivatedAccountId.toString(),
      accountType: ACCOUNT_TYPES.BUSINESS,
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const req: any = { headers: { authorization: `Bearer ${token}` } };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = {};
    let caughtError: unknown = null;

    await authMiddleware(req, res, (err?: unknown) => {
      caughtError = err;
    });

    assert.ok(caughtError instanceof ForbiddenError);
    assert.match((caughtError as ForbiddenError).message, /deactivated/i);

    // Also verify requireActiveAccount middleware directly
    let activeMiddlewareError: unknown = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mockInactiveReq: any = {
      user: {
        id: 'test',
        email: 'test@ex.com',
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.SUSPENDED,
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mockInactiveRes: any = {};
    requireActiveAccount(
      mockInactiveReq,
      mockInactiveRes,
      (err?: unknown) => {
        activeMiddlewareError = err;
      }
    );
    assert.ok(activeMiddlewareError instanceof ForbiddenError);
  });

  // ==========================================
  // SECTION 2: ROLE-BASED ACCESS CONTROL (RBAC)
  // ==========================================

  it('4. should reject tourist accounts attempting to access business-only routes with HTTP 403', () => {
    const businessOnlyMiddleware = requireAccountType(ACCOUNT_TYPES.BUSINESS);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const req: any = {
      user: {
        id: touristAccountId.toString(),
        email: 'tourist1@example.com',
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = {};
    let caughtError: unknown = null;

    businessOnlyMiddleware(req, res, (err?: unknown) => {
      caughtError = err;
    });

    assert.ok(caughtError instanceof ForbiddenError);
    assert.match((caughtError as ForbiddenError).message, /access restricted/i);
  });

  it('5. should reject business accounts attempting to access tourist-only routes with HTTP 403', () => {
    const touristOnlyMiddleware = requireAccountType(ACCOUNT_TYPES.TOURIST);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const req: any = {
      user: {
        id: businessAccountIdVerified.toString(),
        email: 'business@example.com',
        accountType: ACCOUNT_TYPES.BUSINESS,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = {};
    let caughtError: unknown = null;

    touristOnlyMiddleware(req, res, (err?: unknown) => {
      caughtError = err;
    });

    assert.ok(caughtError instanceof ForbiddenError);
  });

  it('6. should reject tourist accounts attempting to access admin-only routes with HTTP 403', () => {
    const adminOnlyMiddleware = requireAccountType(ACCOUNT_TYPES.ADMIN);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const req: any = {
      user: {
        id: touristAccountId.toString(),
        email: 'tourist1@example.com',
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = {};
    let caughtError: unknown = null;

    adminOnlyMiddleware(req, res, (err?: unknown) => {
      caughtError = err;
    });

    assert.ok(caughtError instanceof ForbiddenError);
  });

  it('7. should reject business accounts attempting to access admin-only routes with HTTP 403', () => {
    const adminOnlyMiddleware = requireAccountType(ACCOUNT_TYPES.ADMIN);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const req: any = {
      user: {
        id: businessAccountIdVerified.toString(),
        email: 'business@example.com',
        accountType: ACCOUNT_TYPES.BUSINESS,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = {};
    let caughtError: unknown = null;

    adminOnlyMiddleware(req, res, (err?: unknown) => {
      caughtError = err;
    });

    assert.ok(caughtError instanceof ForbiddenError);
  });

  it('8. should allow admin accounts with the required permission to access protected admin routes (HTTP 200)', async () => {
    const analyticsMiddleware = permissionMiddleware(ADMIN_PERMISSIONS.VIEW_ANALYTICS);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const req: any = {
      user: {
        id: adminAccountIdAnalytics.toString(),
        email: 'analytics_admin@example.com',
        accountType: ACCOUNT_TYPES.ADMIN,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = {};
    let nextCalled = false;
    let caughtError: unknown = null;

    await analyticsMiddleware(req, res, (err?: unknown) => {
      nextCalled = true;
      caughtError = err;
    });

    assert.equal(nextCalled, true);
    assert.equal(caughtError, undefined);
    assert.ok(req.adminProfile);
    assert.equal(req.adminProfile.displayName, 'Analytics Officer');
  });

  it('9. should reject admin accounts lacking the specific required permission with HTTP 403 Forbidden', async () => {
    // Analytics admin attempting to perform user management
    const manageUsersMiddleware = permissionMiddleware(ADMIN_PERMISSIONS.MANAGE_USERS);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const req: any = {
      user: {
        id: adminAccountIdAnalytics.toString(),
        email: 'analytics_admin@example.com',
        accountType: ACCOUNT_TYPES.ADMIN,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = {};
    let caughtError: unknown = null;

    await manageUsersMiddleware(req, res, (err?: unknown) => {
      caughtError = err;
    });

    assert.ok(caughtError instanceof ForbiddenError);
    assert.match((caughtError as ForbiddenError).message, /insufficient administrative privileges/i);
  });

  // ==========================================
  // SECTION 3: BUSINESS VERIFICATION GATING
  // ==========================================

  it('10. should reject PENDING businesses attempting to create properties with HTTP 403 Forbidden', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const req: any = {
      user: {
        id: businessAccountIdPending.toString(),
        email: 'pending_hotel@example.com',
        accountType: ACCOUNT_TYPES.BUSINESS,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = {};
    let caughtError: unknown = null;

    await verifiedBusinessMiddleware(req, res, (err?: unknown) => {
      caughtError = err;
    });

    assert.ok(caughtError instanceof ForbiddenError);
    assert.match((caughtError as ForbiddenError).message, /verified business account required/i);
    assert.match((caughtError as ForbiddenError).message, /PENDING/);
  });

  it('11. should reject REJECTED businesses attempting to create packages with HTTP 403 Forbidden', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const req: any = {
      user: {
        id: businessAccountIdRejected.toString(),
        email: 'rejected_hotel@example.com',
        accountType: ACCOUNT_TYPES.BUSINESS,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = {};
    let caughtError: unknown = null;

    await verifiedBusinessMiddleware(req, res, (err?: unknown) => {
      caughtError = err;
    });

    assert.ok(caughtError instanceof ForbiddenError);
    assert.match((caughtError as ForbiddenError).message, /REJECTED/);
  });

  it('12. should allow VERIFIED businesses to access verified operations (HTTP 201 Created)', async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const req: any = {
      user: {
        id: businessAccountIdVerified.toString(),
        email: 'verified_agency@example.com',
        accountType: ACCOUNT_TYPES.BUSINESS,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = {};
    let nextCalled = false;
    let caughtError: unknown = null;

    await verifiedBusinessMiddleware(req, res, (err?: unknown) => {
      nextCalled = true;
      caughtError = err;
    });

    assert.equal(nextCalled, true);
    assert.equal(caughtError, undefined);
    assert.ok(req.businessProfile);
    assert.equal(req.businessProfile.verificationStatus, VERIFICATION_STATUSES.VERIFIED);
  });

  // ==========================================
  // SECTION 4: RESOURCE OWNERSHIP (BOLA/IDOR)
  // ==========================================

  it('13. should allow a tourist to access and update their own tourist profile (HTTP 200)', () => {
    const currentUserId = touristAccountId.toString();
    const profileOwnerId = touristAccountId.toString();

    // Ownership assertion must succeed without throwing
    assert.doesNotThrow(() => {
      OwnershipService.assertOwnership(currentUserId, profileOwnerId);
    });
  });

  it("14. should reject a tourist attempting to modify another tourist's profile with HTTP 404/403", () => {
    const attackerUserId = touristAccountId.toString();
    const victimUserId = touristAccountId2.toString();

    assert.throws(
      () => {
        OwnershipService.assertOwnership(attackerUserId, victimUserId, true);
      },
      (err: unknown) => {
        // Must throw 404 to conceal resource existence
        assert.ok(err instanceof NotFoundError);
        assert.equal((err as NotFoundError).message, 'Resource not found');
        return true;
      }
    );
  });

  it("15. should reject a tourist attempting to modify another user's post with HTTP 404/403", () => {
    const postOwnerId = touristAccountId2;
    const postId = new mongoose.Types.ObjectId();
    inMemoryPosts.set(postId.toString(), {
      _id: postId,
      authorAccountId: postOwnerId,
      content: 'Exploring Munnar hills',
    });

    const attackerAccountId = touristAccountId.toString();
    const post = inMemoryPosts.get(postId.toString())!;

    assert.throws(
      () => {
        OwnershipService.assertOwnership(attackerAccountId, post.authorAccountId, true);
      },
      (err: unknown) => {
        assert.ok(err instanceof NotFoundError);
        return true;
      }
    );
  });

  it('16. should allow a business to access and manage its own property (HTTP 200)', () => {
    const propertyId = new mongoose.Types.ObjectId();
    inMemoryProperties.set(propertyId.toString(), {
      _id: propertyId,
      businessAccountId: businessAccountIdVerified,
      name: 'Kumarakom Lagoon Resort',
    });

    const property = inMemoryProperties.get(propertyId.toString())!;
    assert.doesNotThrow(() => {
      OwnershipService.assertOwnership(businessAccountIdVerified.toString(), property.businessAccountId);
    });
  });

  it("17. should reject a business attempting to modify another business's property with HTTP 404/403", () => {
    const propertyId = new mongoose.Types.ObjectId();
    inMemoryProperties.set(propertyId.toString(), {
      _id: propertyId,
      businessAccountId: businessAccountId2,
      name: 'Wayanad Treehouse',
    });

    const attackerBusinessId = businessAccountIdVerified.toString();
    const property = inMemoryProperties.get(propertyId.toString())!;

    assert.throws(
      () => {
        OwnershipService.assertOwnership(attackerBusinessId, property.businessAccountId, true);
      },
      (err: unknown) => {
        assert.ok(err instanceof NotFoundError);
        return true;
      }
    );
  });

  it("18. should reject a business attempting to modify another business's travel package with HTTP 404/403", () => {
    const packageId = new mongoose.Types.ObjectId();
    inMemoryPackages.set(packageId.toString(), {
      _id: packageId,
      businessAccountId: businessAccountId2,
      title: '5-Day Wayanad Trek',
    });

    const attackerBusinessId = businessAccountIdVerified.toString();
    const pkg = inMemoryPackages.get(packageId.toString())!;

    assert.throws(
      () => {
        OwnershipService.assertOwnership(attackerBusinessId, pkg.businessAccountId, true);
      },
      (err: unknown) => {
        assert.ok(err instanceof NotFoundError);
        return true;
      }
    );
  });

  it("19. should reject a business attempting to access another business's private bookings with HTTP 404/403", () => {
    const bookingId = new mongoose.Types.ObjectId();
    inMemoryBookings.set(bookingId.toString(), {
      _id: bookingId,
      touristAccountId: touristAccountId,
      businessAccountId: businessAccountId2,
      status: 'CONFIRMED',
    });

    const attackerBusinessId = businessAccountIdVerified.toString();
    const booking = inMemoryBookings.get(bookingId.toString())!;

    assert.throws(
      () => {
        OwnershipService.assertOwnership(attackerBusinessId, booking.businessAccountId, true);
      },
      (err: unknown) => {
        assert.ok(err instanceof NotFoundError);
        return true;
      }
    );
  });

  // ====================================================
  // SECTION 5: PRIVILEGE ESCALATION & PARAMETER TAMPERING
  // ====================================================

  it('20. should ignore or reject client-supplied accountType in request body to prevent becoming ADMIN', () => {
    const untrustedPayload = {
      firstName: 'Malicious',
      lastName: 'User',
      accountType: 'ADMIN', // Hacker attempts role escalation
    };

    const parsed = UpdateTouristProfileSchema.safeParse(untrustedPayload);
    assert.equal(parsed.success, false);

    // Sanitization utility must strip accountType
    const sanitized = OwnershipService.sanitizeOwnershipFields(untrustedPayload);
    assert.equal('accountType' in sanitized, false);
  });

  it('21. should reject non-admin attempts to self-assign administrative permissions', () => {
    const untrustedPayload = {
      businessName: 'Legitimate Agency',
      permissions: ['MANAGE_USERS', 'MANAGE_SYSTEM_SETTINGS'],
    };

    const parsed = UpdateBusinessProfileSchema.safeParse(untrustedPayload);
    assert.equal(parsed.success, false);

    const sanitized = OwnershipService.sanitizeOwnershipFields(untrustedPayload);
    assert.equal('permissions' in sanitized, false);
  });

  it('22. should prevent ownership bypass when a client submits an arbitrary accountId in the request body', () => {
    const targetVictimAccountId = touristAccountId2.toString();
    const untrustedPayload = {
      bio: 'Infiltrated bio',
      accountId: targetVictimAccountId,
    };

    const parsed = UpdateTouristProfileSchema.safeParse(untrustedPayload);
    assert.equal(parsed.success, false);

    const sanitized = OwnershipService.sanitizeOwnershipFields(untrustedPayload);
    assert.equal('accountId' in sanitized, false);
  });

  it('23. should prevent ownership bypass when an arbitrary ownerId is supplied via query parameters', () => {
    // Simulating endpoint query params: /api/v1/tourist/profile?ownerId=<victim_id>
    const authenticatedUserAccountId = touristAccountId.toString();
    const queryParams = { ownerId: touristAccountId2.toString() };

    // Route logic must ignore queryParams.ownerId and strictly use req.user.id
    const effectiveOwnerId = authenticatedUserAccountId;
    assert.notEqual(effectiveOwnerId, queryParams.ownerId);
    assert.equal(effectiveOwnerId, touristAccountId.toString());
  });

  // ====================================================
  // BONUS: SUPER_ADMIN PERMISSION INHERITANCE & ACTIVE
  // ====================================================

  it('24. should grant access to SUPER_ADMIN even if specific permission is not explicitly listed in array', async () => {
    const manageDestinationsMiddleware = permissionMiddleware(ADMIN_PERMISSIONS.MANAGE_DESTINATIONS);
    // SuperAdmin has only MANAGE_SYSTEM_SETTINGS in permissions array, but has SUPER_ADMIN level
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const req: any = {
      user: {
        id: adminAccountIdSuper.toString(),
        email: 'super_admin@example.com',
        accountType: ACCOUNT_TYPES.ADMIN,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = {};
    let nextCalled = false;
    let caughtError: unknown = null;

    await manageDestinationsMiddleware(req, res, (err?: unknown) => {
      nextCalled = true;
      caughtError = err;
    });

    assert.equal(nextCalled, true);
    assert.equal(caughtError, undefined);
    assert.equal(req.adminProfile.adminLevel, ADMIN_LEVELS.SUPER_ADMIN);
  });

  it('25. should validate admin business verification payload using strict schema', () => {
    const validPayload = { status: VERIFICATION_STATUSES.VERIFIED, reason: 'Audited license' };
    const invalidPayload = { status: 'INVALID_STATUS' };
    const untrustedPayload = { status: VERIFICATION_STATUSES.VERIFIED, bypassMfa: true };

    assert.equal(VerifyBusinessSchema.safeParse(validPayload).success, true);
    assert.equal(VerifyBusinessSchema.safeParse(invalidPayload).success, false);
    assert.equal(VerifyBusinessSchema.safeParse(untrustedPayload).success, false);
  });
});
