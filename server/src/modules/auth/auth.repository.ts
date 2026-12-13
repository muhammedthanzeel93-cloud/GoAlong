import mongoose, { ClientSession, Types } from 'mongoose';
import { AccountModel, type IAccountDocument } from './account.model.js';
import { SessionModel, type ISessionDocument } from './session.model.js';
import {
  TouristProfileModel,
  type ITouristProfileDocument,
} from '../users/tourist-profile.model.js';
import {
  BusinessProfileModel,
  type IBusinessProfileDocument,
} from '../users/business-profile.model.js';
import {
  AdminProfileModel,
  type IAdminProfileDocument,
} from '../users/admin-profile.model.js';
import type { IDeviceInformation } from '@keram/shared-types';
import { ACCOUNT_TYPES } from '@keram/constants';

export class AuthRepository {
  /**
   * Starts a MongoDB ClientSession for multi-document operations
   */
  public async startSession(): Promise<ClientSession> {
    return mongoose.startSession();
  }

  /**
   * Look up an account by its unique email
   */
  public async findAccountByEmail(
    email: string,
    session?: ClientSession
  ): Promise<IAccountDocument | null> {
    const query = AccountModel.findOne({ email: email.trim().toLowerCase() });
    if (session) {
      query.session(session);
    }
    return query.exec();
  }

  /**
   * Look up an account by email, explicitly including passwordHash
   */
  public async findAccountByEmailWithPassword(
    email: string
  ): Promise<IAccountDocument | null> {
    return AccountModel.findOne({ email: email.trim().toLowerCase() })
      .select('+passwordHash')
      .exec();
  }

  /**
   * Look up an account by its ObjectId
   */
  public async findAccountById(
    id: string | Types.ObjectId
  ): Promise<IAccountDocument | null> {
    return AccountModel.findById(id).exec();
  }

  /**
   * Update an account's lastLoginAt timestamp
   */
  public async updateLastLogin(id: string | Types.ObjectId): Promise<void> {
    await AccountModel.findByIdAndUpdate(id, {
      $set: { lastLoginAt: new Date() },
    }).exec();
  }

  /**
   * Create an Account document within an optional transaction session
   */
  public async createAccount(
    data: {
      email: string;
      passwordHash: string;
      accountType: string;
      status?: string;
    },
    session?: ClientSession
  ): Promise<IAccountDocument> {
    const docs = await AccountModel.create([data], { session });
    const account = docs[0];
    if (!account) {
      throw new Error('Failed to create account document');
    }
    return account;
  }

  /**
   * Create a TouristProfile document within an optional transaction session
   */
  public async createTouristProfile(
    data: {
      accountId: mongoose.Types.ObjectId;
      firstName: string;
      lastName: string;
      preferredLanguage?: string;
    },
    session?: ClientSession
  ): Promise<ITouristProfileDocument> {
    const docs = await TouristProfileModel.create([data], { session });
    const profile = docs[0];
    if (!profile) {
      throw new Error('Failed to create tourist profile document');
    }
    return profile;
  }

  /**
   * Create a BusinessProfile document within an optional transaction session
   */
  public async createBusinessProfile(
    data: {
      accountId: mongoose.Types.ObjectId;
      businessName: string;
      businessType: string;
      contactNumber: string;
      verificationStatus?: string;
    },
    session?: ClientSession
  ): Promise<IBusinessProfileDocument> {
    const docs = await BusinessProfileModel.create([data], { session });
    const profile = docs[0];
    if (!profile) {
      throw new Error('Failed to create business profile document');
    }
    return profile;
  }

  /**
   * Create a Session document
   */
  public async createSession(data: {
    accountId: Types.ObjectId;
    familyId: string;
    refreshTokenHash: string;
    deviceInformation: IDeviceInformation;
    expiresAt: Date;
  }): Promise<ISessionDocument> {
    return SessionModel.create(data);
  }

  /**
   * Find a session by the SHA-256 hash of its refresh token
   */
  public async findSessionByHash(
    refreshTokenHash: string
  ): Promise<ISessionDocument | null> {
    return SessionModel.findOne({ refreshTokenHash }).exec();
  }

  /**
   * Atomically mark an active session as revoked/rotated
   */
  public async markSessionRotated(
    sessionId: string | Types.ObjectId,
    currentHash: string,
    newHash: string
  ): Promise<ISessionDocument | null> {
    return SessionModel.findOneAndUpdate(
      { _id: sessionId, refreshTokenHash: currentHash, revokedAt: null },
      {
        $set: {
          revokedAt: new Date(),
          replacedByHash: newHash,
          revocationReason: 'ROTATED',
          lastUsedAt: new Date(),
        },
      },
      { new: true }
    ).exec();
  }

  /**
   * Revoke all active sessions belonging to a session family
   */
  public async revokeSessionFamily(
    familyId: string,
    reason: string
  ): Promise<void> {
    const now = new Date();
    // Flag the entire family first so in-flight concurrent rotations cannot bypass revocation
    await SessionModel.updateMany(
      { familyId },
      {
        $set: {
          familyRevokedReason: reason,
        },
      }
    ).exec();
    await SessionModel.updateMany(
      { familyId, revokedAt: null },
      {
        $set: {
          revokedAt: now,
          revocationReason: reason,
        },
      }
    ).exec();
  }

  /**
   * Checks whether any session in the family has already been flagged as compromised/revoked.
   */
  public async isSessionFamilyRevoked(familyId: string): Promise<boolean> {
    const exists = await SessionModel.exists({
      familyId,
      familyRevokedReason: { $ne: null },
    });
    return Boolean(exists);
  }

  /**
   * Revoke a single active session by its refresh token hash
   */
  public async revokeSessionByHash(
    refreshTokenHash: string,
    reason: string
  ): Promise<boolean> {
    const result = await SessionModel.updateOne(
      { refreshTokenHash, revokedAt: null },
      {
        $set: {
          revokedAt: new Date(),
          revocationReason: reason,
        },
      }
    ).exec();
    return result.modifiedCount > 0;
  }

  /**
   * Revoke all active sessions for an account
   */
  public async revokeAllSessionsForAccount(
    accountId: string | Types.ObjectId,
    reason: string
  ): Promise<void> {
    await SessionModel.updateMany(
      { accountId, revokedAt: null },
      {
        $set: {
          revokedAt: new Date(),
          revocationReason: reason,
        },
      }
    ).exec();
  }

  /**
   * Find the associated profile for an account according to its account type
   */
  public async findProfileForAccount(
    accountId: string | Types.ObjectId,
    accountType: string
  ): Promise<
    | ITouristProfileDocument
    | IBusinessProfileDocument
    | IAdminProfileDocument
    | null
  > {
    if (accountType === ACCOUNT_TYPES.TOURIST) {
      return TouristProfileModel.findOne({ accountId }).exec();
    }
    if (accountType === ACCOUNT_TYPES.BUSINESS) {
      return BusinessProfileModel.findOne({ accountId }).exec();
    }
    if (accountType === ACCOUNT_TYPES.ADMIN) {
      return AdminProfileModel.findOne({ accountId }).exec();
    }
    return null;
  }
}

export const authRepository = new AuthRepository();
