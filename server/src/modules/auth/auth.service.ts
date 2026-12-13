import { randomUUID } from 'crypto';
import mongoose, { ClientSession } from 'mongoose';
import { authRepository, AuthRepository } from './auth.repository.js';
import { hashPassword, verifyPassword } from '../../shared/utils/password.util.js';
import {
  generateAccessToken,
  generateRefreshToken,
  hashRefreshToken,
} from '../../shared/utils/jwt.util.js';
import { config } from '../../config/env.config.js';
import {
  ConflictError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/index.js';
import {
  ACCOUNT_TYPES,
  ACCOUNT_STATUSES,
  VERIFICATION_STATUSES,
} from '@keram/constants';
import type { IDeviceInformation } from '@keram/shared-types';
import type { IAccountDocument } from './account.model.js';
import type {
  TouristRegistrationDTO,
  BusinessRegistrationDTO,
  TouristRegistrationResult,
  BusinessRegistrationResult,
  LoginDTO,
  LoginResult,
  RefreshResult,
  MeResponseDTO,
  SafeAccountData,
  SafeProfileData,
} from './auth.types.js';

interface MongoError extends Error {
  code?: number;
}

export class AuthService {
  constructor(private readonly repository: AuthRepository = authRepository) {}

  public getStatus(): { operational: boolean } {
    void this.repository;
    return { operational: true };
  }

  /**
   * Registers a new Tourist account and associated profile atomically.
   */
  public async registerTourist(
    dto: TouristRegistrationDTO
  ): Promise<TouristRegistrationResult> {
    const normalizedEmail = dto.email.trim().toLowerCase();

    // 1. Check whether an account with this email already exists
    const existing = await this.repository.findAccountByEmail(normalizedEmail);
    if (existing) {
      throw new ConflictError('An account with this email address already exists');
    }

    // 2. Hash password with Argon2id
    const passwordHash = await hashPassword(dto.password);

    // 3. Coordinate atomic creation within a session/transaction
    let session: ClientSession | null = null;
    let inTransaction = false;
    let createdAccountId: mongoose.Types.ObjectId | null = null;

    try {
      try {
        session = await this.repository.startSession();
        session.startTransaction();
        inTransaction = true;
      } catch {
        // Fallback for standalone test/local MongoDB instances where replica sets are not enabled
        session = null;
        inTransaction = false;
      }

      // Create Account (strictly set to TOURIST)
      const account = await this.repository.createAccount(
        {
          email: normalizedEmail,
          passwordHash,
          accountType: ACCOUNT_TYPES.TOURIST,
          status: ACCOUNT_STATUSES.ACTIVE,
        },
        session || undefined
      );
      createdAccountId = account._id as mongoose.Types.ObjectId;

      // Create TouristProfile
      const profile = await this.repository.createTouristProfile(
        {
          accountId: createdAccountId,
          firstName: dto.firstName.trim(),
          lastName: dto.lastName.trim(),
          preferredLanguage: 'en',
        },
        session || undefined
      );

      // Commit transaction if active
      if (inTransaction && session) {
        await session.commitTransaction();
      }

      // Return sanitized output (passwordHash and sensitive details omitted)
      return {
        account: {
          id: account._id.toString(),
          email: account.email,
          accountType: account.accountType,
          status: account.status,
          createdAt: account.createdAt,
        },
        profile: {
          id: profile._id.toString(),
          accountId: profile.accountId.toString(),
          firstName: profile.firstName,
          lastName: profile.lastName,
          preferredLanguage: profile.preferredLanguage,
        },
      };
    } catch (error: unknown) {
      // Rollback transaction if active
      if (inTransaction && session) {
        try {
          await session.abortTransaction();
        } catch {
          // Ignore secondary abort errors
        }
      } else if (createdAccountId) {
        // Compensating manual rollback when running outside replica set transactions
        try {
          const { AccountModel } = await import('./account.model.js');
          await AccountModel.findByIdAndDelete(createdAccountId).exec();
        } catch {
          // Ignore compensation error
        }
      }

      // Handle MongoDB E11000 duplicate key race conditions gracefully
      const mongoErr = error as MongoError;
      if (mongoErr.code === 11000) {
        throw new ConflictError('An account with this email address already exists');
      }

      throw error;
    } finally {
      if (session) {
        session.endSession();
      }
    }
  }

  /**
   * Registers a new Business account and associated profile atomically.
   */
  public async registerBusiness(
    dto: BusinessRegistrationDTO
  ): Promise<BusinessRegistrationResult> {
    const normalizedEmail = dto.email.trim().toLowerCase();

    // 1. Check whether an account with this email already exists
    const existing = await this.repository.findAccountByEmail(normalizedEmail);
    if (existing) {
      throw new ConflictError('An account with this email address already exists');
    }

    // 2. Hash password with Argon2id
    const passwordHash = await hashPassword(dto.password);

    // 3. Coordinate atomic creation within a session/transaction
    let session: ClientSession | null = null;
    let inTransaction = false;
    let createdAccountId: mongoose.Types.ObjectId | null = null;

    try {
      try {
        session = await this.repository.startSession();
        session.startTransaction();
        inTransaction = true;
      } catch {
        session = null;
        inTransaction = false;
      }

      // Create Account (strictly set to BUSINESS)
      const account = await this.repository.createAccount(
        {
          email: normalizedEmail,
          passwordHash,
          accountType: ACCOUNT_TYPES.BUSINESS,
          status: ACCOUNT_STATUSES.ACTIVE,
        },
        session || undefined
      );
      createdAccountId = account._id as mongoose.Types.ObjectId;

      // Create BusinessProfile (verificationStatus strictly defaults to PENDING)
      const profile = await this.repository.createBusinessProfile(
        {
          accountId: createdAccountId,
          businessName: dto.businessName.trim(),
          businessType: dto.businessType,
          contactNumber: dto.contactNumber.trim(),
          verificationStatus: VERIFICATION_STATUSES.PENDING,
        },
        session || undefined
      );

      // Commit transaction if active
      if (inTransaction && session) {
        await session.commitTransaction();
      }

      // Return sanitized output
      return {
        account: {
          id: account._id.toString(),
          email: account.email,
          accountType: account.accountType,
          status: account.status,
          createdAt: account.createdAt,
        },
        profile: {
          id: profile._id.toString(),
          accountId: profile.accountId.toString(),
          businessName: profile.businessName,
          businessType: profile.businessType,
          contactNumber: profile.contactNumber,
          verificationStatus: profile.verificationStatus,
        },
      };
    } catch (error: unknown) {
      // Rollback transaction if active
      if (inTransaction && session) {
        try {
          await session.abortTransaction();
        } catch {
          // Ignore secondary abort errors
        }
      } else if (createdAccountId) {
        try {
          const { AccountModel } = await import('./account.model.js');
          await AccountModel.findByIdAndDelete(createdAccountId).exec();
        } catch {
          // Ignore compensation error
        }
      }

      const mongoErr = error as MongoError;
      if (mongoErr.code === 11000) {
        throw new ConflictError('An account with this email address already exists');
      }

      throw error;
    } finally {
      if (session) {
        session.endSession();
      }
    }
  }

  /**
   * Authenticates an account with email and password, establishing a new session family.
   */
  public async login(
    dto: LoginDTO,
    deviceInfo: IDeviceInformation
  ): Promise<LoginResult> {
    const normalizedEmail = dto.email.trim().toLowerCase();

    // Safely retrieve the account explicitly selecting passwordHash
    const account =
      await this.repository.findAccountByEmailWithPassword(normalizedEmail);

    if (!account || !account.passwordHash) {
      throw new UnauthorizedError('Invalid email or password');
    }

    // Verify submitted password against Argon2id hash
    const isPasswordValid = await verifyPassword(
      account.passwordHash,
      dto.password
    );

    if (!isPasswordValid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    // Verify account status
    if (account.status === ACCOUNT_STATUSES.SUSPENDED) {
      throw new ForbiddenError('Account is suspended');
    }
    if (account.status === ACCOUNT_STATUSES.DEACTIVATED) {
      throw new ForbiddenError('Account is deactivated');
    }
    if (account.status !== ACCOUNT_STATUSES.ACTIVE) {
      throw new ForbiddenError('Account is not active');
    }

    // Create session family and refresh token
    const familyId = randomUUID();
    const { token: refreshToken, hash: refreshTokenHash } =
      generateRefreshToken();

    const expiresAt = new Date(
      Date.now() + config.jwt.refreshExpiresInDays * 24 * 60 * 60 * 1000
    );

    await this.repository.createSession({
      accountId: account._id as mongoose.Types.ObjectId,
      familyId,
      refreshTokenHash,
      deviceInformation: deviceInfo,
      expiresAt,
    });

    // Update lastLoginAt asynchronously
    await this.repository.updateLastLogin(account._id);

    // Generate short-lived JWT access token
    const accessToken = generateAccessToken({
      accountId: account._id.toString(),
      accountType: account.accountType,
    });

    // Retrieve corresponding profile
    const profileDoc = await this.repository.findProfileForAccount(
      account._id,
      account.accountType
    );

    return {
      tokens: {
        accessToken,
        refreshToken,
        expiresIn: 15 * 60, // 15 minutes in seconds
      },
      account: this.formatAccount(account),
      profile: this.formatProfile(profileDoc, account.accountType),
    };
  }

  /**
   * Rotates a refresh token, issuing a new access token and a replacement refresh token.
   * If an already revoked token is used, revokes all sessions in the family (reuse detection).
   */
  public async refreshSession(
    rawRefreshToken: string,
    deviceInfo?: IDeviceInformation
  ): Promise<RefreshResult> {
    if (!rawRefreshToken || !rawRefreshToken.trim()) {
      throw new UnauthorizedError('Refresh token is required');
    }

    const tokenHash = hashRefreshToken(rawRefreshToken.trim());
    const session = await this.repository.findSessionByHash(tokenHash);

    if (!session) {
      throw new UnauthorizedError('Invalid or expired refresh token');
    }

    // Refresh Token Reuse Detection
    if (session.revokedAt !== null) {
      // Token reuse detected! Invalidate all descendant and ancestor tokens in the family
      await this.repository.revokeSessionFamily(
        session.familyId,
        'TOKEN_REUSE_DETECTED'
      );
      throw new UnauthorizedError(
        'Session revoked due to detected token reuse. Please log in again.'
      );
    }

    // Expiration check
    if (session.expiresAt && session.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedError('Refresh token expired');
    }

    // Account check
    const account = await this.repository.findAccountById(session.accountId);
    if (!account) {
      throw new UnauthorizedError('Account not found');
    }

    if (account.status !== ACCOUNT_STATUSES.ACTIVE) {
      throw new ForbiddenError(
        `Account is ${account.status.toLowerCase()}`
      );
    }

    // Generate new refresh token
    const { token: newRefreshToken, hash: newRefreshTokenHash } =
      generateRefreshToken();

    // Atomically mark current session rotated
    const updatedSession = await this.repository.markSessionRotated(
      session._id,
      tokenHash,
      newRefreshTokenHash
    );

    if (!updatedSession) {
      // Concurrent race condition conflict
      await this.repository.revokeSessionFamily(
        session.familyId,
        'CONCURRENT_ROTATION_CONFLICT'
      );
      throw new UnauthorizedError('Concurrent session rotation conflict');
    }

    if (await this.repository.isSessionFamilyRevoked?.(session.familyId)) {
      await this.repository.revokeSessionFamily(
        session.familyId,
        'CONCURRENT_ROTATION_CONFLICT'
      );
      throw new UnauthorizedError(
        'Session revoked due to concurrent rotation conflict. Please log in again.'
      );
    }

    // Create descendant session in the same family
    const newExpiresAt = new Date(
      Date.now() + config.jwt.refreshExpiresInDays * 24 * 60 * 60 * 1000
    );

    await this.repository.createSession({
      accountId: session.accountId,
      familyId: session.familyId,
      refreshTokenHash: newRefreshTokenHash,
      deviceInformation: deviceInfo || session.deviceInformation,
      expiresAt: newExpiresAt,
    });

    // Re-check after insert in case a losing concurrent request flagged the family during createSession
    if (await this.repository.isSessionFamilyRevoked?.(session.familyId)) {
      await this.repository.revokeSessionFamily(
        session.familyId,
        'CONCURRENT_ROTATION_CONFLICT'
      );
      throw new UnauthorizedError(
        'Session revoked due to concurrent rotation conflict. Please log in again.'
      );
    }

    // Generate new access token
    const accessToken = generateAccessToken({
      accountId: account._id.toString(),
      accountType: account.accountType,
    });

    return {
      tokens: {
        accessToken,
        refreshToken: newRefreshToken,
        expiresIn: 15 * 60,
      },
    };
  }

  /**
   * Logs out of the current device session by revoking the refresh token.
   */
  public async logout(rawRefreshToken?: string): Promise<void> {
    if (typeof rawRefreshToken === 'string' && rawRefreshToken.trim()) {
      const tokenHash = hashRefreshToken(rawRefreshToken.trim());
      await this.repository.revokeSessionByHash(tokenHash, 'USER_LOGOUT');
    }
  }

  /**
   * Logs out of all devices by revoking all active sessions for the given account.
   */
  public async logoutAll(accountId: string): Promise<void> {
    await this.repository.revokeAllSessionsForAccount(
      accountId,
      'USER_LOGOUT_ALL'
    );
  }

  /**
   * Retrieves the currently authenticated account and trusted profile.
   */
  public async getCurrentAccount(accountId: string): Promise<MeResponseDTO> {
    const account = await this.repository.findAccountById(accountId);
    if (!account) {
      throw new NotFoundError('Account not found');
    }

    if (account.status !== ACCOUNT_STATUSES.ACTIVE) {
      throw new ForbiddenError(
        `Account is ${account.status.toLowerCase()}`
      );
    }

    const profileDoc = await this.repository.findProfileForAccount(
      account._id,
      account.accountType
    );

    return {
      account: this.formatAccount(account),
      profile: this.formatProfile(profileDoc, account.accountType),
    };
  }

  private formatAccount(account: IAccountDocument): SafeAccountData {
    return {
      id: account._id.toString(),
      email: account.email,
      accountType: account.accountType,
      status: account.status,
      createdAt: account.createdAt,
    };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private formatProfile(profileDoc: any, accountType: string): SafeProfileData {
    if (!profileDoc) {
      return null;
    }

    if (accountType === ACCOUNT_TYPES.TOURIST) {
      return {
        id: profileDoc._id.toString(),
        accountId: profileDoc.accountId.toString(),
        firstName: profileDoc.firstName,
        lastName: profileDoc.lastName,
        preferredLanguage: profileDoc.preferredLanguage || 'en',
      };
    }

    if (accountType === ACCOUNT_TYPES.BUSINESS) {
      return {
        id: profileDoc._id.toString(),
        accountId: profileDoc.accountId.toString(),
        businessName: profileDoc.businessName,
        businessType: profileDoc.businessType,
        contactNumber: profileDoc.contactNumber,
        verificationStatus: profileDoc.verificationStatus,
      };
    }

    if (accountType === ACCOUNT_TYPES.ADMIN) {
      return {
        id: profileDoc._id.toString(),
        accountId: profileDoc.accountId.toString(),
        displayName: profileDoc.displayName,
        adminLevel: profileDoc.adminLevel,
        mfaEnabled: profileDoc.mfaEnabled,
        permissions: profileDoc.permissions || [],
      };
    }

    return null;
  }
}

export const authService = new AuthService();
