import { Types, type ClientSession, type FilterQuery } from 'mongoose';
import { VERIFICATION_STATUSES, type VerificationStatus } from '@keram/constants';
import {
  BusinessProfileModel,
  type IBusinessProfileDocument,
} from '../users/business-profile.model.js';
import { MediaModel } from '../media/media.model.js';
import type { IMediaDocument } from '../media/media.types.js';
import { runInReplicaSetTransaction } from '../../shared/utils/transaction.util.js';
import { AgencyModel, AgencyDocumentModel } from './agency.model.js';
import type {
  IAgencyDocument,
  IAgencyVerificationDocument,
} from './agency.types.js';

export class AgencyRepository {
  /**
   * Executes multi-document changes strictly inside a MongoDB replica-set ACID transaction.
   */
  public async runTransaction<T>(
    operation: (session: ClientSession) => Promise<T>,
    options: { isProduction?: boolean } = {}
  ): Promise<T> {
    return runInReplicaSetTransaction(operation, options);
  }

  public async findBusinessProfileByAccountId(
    accountId: string,
    session?: ClientSession
  ): Promise<IBusinessProfileDocument | null> {
    if (!Types.ObjectId.isValid(accountId)) return null;
    const query = BusinessProfileModel.findOne({
      accountId: new Types.ObjectId(accountId),
    });
    if (session) query.session(session);
    return query.exec();
  }

  public async findBusinessProfileById(
    businessProfileId: string | Types.ObjectId,
    session?: ClientSession
  ): Promise<IBusinessProfileDocument | null> {
    const query = BusinessProfileModel.findById(businessProfileId);
    if (session) query.session(session);
    return query.exec();
  }

  public async findLogoMediaById(mediaId: string): Promise<IMediaDocument | null> {
    if (!Types.ObjectId.isValid(mediaId)) return null;
    return MediaModel.findById(mediaId).exec();
  }

  public async findAgencyByAccountId(
    accountId: string,
    session?: ClientSession
  ): Promise<IAgencyDocument | null> {
    if (!Types.ObjectId.isValid(accountId)) return null;
    const query = AgencyModel.findOne({
      accountId: new Types.ObjectId(accountId),
    });
    if (session) query.session(session);
    return query.exec();
  }

  public async findAgencyById(
    agencyId: string,
    session?: ClientSession
  ): Promise<IAgencyDocument | null> {
    if (!Types.ObjectId.isValid(agencyId)) return null;
    const query = AgencyModel.findById(agencyId);
    if (session) query.session(session);
    return query.exec();
  }

  public async findAgencyByRegistrationNumber(
    registrationNumber: string,
    excludeAgencyId?: string,
    session?: ClientSession
  ): Promise<IAgencyDocument | null> {
    const filter: FilterQuery<IAgencyDocument> = {
      registrationNumber: registrationNumber.trim().toUpperCase(),
    };
    if (excludeAgencyId && Types.ObjectId.isValid(excludeAgencyId)) {
      filter._id = { $ne: new Types.ObjectId(excludeAgencyId) };
    }
    const query = AgencyModel.findOne(filter);
    if (session) query.session(session);
    return query.exec();
  }

  public async createAgency(
    data: Partial<IAgencyDocument>,
    session: ClientSession
  ): Promise<IAgencyDocument> {
    const docs = await AgencyModel.create([data], { session });
    const created = docs[0];
    if (!created) {
      throw new Error('Failed to create agency document');
    }
    return created;
  }

  public async updateAgencyByAccount(
    agencyId: string,
    accountId: string,
    updates: Partial<IAgencyDocument>,
    session: ClientSession
  ): Promise<IAgencyDocument | null> {
    return AgencyModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(agencyId),
        accountId: new Types.ObjectId(accountId),
      },
      { $set: updates },
      { new: true, runValidators: true, session }
    ).exec();
  }

  /**
   * Conditional atomic transition preventing concurrent conflicting admin reviews.
   */
  public async conditionalUpdateVerification(
    agencyId: string,
    expectedCurrentStatus: VerificationStatus,
    updates: {
      verificationStatus: VerificationStatus;
      verifiedAt: Date | null;
      reviewedAt: Date;
      reviewedBy: Types.ObjectId;
      rejectionReason: string | null;
    },
    session: ClientSession
  ): Promise<IAgencyDocument | null> {
    return AgencyModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(agencyId),
        verificationStatus: expectedCurrentStatus,
      },
      { $set: updates },
      { new: true, runValidators: true, session }
    ).exec();
  }

  /**
   * Synchronizes verification status on the authoritative BusinessProfile within the same ACID transaction.
   */
  public async syncBusinessProfileVerification(
    businessProfileId: string | Types.ObjectId,
    updates: {
      verificationStatus: VerificationStatus;
      verifiedAt: Date | null;
      reviewedAt: Date;
      reviewedBy: Types.ObjectId;
      rejectionReason: string | null;
    },
    session: ClientSession
  ): Promise<IBusinessProfileDocument | null> {
    return BusinessProfileModel.findByIdAndUpdate(
      businessProfileId,
      {
        $set: {
          verificationStatus: updates.verificationStatus,
          verifiedAt:
            updates.verificationStatus === VERIFICATION_STATUSES.VERIFIED
              ? updates.verifiedAt
              : null,
          reviewedAt: updates.reviewedAt,
          reviewedBy: updates.reviewedBy,
          rejectionReason: updates.rejectionReason,
        },
      },
      { new: true, runValidators: true, session }
    ).exec();
  }

  public async createAgencyDocument(
    data: Partial<IAgencyVerificationDocument>,
    session: ClientSession
  ): Promise<IAgencyVerificationDocument> {
    const docs = await AgencyDocumentModel.create([data], { session });
    const created = docs[0];
    if (!created) {
      throw new Error('Failed to create agency document metadata record');
    }
    return created;
  }

  public async findDocumentsByAgencyId(
    agencyId: string,
    session?: ClientSession
  ): Promise<IAgencyVerificationDocument[]> {
    if (!Types.ObjectId.isValid(agencyId)) return [];
    const query = AgencyDocumentModel.find({
      agencyId: new Types.ObjectId(agencyId),
    }).sort({ createdAt: -1 });
    if (session) query.session(session);
    return query.exec();
  }

  public async findDocumentByIdAndAccount(
    documentId: string,
    accountId: string,
    session?: ClientSession
  ): Promise<IAgencyVerificationDocument | null> {
    if (!Types.ObjectId.isValid(documentId) || !Types.ObjectId.isValid(accountId)) {
      return null;
    }
    const query = AgencyDocumentModel.findOne({
      _id: new Types.ObjectId(documentId),
      accountId: new Types.ObjectId(accountId),
    });
    if (session) query.session(session);
    return query.exec();
  }

  public async deleteDocumentByIdAndAccount(
    documentId: string,
    accountId: string,
    session: ClientSession
  ): Promise<IAgencyVerificationDocument | null> {
    return AgencyDocumentModel.findOneAndDelete(
      {
        _id: new Types.ObjectId(documentId),
        accountId: new Types.ObjectId(accountId),
      },
      { session }
    ).exec();
  }

  public async adjustDocumentsCount(
    agencyId: string | Types.ObjectId,
    delta: 1 | -1,
    session: ClientSession
  ): Promise<void> {
    const filter: FilterQuery<IAgencyDocument> = {
      _id: new Types.ObjectId(agencyId.toString()),
    };
    if (delta < 0) {
      filter.documentsCount = { $gt: 0 };
    }
    await AgencyModel.updateOne(filter, { $inc: { documentsCount: delta } }, { session }).exec();
  }

  public async listAgencies(
    filter: FilterQuery<IAgencyDocument>,
    sort: Record<string, 1 | -1>,
    skip: number,
    limit: number
  ): Promise<IAgencyDocument[]> {
    return AgencyModel.find(filter).sort(sort).skip(skip).limit(limit).exec();
  }

  public async countAgencies(filter: FilterQuery<IAgencyDocument>): Promise<number> {
    return AgencyModel.countDocuments(filter).exec();
  }
}

export const agencyRepository = new AgencyRepository();
