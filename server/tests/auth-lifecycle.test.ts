import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { AuthController } from '../src/modules/auth/auth.controller.js';
import { AuthRepository } from '../src/modules/auth/auth.repository.js';
import { createAuthMiddleware } from '../src/middlewares/auth.middleware.js';
import {
  LoginSchema,
  RefreshSessionSchema,
} from '../src/modules/auth/auth.validation.js';
import { hashPassword } from '../src/shared/utils/password.util.js';
import {
  generateAccessToken,
  verifyAccessToken,
  hashRefreshToken,
} from '../src/shared/utils/jwt.util.js';
import {
  ACCOUNT_TYPES,
  ACCOUNT_STATUSES,
  BUSINESS_TYPES,
  VERIFICATION_STATUSES,
  ADMIN_LEVELS,
  ADMIN_PERMISSIONS,
} from '@keram/constants';
import type { IAccountDocument } from '../src/modules/auth/account.model.js';
import type { ISessionDocument } from '../src/modules/auth/session.model.js';
import type { ITouristProfileDocument } from '../src/modules/users/tourist-profile.model.js';
import type { IBusinessProfileDocument } from '../src/modules/users/business-profile.model.js';
import type { IAdminProfileDocument } from '../src/modules/users/admin-profile.model.js';
import type { IDeviceInformation } from '@keram/shared-types';
import { UnauthorizedError, ForbiddenError } from '../src/shared/errors/index.js';

interface StoredAccount {
  _id: mongoose.Types.ObjectId;
  email: string;
  passwordHash: string;
  accountType: string;
  status: string;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

interface StoredSession {
  _id: mongoose.Types.ObjectId;
  accountId: mongoose.Types.ObjectId;
  familyId: string;
  refreshTokenHash: string;
  replacedByHash?: string | null;
  deviceInformation: IDeviceInformation;
  expiresAt: Date;
  revokedAt: Date | null;
  revocationReason?: string | null;
  familyRevokedReason?: string | null;
  lastUsedAt: Date;
  createdAt: Date;
  updatedAt: Date;
  isRevoked(): boolean;
}

interface StoredTouristProfile {
  _id: mongoose.Types.ObjectId;
  accountId: mongoose.Types.ObjectId;
  firstName: string;
  lastName: string;
  preferredLanguage: string;
  createdAt: Date;
  updatedAt: Date;
}

interface StoredBusinessProfile {
  _id: mongoose.Types.ObjectId;
  accountId: mongoose.Types.ObjectId;
  businessName: string;
  businessType: string;
  contactNumber: string;
  verificationStatus: string;
  createdAt: Date;
  updatedAt: Date;
}

interface StoredAdminProfile {
  _id: mongoose.Types.ObjectId;
  accountId: mongoose.Types.ObjectId;
  displayName: string;
  adminLevel: string;
  mfaEnabled: boolean;
  permissions: string[];
  createdAt: Date;
  updatedAt: Date;
}

describe('Day 09: Complete Authentication Lifecycle Test Suite', () => {
  const inMemoryAccounts = new Map<string, StoredAccount>();
  const inMemorySessions = new Map<string, StoredSession>();
  const inMemoryTouristProfiles = new Map<string, StoredTouristProfile>();
  const inMemoryBusinessProfiles = new Map<string, StoredBusinessProfile>();
  const inMemoryAdminProfiles = new Map<string, StoredAdminProfile>();

  class MockAuthRepository extends AuthRepository {
    public override async findAccountByEmailWithPassword(
      email: string
    ): Promise<IAccountDocument | null> {
      const acc = inMemoryAccounts.get(email.trim().toLowerCase());
      return (acc as unknown as IAccountDocument) || null;
    }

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

    public override async updateLastLogin(
      id: string | mongoose.Types.ObjectId
    ): Promise<void> {
      for (const acc of inMemoryAccounts.values()) {
        if (acc._id.toString() === id.toString()) {
          acc.lastLoginAt = new Date();
        }
      }
    }

    public override async createSession(data: {
      accountId: mongoose.Types.ObjectId;
      familyId: string;
      refreshTokenHash: string;
      deviceInformation: IDeviceInformation;
      expiresAt: Date;
    }): Promise<ISessionDocument> {
      const id = new mongoose.Types.ObjectId();
      const sessionDoc: StoredSession = {
        _id: id,
        accountId: data.accountId,
        familyId: data.familyId,
        refreshTokenHash: data.refreshTokenHash,
        replacedByHash: null,
        deviceInformation: data.deviceInformation,
        expiresAt: data.expiresAt,
        revokedAt: null,
        revocationReason: null,
        lastUsedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        isRevoked() {
          if (this.revokedAt !== null) return true;
          if (this.expiresAt && this.expiresAt.getTime() <= Date.now()) return true;
          return false;
        },
      };
      inMemorySessions.set(data.refreshTokenHash, sessionDoc);
      return sessionDoc as unknown as ISessionDocument;
    }

    public override async findSessionByHash(
      refreshTokenHash: string
    ): Promise<ISessionDocument | null> {
      const session = inMemorySessions.get(refreshTokenHash);
      return (session as unknown as ISessionDocument) || null;
    }

    public override async markSessionRotated(
      sessionId: string | mongoose.Types.ObjectId,
      currentHash: string,
      newHash: string
    ): Promise<ISessionDocument | null> {
      const session = inMemorySessions.get(currentHash);
      if (!session || session._id.toString() !== sessionId.toString() || session.revokedAt !== null) {
        return null;
      }
      session.revokedAt = new Date();
      session.replacedByHash = newHash;
      session.revocationReason = 'ROTATED';
      session.lastUsedAt = new Date();
      return session as unknown as ISessionDocument;
    }

    public override async revokeSessionFamily(
      familyId: string,
      reason: string
    ): Promise<void> {
      for (const session of inMemorySessions.values()) {
        if (session.familyId === familyId) {
          session.familyRevokedReason = reason;
          if (session.revokedAt === null) {
            session.revokedAt = new Date();
            session.revocationReason = reason;
          }
        }
      }
    }

    public override async isSessionFamilyRevoked(familyId: string): Promise<boolean> {
      for (const session of inMemorySessions.values()) {
        if (session.familyId === familyId && Boolean(session.familyRevokedReason)) {
          return true;
        }
      }
      return false;
    }

    public override async revokeSessionByHash(
      refreshTokenHash: string,
      reason: string
    ): Promise<boolean> {
      const session = inMemorySessions.get(refreshTokenHash);
      if (session && session.revokedAt === null) {
        session.revokedAt = new Date();
        session.revocationReason = reason;
        return true;
      }
      return false;
    }

    public override async revokeAllSessionsForAccount(
      accountId: string | mongoose.Types.ObjectId,
      reason: string
    ): Promise<void> {
      for (const session of inMemorySessions.values()) {
        if (session.accountId.toString() === accountId.toString() && session.revokedAt === null) {
          session.revokedAt = new Date();
          session.revocationReason = reason;
        }
      }
    }

    public override async findProfileForAccount(
      accountId: string | mongoose.Types.ObjectId,
      accountType: string
    ): Promise<
      | ITouristProfileDocument
      | IBusinessProfileDocument
      | IAdminProfileDocument
      | null
    > {
      const idStr = accountId.toString();
      if (accountType === ACCOUNT_TYPES.TOURIST) {
        return (inMemoryTouristProfiles.get(idStr) as unknown as ITouristProfileDocument) || null;
      }
      if (accountType === ACCOUNT_TYPES.BUSINESS) {
        return (inMemoryBusinessProfiles.get(idStr) as unknown as IBusinessProfileDocument) || null;
      }
      if (accountType === ACCOUNT_TYPES.ADMIN) {
        return (inMemoryAdminProfiles.get(idStr) as unknown as IAdminProfileDocument) || null;
      }
      return null;
    }
  }

  const mockRepo = new MockAuthRepository();
  const authService = new AuthService(mockRepo);
  const authController = new AuthController(authService);
  const authMiddleware = createAuthMiddleware(mockRepo);

  const defaultPassword = 'StrongPassword123!';
  let touristAccountId: mongoose.Types.ObjectId;
  let businessAccountId: mongoose.Types.ObjectId;
  let adminAccountId: mongoose.Types.ObjectId;
  let suspendedAccountId: mongoose.Types.ObjectId;
  let deactivatedAccountId: mongoose.Types.ObjectId;

  beforeEach(async () => {
    inMemoryAccounts.clear();
    inMemorySessions.clear();
    inMemoryTouristProfiles.clear();
    inMemoryBusinessProfiles.clear();
    inMemoryAdminProfiles.clear();

    const hashedPassword = await hashPassword(defaultPassword);

    // 1. Tourist Account & Profile
    touristAccountId = new mongoose.Types.ObjectId();
    inMemoryAccounts.set('tourist@example.com', {
      _id: touristAccountId,
      email: 'tourist@example.com',
      passwordHash: hashedPassword,
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    inMemoryTouristProfiles.set(touristAccountId.toString(), {
      _id: new mongoose.Types.ObjectId(),
      accountId: touristAccountId,
      firstName: 'Anoop',
      lastName: 'Kumar',
      preferredLanguage: 'en',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // 2. Business Account & Profile
    businessAccountId = new mongoose.Types.ObjectId();
    inMemoryAccounts.set('business@example.com', {
      _id: businessAccountId,
      email: 'business@example.com',
      passwordHash: hashedPassword,
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    inMemoryBusinessProfiles.set(businessAccountId.toString(), {
      _id: new mongoose.Types.ObjectId(),
      accountId: businessAccountId,
      businessName: 'Kerala Backwaters Travel',
      businessType: BUSINESS_TYPES.TRAVEL_AGENCY,
      contactNumber: '+919876543210',
      verificationStatus: VERIFICATION_STATUSES.PENDING,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // 3. Admin Account & Profile
    adminAccountId = new mongoose.Types.ObjectId();
    inMemoryAccounts.set('admin@example.com', {
      _id: adminAccountId,
      email: 'admin@example.com',
      passwordHash: hashedPassword,
      accountType: ACCOUNT_TYPES.ADMIN,
      status: ACCOUNT_STATUSES.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    inMemoryAdminProfiles.set(adminAccountId.toString(), {
      _id: new mongoose.Types.ObjectId(),
      accountId: adminAccountId,
      displayName: 'System SuperAdmin',
      adminLevel: ADMIN_LEVELS.SUPER_ADMIN,
      mfaEnabled: true,
      permissions: [ADMIN_PERMISSIONS.MANAGE_SYSTEM, ADMIN_PERMISSIONS.MANAGE_USERS],
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // 4. Suspended Account
    suspendedAccountId = new mongoose.Types.ObjectId();
    inMemoryAccounts.set('suspended@example.com', {
      _id: suspendedAccountId,
      email: 'suspended@example.com',
      passwordHash: hashedPassword,
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.SUSPENDED,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // 5. Deactivated Account
    deactivatedAccountId = new mongoose.Types.ObjectId();
    inMemoryAccounts.set('deactivated@example.com', {
      _id: deactivatedAccountId,
      email: 'deactivated@example.com',
      passwordHash: hashedPassword,
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.DEACTIVATED,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  // Test 1: Tourist Login
  it('1. should login successfully with valid tourist credentials and return tokens, user, and tourist profile', async () => {
    const result = await authService.login(
      { email: 'tourist@example.com', password: defaultPassword },
      { userAgent: 'Mozilla/5.0', ipAddress: '127.0.0.1' }
    );

    assert.ok(result.tokens.accessToken);
    assert.ok(result.tokens.refreshToken);
    assert.equal(result.tokens.expiresIn, 900);
    assert.equal(result.account.email, 'tourist@example.com');
    assert.equal(result.account.accountType, ACCOUNT_TYPES.TOURIST);
    assert.ok(result.profile);
    assert.equal('firstName' in result.profile && result.profile.firstName, 'Anoop');
    assert.equal('lastName' in result.profile && result.profile.lastName, 'Kumar');

    // Verify token validity
    const decoded = verifyAccessToken(result.tokens.accessToken);
    assert.equal(decoded.sub, touristAccountId.toString());
    assert.equal(decoded.accountType, ACCOUNT_TYPES.TOURIST);
  });

  // Test 2: Business Login
  it('2. should login successfully with valid business credentials and return tokens, user, and business profile', async () => {
    const result = await authService.login(
      { email: 'business@example.com', password: defaultPassword },
      { userAgent: 'Mozilla/5.0', ipAddress: '127.0.0.1' }
    );

    assert.ok(result.tokens.accessToken);
    assert.ok(result.tokens.refreshToken);
    assert.equal(result.account.email, 'business@example.com');
    assert.equal(result.account.accountType, ACCOUNT_TYPES.BUSINESS);
    assert.ok(result.profile);
    assert.equal('businessName' in result.profile && result.profile.businessName, 'Kerala Backwaters Travel');
    assert.equal('businessType' in result.profile && result.profile.businessType, BUSINESS_TYPES.TRAVEL_AGENCY);
  });

  // Test 3: Admin Login
  it('3. should login successfully with valid admin credentials and return tokens, user, and admin profile', async () => {
    const result = await authService.login(
      { email: 'admin@example.com', password: defaultPassword },
      { userAgent: 'Mozilla/5.0', ipAddress: '127.0.0.1' }
    );

    assert.ok(result.tokens.accessToken);
    assert.equal(result.account.accountType, ACCOUNT_TYPES.ADMIN);
    assert.ok(result.profile);
    assert.equal('displayName' in result.profile && result.profile.displayName, 'System SuperAdmin');
    assert.equal('adminLevel' in result.profile && result.profile.adminLevel, ADMIN_LEVELS.SUPER_ADMIN);
  });

  // Test 4: Incorrect Password
  it('4. should reject login with HTTP 401 when password does not match (generic message)', async () => {
    await assert.rejects(
      async () => {
        await authService.login(
          { email: 'tourist@example.com', password: 'WrongPassword999!' },
          { userAgent: 'Mozilla/5.0', ipAddress: '127.0.0.1' }
        );
      },
      (err: unknown) => {
        assert.ok(err instanceof UnauthorizedError);
        assert.equal(err.message, 'Invalid email or password');
        return true;
      }
    );
  });

  // Test 5: Non-existent Email (No Enumeration)
  it('5. should reject login with HTTP 401 when email does not exist (generic message, preventing account enumeration)', async () => {
    await assert.rejects(
      async () => {
        await authService.login(
          { email: 'nonexistent@example.com', password: defaultPassword },
          { userAgent: 'Mozilla/5.0', ipAddress: '127.0.0.1' }
        );
      },
      (err: unknown) => {
        assert.ok(err instanceof UnauthorizedError);
        assert.equal(err.message, 'Invalid email or password');
        return true;
      }
    );
  });

  // Test 6: Suspended Account
  it('6. should reject login with HTTP 403 when account is SUSPENDED', async () => {
    await assert.rejects(
      async () => {
        await authService.login(
          { email: 'suspended@example.com', password: defaultPassword },
          { userAgent: 'Mozilla/5.0', ipAddress: '127.0.0.1' }
        );
      },
      (err: unknown) => {
        assert.ok(err instanceof ForbiddenError);
        assert.match(err.message, /suspended/i);
        return true;
      }
    );
  });

  // Test 7: Deactivated Account
  it('7. should reject login with HTTP 403 when account is DEACTIVATED', async () => {
    await assert.rejects(
      async () => {
        await authService.login(
          { email: 'deactivated@example.com', password: defaultPassword },
          { userAgent: 'Mozilla/5.0', ipAddress: '127.0.0.1' }
        );
      },
      (err: unknown) => {
        assert.ok(err instanceof ForbiddenError);
        assert.match(err.message, /deactivated/i);
        return true;
      }
    );
  });

  // Test 8: Login Input Validation (Invalid Email)
  it('8. should reject login with validation error when email format is invalid', () => {
    const invalidInputs = [
      { email: 'notanemail', password: defaultPassword },
      { email: '@nodomain.com', password: defaultPassword },
      { email: '', password: defaultPassword },
      { email: 'test@example.com', password: '' },
    ];

    for (const input of invalidInputs) {
      const parsed = LoginSchema.safeParse(input);
      assert.equal(parsed.success, false);
    }
  });

  // Test 9: Strict Schema (Reject Unexpected Fields)
  it('9. should reject login with validation error when unexpected client fields (e.g. accountType, permissions) are passed', () => {
    const untrustedPayload = {
      email: 'tourist@example.com',
      password: defaultPassword,
      accountType: 'ADMIN',
      permissions: ['ALL'],
    };

    const parsed = LoginSchema.safeParse(untrustedPayload);
    assert.equal(parsed.success, false);

    // Verify RefreshSessionSchema rejects unexpected fields
    const untrustedRefresh = RefreshSessionSchema.safeParse({
      refreshToken: 'sample-token',
      extraField: 'hacker',
    });
    assert.equal(untrustedRefresh.success, false);

    const validRefresh = RefreshSessionSchema.safeParse({
      refreshToken: 'sample-token',
    });
    assert.equal(validRefresh.success, true);
  });

  // Test 10: Refresh Session
  it('10. should refresh session with valid refresh token, returning new access token and rotated refresh token', async () => {
    const loginResult = await authService.login(
      { email: 'tourist@example.com', password: defaultPassword },
      { userAgent: 'Mozilla/5.0', ipAddress: '127.0.0.1' }
    );

    const originalRefreshToken = loginResult.tokens.refreshToken;
    const refreshResult = await authService.refreshSession(originalRefreshToken);

    assert.ok(refreshResult.tokens.accessToken);
    assert.ok(refreshResult.tokens.refreshToken);
    assert.notEqual(refreshResult.tokens.refreshToken, originalRefreshToken);

    // Verify new access token is valid
    const decoded = verifyAccessToken(refreshResult.tokens.accessToken);
    assert.equal(decoded.sub, touristAccountId.toString());
  });

  // Test 11: Refresh Token Rotation & Session Family Tracking
  it('11. should mark original session as rotated and link descendant session with the same familyId', async () => {
    const loginResult = await authService.login(
      { email: 'tourist@example.com', password: defaultPassword },
      { userAgent: 'Mozilla/5.0', ipAddress: '127.0.0.1' }
    );

    const firstToken = loginResult.tokens.refreshToken;
    const firstHash = hashRefreshToken(firstToken);
    const firstSessionBefore = inMemorySessions.get(firstHash)!;
    const familyId = firstSessionBefore.familyId;
    assert.ok(familyId);

    const refreshResult = await authService.refreshSession(firstToken);
    const secondToken = refreshResult.tokens.refreshToken;
    const secondHash = hashRefreshToken(secondToken);

    // First session must be marked revoked with reason ROTATED
    const firstSessionAfter = inMemorySessions.get(firstHash)!;
    assert.ok(firstSessionAfter.revokedAt !== null);
    assert.equal(firstSessionAfter.revocationReason, 'ROTATED');
    assert.equal(firstSessionAfter.replacedByHash, secondHash);

    // Second session must be active with the exact same familyId
    const secondSession = inMemorySessions.get(secondHash)!;
    assert.ok(secondSession);
    assert.equal(secondSession.familyId, familyId);
    assert.equal(secondSession.revokedAt, null);
  });

  // Test 12: Refresh Token Reuse Detection
  it('12. should detect refresh token reuse, revoke all sessions in the family, and reject with 401', async () => {
    const loginResult = await authService.login(
      { email: 'tourist@example.com', password: defaultPassword },
      { userAgent: 'Mozilla/5.0', ipAddress: '127.0.0.1' }
    );

    const initialToken = loginResult.tokens.refreshToken;

    // Normal legitimate rotation: T0 -> T1
    const firstRefresh = await authService.refreshSession(initialToken);
    const legitimateToken = firstRefresh.tokens.refreshToken;
    const legitimateHash = hashRefreshToken(legitimateToken);

    // Legitimate session is active
    assert.equal(inMemorySessions.get(legitimateHash)!.revokedAt, null);

    // Attacker tries to replay compromised initial token T0
    await assert.rejects(
      async () => {
        await authService.refreshSession(initialToken);
      },
      (err: unknown) => {
        assert.ok(err instanceof UnauthorizedError);
        assert.match(err.message, /compromised|reuse/i);
        return true;
      }
    );

    // Family-wide revocation: legitimateToken T1 must now also be revoked due to reuse detection
    const legitimateSessionAfterReuse = inMemorySessions.get(legitimateHash)!;
    assert.ok(legitimateSessionAfterReuse.revokedAt !== null);
    assert.equal(legitimateSessionAfterReuse.revocationReason, 'TOKEN_REUSE_DETECTED');
  });

  // Test 13: Invalid or Non-existent Refresh Token
  it('13. should reject refresh with HTTP 401 when refresh token is missing, malformed, or non-existent', async () => {
    await assert.rejects(
      async () => {
        await authService.refreshSession('');
      },
      (err: unknown) => {
        assert.ok(err instanceof UnauthorizedError);
        return true;
      }
    );

    await assert.rejects(
      async () => {
        await authService.refreshSession('nonexistent-refresh-token-string-123456');
      },
      (err: unknown) => {
        assert.ok(err instanceof UnauthorizedError);
        assert.equal(err.message, 'Invalid or expired refresh token');
        return true;
      }
    );
  });

  // Test 14: Expired Refresh Token
  it('14. should reject refresh with HTTP 401 when refresh token has expired', async () => {
    const loginResult = await authService.login(
      { email: 'tourist@example.com', password: defaultPassword },
      { userAgent: 'Mozilla/5.0', ipAddress: '127.0.0.1' }
    );

    const token = loginResult.tokens.refreshToken;
    const hash = hashRefreshToken(token);

    // Simulate session expiration by rewinding expiresAt into the past
    const session = inMemorySessions.get(hash)!;
    session.expiresAt = new Date(Date.now() - 10000);

    await assert.rejects(
      async () => {
        await authService.refreshSession(token);
      },
      (err: unknown) => {
        assert.ok(err instanceof UnauthorizedError);
        assert.match(err.message, /expired/i);
        return true;
      }
    );
  });

  // Test 15: Authenticate Middleware Success
  it('15. should successfully authenticate requests with valid access token in Authorization Bearer header', async () => {
    const token = generateAccessToken({
      accountId: touristAccountId.toString(),
      accountType: ACCOUNT_TYPES.TOURIST,
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const req: any = {
      headers: {
        authorization: `Bearer ${token}`,
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = {};
    let nextCalled = false;
    let nextError: unknown = null;

    await authMiddleware(req, res, (err?: unknown) => {
      nextCalled = true;
      nextError = err;
    });

    assert.equal(nextCalled, true);
    assert.equal(nextError, undefined);
    assert.ok(req.user);
    assert.equal(req.user.id, touristAccountId.toString());
    assert.equal(req.user.email, 'tourist@example.com');
    assert.equal(req.user.accountType, ACCOUNT_TYPES.TOURIST);
    assert.equal(req.user.status, ACCOUNT_STATUSES.ACTIVE);
  });

  // Test 16: Missing/Malformed Authorization Header
  it('16. should reject unauthenticated requests with HTTP 401 when Authorization header is missing or malformed', async () => {
    const testHeaders = [
      {},
      { authorization: '' },
      { authorization: 'Basic dXNlcjpwYXNz' },
      { authorization: 'Bearer' },
      { authorization: 'Bearer   ' },
    ];

    for (const headers of testHeaders) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const req: any = { headers };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const res: any = {};
      let caughtError: unknown = null;

      await authMiddleware(req, res, (err?: unknown) => {
        caughtError = err;
      });

      assert.ok(caughtError instanceof UnauthorizedError);
    }
  });

  // Test 17: Expired or Tampered Access Token
  it('17. should reject requests with HTTP 401 when access token is invalid or signature is tampered', async () => {
    const token = generateAccessToken({
      accountId: touristAccountId.toString(),
      accountType: ACCOUNT_TYPES.TOURIST,
    });

    const tamperedToken = token.slice(0, -6) + 'abcdef';

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const req: any = {
      headers: {
        authorization: `Bearer ${tamperedToken}`,
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = {};
    let caughtError: unknown = null;

    await authMiddleware(req, res, (err?: unknown) => {
      caughtError = err;
    });

    assert.ok(caughtError instanceof UnauthorizedError);
  });

  // Test 18: Current Account Endpoint (GET /me)
  it('18. should retrieve current user and appropriate profile via GET /me for tourist, business, and admin', async () => {
    // Tourist profile check
    const touristMe = await authService.getCurrentAccount(touristAccountId.toString());
    assert.equal(touristMe.account.email, 'tourist@example.com');
    assert.equal(touristMe.account.accountType, ACCOUNT_TYPES.TOURIST);
    assert.ok(touristMe.profile);
    assert.equal('firstName' in touristMe.profile && touristMe.profile.firstName, 'Anoop');

    // Business profile check
    const businessMe = await authService.getCurrentAccount(businessAccountId.toString());
    assert.equal(businessMe.account.email, 'business@example.com');
    assert.equal(businessMe.account.accountType, ACCOUNT_TYPES.BUSINESS);
    assert.ok(businessMe.profile);
    assert.equal('businessName' in businessMe.profile && businessMe.profile.businessName, 'Kerala Backwaters Travel');

    // Admin profile check
    const adminMe = await authService.getCurrentAccount(adminAccountId.toString());
    assert.equal(adminMe.account.email, 'admin@example.com');
    assert.equal(adminMe.account.accountType, ACCOUNT_TYPES.ADMIN);
    assert.ok(adminMe.profile);
    assert.equal('displayName' in adminMe.profile && adminMe.profile.displayName, 'System SuperAdmin');
  });

  // Test 19: Device Logout
  it('19. should revoke specific device session on logout and clear HttpOnly cookie', async () => {
    const loginResult = await authService.login(
      { email: 'tourist@example.com', password: defaultPassword },
      { userAgent: 'Mozilla/5.0', ipAddress: '127.0.0.1' }
    );

    const token = loginResult.tokens.refreshToken;
    const hash = hashRefreshToken(token);

    // Active before logout
    assert.equal(inMemorySessions.get(hash)!.revokedAt, null);

    // Perform logout
    await authService.logout(token);

    // Revoked after logout
    const sessionAfterLogout = inMemorySessions.get(hash)!;
    assert.ok(sessionAfterLogout.revokedAt !== null);
    assert.equal(sessionAfterLogout.revocationReason, 'USER_LOGOUT');

    // Verify cookie clearing via controller handler
    let clearedCookieName = '';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const req: any = { cookies: { refreshToken: token } };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = {
      clearCookie(name: string) {
        clearedCookieName = name;
      },
      status(code: number) {
        assert.equal(code, 200);
        return {
          json(body: { success: boolean }) {
            assert.equal(body.success, true);
          },
        };
      },
    };

    await authController.logout(req, res, () => {});
    assert.equal(clearedCookieName, 'refreshToken');
  });

  // Test 20: Logout All Devices
  it('20. should revoke all active sessions for account on logout-all and clear HttpOnly cookie', async () => {
    // Create 3 active device sessions for tourist
    const session1 = await authService.login(
      { email: 'tourist@example.com', password: defaultPassword },
      { userAgent: 'iPhone', ipAddress: '10.0.0.1' }
    );
    const session2 = await authService.login(
      { email: 'tourist@example.com', password: defaultPassword },
      { userAgent: 'Android', ipAddress: '10.0.0.2' }
    );
    const session3 = await authService.login(
      { email: 'tourist@example.com', password: defaultPassword },
      { userAgent: 'Chrome Desktop', ipAddress: '10.0.0.3' }
    );

    const hash1 = hashRefreshToken(session1.tokens.refreshToken);
    const hash2 = hashRefreshToken(session2.tokens.refreshToken);
    const hash3 = hashRefreshToken(session3.tokens.refreshToken);

    assert.equal(inMemorySessions.get(hash1)!.revokedAt, null);
    assert.equal(inMemorySessions.get(hash2)!.revokedAt, null);
    assert.equal(inMemorySessions.get(hash3)!.revokedAt, null);

    // Call logoutAll
    await authService.logoutAll(touristAccountId.toString());

    // All 3 sessions must now be marked revoked with reason USER_LOGOUT_ALL
    assert.ok(inMemorySessions.get(hash1)!.revokedAt !== null);
    assert.equal(inMemorySessions.get(hash1)!.revocationReason, 'USER_LOGOUT_ALL');
    assert.ok(inMemorySessions.get(hash2)!.revokedAt !== null);
    assert.equal(inMemorySessions.get(hash2)!.revocationReason, 'USER_LOGOUT_ALL');
    assert.ok(inMemorySessions.get(hash3)!.revokedAt !== null);
    assert.equal(inMemorySessions.get(hash3)!.revocationReason, 'USER_LOGOUT_ALL');

    // Also verify controller handler for logoutAll
    let clearedCookie = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const req: any = {
      user: {
        id: touristAccountId.toString(),
        email: 'tourist@example.com',
        accountType: ACCOUNT_TYPES.TOURIST,
        status: ACCOUNT_STATUSES.ACTIVE,
      },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const res: any = {
      clearCookie(name: string) {
        if (name === 'refreshToken') clearedCookie = true;
      },
      status(code: number) {
        assert.equal(code, 200);
        return {
          json(body: { success: boolean }) {
            assert.equal(body.success, true);
          },
        };
      },
    };

    await authController.logoutAll(req, res, () => {});
    assert.equal(clearedCookie, true);
  });
});
