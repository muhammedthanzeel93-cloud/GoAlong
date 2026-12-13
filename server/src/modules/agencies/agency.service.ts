import { Types, type FilterQuery } from 'mongoose';
import {
  AGENCY_DOCUMENT_UPLOAD_STATUSES,
  BUSINESS_TYPES,
  MAX_AGENCY_DOCUMENT_SIZE_BYTES,
  VERIFICATION_STATUSES,
  type VerificationStatus,
} from '@keram/constants';
import {
  AuditLogService,
  auditLogService as defaultAuditService,
} from '../audit/audit-log.service.js';
import type { AuditLogAction } from '../audit/audit-log.types.js';
import {
  assertValidFileSignature,
  decodeDocumentSignaturePayload,
  generatePrivateStorageKey,
  sanitizeDocumentFileName,
} from '../../shared/utils/file-signature.util.js';
import { OwnershipService } from '../../shared/utils/ownership.util.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from '../../shared/errors/index.js';
import {
  AgencyRepository,
  agencyRepository as defaultAgencyRepository,
} from './agency.repository.js';
import {
  ALLOWED_AGENCY_VERIFICATION_TRANSITIONS,
  type AdminAgencyDetailsDTO,
  type AdminAgencySummaryDTO,
  type AdminListAgenciesQuery,
  type AdminPaginatedAgenciesResult,
  type AdminReviewAgencyDTO,
  type AgencyDTO,
  type AgencyDocumentDTO,
  type AgencyRequestMeta,
  type AgencyWithDocumentsDTO,
  type CreateAgencyDTO,
  type IAgencyDocument,
  type IAgencyDocumentStorageAdapter,
  type IAgencyVerificationDocument,
  type UpdateAgencyDTO,
  type UploadAgencyDocumentDTO,
} from './agency.types.js';

interface MongoDuplicateError extends Error {
  code?: number;
  keyPattern?: Record<string, unknown>;
}

const unconfiguredDocumentStorageAdapter: IAgencyDocumentStorageAdapter = {
  isConfigured: false,
  providerName: 'NONE',
};

function escapeRegex(text: string): string {
  return text.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
}

function isMongoDuplicateKeyError(err: unknown): err is MongoDuplicateError {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: number }).code === 11000
  );
}

function toAgencyDTO(doc: IAgencyDocument): AgencyDTO {
  return {
    id: doc._id.toString(),
    accountId: doc.accountId.toString(),
    businessProfileId: doc.businessProfileId.toString(),
    agencyName: doc.agencyName,
    registrationNumber: doc.registrationNumber,
    businessCategory: doc.businessCategory,
    description: doc.description,
    contactEmail: doc.contactEmail,
    contactPhone: doc.contactPhone,
    website: doc.website ?? null,
    address: doc.address,
    district: doc.district,
    state: doc.state,
    pincode: doc.pincode,
    logoMediaId: doc.logoMediaId ? doc.logoMediaId.toString() : null,
    verificationStatus: doc.verificationStatus,
    verifiedAt: doc.verifiedAt ?? null,
    reviewedAt: doc.reviewedAt ?? null,
    reviewedBy: doc.reviewedBy ? doc.reviewedBy.toString() : null,
    rejectionReason: doc.rejectionReason ?? null,
    documentsCount: doc.documentsCount ?? 0,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

/**
 * Maps internal AgencyDocument record to a public-safe metadata DTO.
 * Strictly excludes storageKey and storageProvider.
 */
function toAgencyDocumentDTO(doc: IAgencyVerificationDocument): AgencyDocumentDTO {
  return {
    id: doc._id.toString(),
    agencyId: doc.agencyId.toString(),
    documentType: doc.documentType,
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    fileSizeBytes: doc.fileSizeBytes,
    uploadStatus: doc.uploadStatus,
    checksumSha256: doc.checksumSha256 ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function toAdminSummaryDTO(doc: IAgencyDocument): AdminAgencySummaryDTO {
  return {
    id: doc._id.toString(),
    accountId: doc.accountId.toString(),
    agencyName: doc.agencyName,
    registrationNumber: doc.registrationNumber,
    businessCategory: doc.businessCategory,
    district: doc.district,
    contactEmail: doc.contactEmail,
    contactPhone: doc.contactPhone,
    verificationStatus: doc.verificationStatus,
    documentsCount: doc.documentsCount ?? 0,
    verifiedAt: doc.verifiedAt ?? null,
    reviewedAt: doc.reviewedAt ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function mapTransitionAuditAction(
  previousStatus: VerificationStatus,
  nextStatus: VerificationStatus
): AuditLogAction {
  if (nextStatus === VERIFICATION_STATUSES.VERIFIED) {
    return 'AGENCY_VERIFIED';
  }
  if (nextStatus === VERIFICATION_STATUSES.REJECTED) {
    return 'AGENCY_REJECTED';
  }
  if (
    previousStatus === VERIFICATION_STATUSES.PENDING &&
    nextStatus === VERIFICATION_STATUSES.UNDER_REVIEW
  ) {
    return 'AGENCY_VERIFICATION_STARTED';
  }
  return 'AGENCY_VERIFICATION_CHANGED';
}

export class AgencyService {
  constructor(
    private readonly repository: AgencyRepository = defaultAgencyRepository,
    private readonly auditService: AuditLogService = defaultAuditService,
    private readonly documentStorage: IAgencyDocumentStorageAdapter = unconfiguredDocumentStorageAdapter
  ) {}

  public getStatus(): { operational: boolean; module: string } {
    return { operational: true, module: 'agencies' };
  }

  private async verifyEligibleTravelAgencyProfile(accountId: string) {
    const profile = await this.repository.findBusinessProfileByAccountId(accountId);
    if (!profile) {
      throw new ForbiddenError('Business profile not found for authenticated account');
    }

    if (profile.businessType !== BUSINESS_TYPES.TRAVEL_AGENCY) {
      throw new ForbiddenError(
        'Only TRAVEL_AGENCY business accounts are eligible to register or manage an agency profile'
      );
    }

    return profile;
  }

  private async verifyLogoMediaOwnership(
    logoMediaId: string,
    accountId: string
  ): Promise<Types.ObjectId> {
    const media = await this.repository.findLogoMediaById(logoMediaId);
    if (!media || media.uploaderId.toString() !== accountId.toString()) {
      throw new NotFoundError('Referenced logo media asset not found');
    }
    return media._id;
  }

  /**
   * Registers an agency profile for an eligible TRAVEL_AGENCY business account.
   * Executes inside an ACID replica-set transaction with audit logging.
   */
  public async registerAgency(
    accountId: string,
    dto: CreateAgencyDTO,
    meta: AgencyRequestMeta = {}
  ): Promise<AgencyDTO> {
    const businessProfile = await this.verifyEligibleTravelAgencyProfile(accountId);

    const existingOwnAgency = await this.repository.findAgencyByAccountId(accountId);
    if (existingOwnAgency) {
      throw new ConflictError('An agency profile is already registered for this business account');
    }

    const normalizedRegNo = dto.registrationNumber.trim().toUpperCase();
    const existingRegNo = await this.repository.findAgencyByRegistrationNumber(normalizedRegNo);
    if (existingRegNo) {
      throw new ConflictError(
        'An agency with this official registration number already exists'
      );
    }

    let logoMediaObjectId: Types.ObjectId | null = null;
    if (dto.logoMediaId) {
      logoMediaObjectId = await this.verifyLogoMediaOwnership(dto.logoMediaId, accountId);
    }

    try {
      const createdAgency = await this.repository.runTransaction(async (session) => {
        const agency = await this.repository.createAgency(
          {
            accountId: new Types.ObjectId(accountId),
            businessProfileId: businessProfile._id as Types.ObjectId,
            agencyName: dto.agencyName.trim(),
            registrationNumber: normalizedRegNo,
            businessCategory: dto.businessCategory,
            description: dto.description.trim(),
            contactEmail: dto.contactEmail.trim().toLowerCase(),
            contactPhone: dto.contactPhone.trim(),
            website: dto.website ?? null,
            address: dto.address.trim(),
            district: dto.district,
            state: dto.state?.trim() || 'Kerala',
            pincode: dto.pincode.trim(),
            logoMediaId: logoMediaObjectId,
            verificationStatus: VERIFICATION_STATUSES.PENDING,
            verifiedAt: null,
            reviewedAt: null,
            reviewedBy: null,
            rejectionReason: null,
            documentsCount: 0,
          },
          session
        );

        await this.auditService.createLog(
          {
            adminAccountId: accountId,
            targetAccountId: accountId,
            targetEntity: 'AGENCY',
            targetId: agency._id,
            action: 'AGENCY_REGISTERED',
            reason: 'Business owner registered a travel agency profile',
            metadata: {
              ipAddress: meta.ipAddress,
              userAgent: meta.userAgent,
              afterState: {
                agencyId: agency._id.toString(),
                agencyName: agency.agencyName,
                registrationNumber: agency.registrationNumber,
                verificationStatus: agency.verificationStatus,
              },
            },
          },
          session
        );

        return agency;
      });

      return toAgencyDTO(createdAgency);
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        if (error.keyPattern?.registrationNumber) {
          throw new ConflictError(
            'An agency with this official registration number already exists'
          );
        }
        throw new ConflictError(
          'An agency profile is already registered for this business account'
        );
      }
      throw error;
    }
  }

  /**
   * Retrieves the authenticated business owner's agency profile and safe document metadata.
   */
  public async getOwnAgency(accountId: string): Promise<AgencyWithDocumentsDTO> {
    await this.verifyEligibleTravelAgencyProfile(accountId);

    const agency = await this.repository.findAgencyByAccountId(accountId);
    if (!agency) {
      throw new NotFoundError('Agency profile not found for this business account');
    }

    const docs = await this.repository.findDocumentsByAgencyId(agency._id.toString());

    return {
      agency: toAgencyDTO(agency),
      documents: docs.map(toAgencyDocumentDTO),
    };
  }

  /**
   * Updates the authenticated business owner's agency profile.
   * Never allows verificationStatus, accountId, or ownership tampering.
   */
  public async updateOwnAgency(
    accountId: string,
    dto: UpdateAgencyDTO,
    meta: AgencyRequestMeta = {}
  ): Promise<AgencyDTO> {
    await this.verifyEligibleTravelAgencyProfile(accountId);

    const existing = await this.repository.findAgencyByAccountId(accountId);
    if (!existing) {
      throw new NotFoundError('Agency profile not found for this business account');
    }

    // Defense-in-depth strip even after Zod .strict()
    const sanitized = OwnershipService.sanitizeOwnershipFields(
      dto as Record<string, unknown>,
      [
        'accountId',
        'businessProfileId',
        'ownerId',
        'accountType',
        'role',
        'permissions',
        'verificationStatus',
        'verifiedAt',
        'reviewedAt',
        'reviewedBy',
        'rejectionReason',
        'documentsCount',
      ]
    ) as UpdateAgencyDTO;

    const updates: Partial<IAgencyDocument> = {};
    if (sanitized.agencyName !== undefined) updates.agencyName = sanitized.agencyName.trim();
    if (sanitized.businessCategory !== undefined) {
      updates.businessCategory = sanitized.businessCategory;
    }
    if (sanitized.description !== undefined) updates.description = sanitized.description.trim();
    if (sanitized.contactEmail !== undefined) {
      updates.contactEmail = sanitized.contactEmail.trim().toLowerCase();
    }
    if (sanitized.contactPhone !== undefined) {
      updates.contactPhone = sanitized.contactPhone.trim();
    }
    if (sanitized.website !== undefined) updates.website = sanitized.website;
    if (sanitized.address !== undefined) updates.address = sanitized.address.trim();
    if (sanitized.district !== undefined) updates.district = sanitized.district;
    if (sanitized.state !== undefined) updates.state = sanitized.state.trim();
    if (sanitized.pincode !== undefined) updates.pincode = sanitized.pincode.trim();

    if (sanitized.registrationNumber !== undefined) {
      const normalizedRegNo = sanitized.registrationNumber.trim().toUpperCase();
      if (normalizedRegNo !== existing.registrationNumber) {
        const duplicateRegNo = await this.repository.findAgencyByRegistrationNumber(
          normalizedRegNo,
          existing._id.toString()
        );
        if (duplicateRegNo) {
          throw new ConflictError(
            'An agency with this official registration number already exists'
          );
        }
      }
      updates.registrationNumber = normalizedRegNo;
    }

    if (sanitized.logoMediaId !== undefined) {
      updates.logoMediaId = sanitized.logoMediaId
        ? await this.verifyLogoMediaOwnership(sanitized.logoMediaId, accountId)
        : null;
    }

    try {
      const updatedAgency = await this.repository.runTransaction(async (session) => {
        const updated = await this.repository.updateAgencyByAccount(
          existing._id.toString(),
          accountId,
          updates,
          session
        );
        if (!updated) {
          throw new NotFoundError('Agency profile not found');
        }

        await this.auditService.createLog(
          {
            adminAccountId: accountId,
            targetAccountId: accountId,
            targetEntity: 'AGENCY',
            targetId: updated._id,
            action: 'AGENCY_UPDATED',
            reason: 'Business owner updated agency profile',
            metadata: {
              ipAddress: meta.ipAddress,
              userAgent: meta.userAgent,
              beforeState: {
                agencyName: existing.agencyName,
                registrationNumber: existing.registrationNumber,
                district: existing.district,
                verificationStatus: existing.verificationStatus,
              },
              afterState: {
                agencyName: updated.agencyName,
                registrationNumber: updated.registrationNumber,
                district: updated.district,
                verificationStatus: updated.verificationStatus,
              },
            },
          },
          session
        );

        return updated;
      });

      return toAgencyDTO(updatedAgency);
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictError(
          'An agency with this official registration number already exists'
        );
      }
      throw error;
    }
  }

  /**
   * Registers/uploads a private verification document for the authenticated owner's agency.
   * Validates MIME allowlist, max file size, and actual binary magic-byte file signature.
   * Separates metadata tracking from external binary storage availability.
   */
  public async uploadAgencyDocument(
    accountId: string,
    dto: UploadAgencyDocumentDTO,
    meta: AgencyRequestMeta = {}
  ): Promise<AgencyDocumentDTO> {
    await this.verifyEligibleTravelAgencyProfile(accountId);

    const agency = await this.repository.findAgencyByAccountId(accountId);
    if (!agency) {
      throw new NotFoundError(
        'Agency profile must be registered before submitting verification documents'
      );
    }

    if (dto.fileSizeBytes <= 0 || dto.fileSizeBytes > MAX_AGENCY_DOCUMENT_SIZE_BYTES) {
      throw new ValidationError(
        `Document file size must be between 1 byte and ${MAX_AGENCY_DOCUMENT_SIZE_BYTES} bytes (5 MB)`,
        [{ field: 'fileSizeBytes', message: 'Document exceeds strict maximum size limit' }]
      );
    }

    const sanitizedFileName = sanitizeDocumentFileName(dto.fileName);
    const decoded = decodeDocumentSignaturePayload({
      fileHeaderBase64: dto.fileHeaderBase64,
      fileSignatureHex: dto.fileSignatureHex,
      fileContentBase64: dto.fileContentBase64,
    });

    if (decoded.fullContentBuffer && decoded.fullContentBuffer.length !== dto.fileSizeBytes) {
      throw new ValidationError(
        'Declared fileSizeBytes does not match actual binary file size',
        [{ field: 'fileSizeBytes', message: 'Mismatch between declared and actual byte size' }]
      );
    }

    // Validate actual binary file signature against declared MIME type
    assertValidFileSignature(decoded.headerBuffer, dto.mimeType);

    // Server-generated unpredictable private object storage key
    const storageKey = generatePrivateStorageKey(agency._id.toString(), dto.mimeType);

    // Separate metadata registration from completed binary upload when storage adapter is unconfigured
    let uploadStatus: typeof AGENCY_DOCUMENT_UPLOAD_STATUSES[keyof typeof AGENCY_DOCUMENT_UPLOAD_STATUSES] =
      AGENCY_DOCUMENT_UPLOAD_STATUSES.METADATA_REGISTERED;
    let storageProvider: 'NONE' | 'LOCAL' | 'S3' | 'TEST_STORAGE' = 'NONE';

    if (
      this.documentStorage.isConfigured &&
      this.documentStorage.provider &&
      decoded.fullContentBuffer
    ) {
      await this.documentStorage.provider.uploadFile(
        decoded.fullContentBuffer,
        storageKey,
        dto.mimeType
      );
      uploadStatus = AGENCY_DOCUMENT_UPLOAD_STATUSES.STORED;
      storageProvider = this.documentStorage.providerName;
    }

    const createdDoc = await this.repository.runTransaction(async (session) => {
      const doc = await this.repository.createAgencyDocument(
        {
          agencyId: agency._id,
          accountId: new Types.ObjectId(accountId),
          documentType: dto.documentType,
          fileName: sanitizedFileName,
          mimeType: dto.mimeType,
          fileSizeBytes: dto.fileSizeBytes,
          storageKey,
          storageProvider,
          uploadStatus,
          checksumSha256: decoded.checksumSha256,
        },
        session
      );

      await this.repository.adjustDocumentsCount(agency._id, 1, session);

      await this.auditService.createLog(
        {
          adminAccountId: accountId,
          targetAccountId: accountId,
          targetEntity: 'AGENCY_DOCUMENT',
          targetId: doc._id,
          action: 'AGENCY_DOCUMENT_UPLOADED',
          reason: `Business owner submitted verification document (${dto.documentType})`,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            agencyId: agency._id.toString(),
            documentId: doc._id.toString(),
            documentType: dto.documentType,
            mimeType: dto.mimeType,
            fileSizeBytes: dto.fileSizeBytes,
            uploadStatus,
          },
        },
        session
      );

      return doc;
    });

    return toAgencyDocumentDTO(createdDoc);
  }

  /**
   * Deletes an agency verification document strictly owned by the authenticated account.
   */
  public async deleteAgencyDocument(
    accountId: string,
    documentId: string,
    meta: AgencyRequestMeta = {}
  ): Promise<{ deletedDocumentId: string }> {
    await this.verifyEligibleTravelAgencyProfile(accountId);

    const existingDoc = await this.repository.findDocumentByIdAndAccount(documentId, accountId);
    if (!existingDoc) {
      // Conceal whether documentId belongs to another business (BOLA defense)
      throw new NotFoundError('Verification document not found');
    }

    await this.repository.runTransaction(async (session) => {
      const deleted = await this.repository.deleteDocumentByIdAndAccount(
        documentId,
        accountId,
        session
      );
      if (!deleted) {
        throw new NotFoundError('Verification document not found');
      }

      await this.repository.adjustDocumentsCount(deleted.agencyId, -1, session);

      await this.auditService.createLog(
        {
          adminAccountId: accountId,
          targetAccountId: accountId,
          targetEntity: 'AGENCY_DOCUMENT',
          targetId: deleted._id,
          action: 'AGENCY_DOCUMENT_DELETED',
          reason: `Business owner removed verification document (${deleted.documentType})`,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            agencyId: deleted.agencyId.toString(),
            documentId: deleted._id.toString(),
            documentType: deleted.documentType,
          },
        },
        session
      );
    });

    return { deletedDocumentId: existingDoc._id.toString() };
  }

  // --- Admin Agency Verification Operations ---

  public async adminListAgencies(
    query: AdminListAgenciesQuery
  ): Promise<AdminPaginatedAgenciesResult> {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 100) : 20;
    const skip = (page - 1) * limit;

    const filter: FilterQuery<IAgencyDocument> = {};
    if (query.verificationStatus) filter.verificationStatus = query.verificationStatus;
    if (query.district) filter.district = query.district;
    if (query.businessCategory) filter.businessCategory = query.businessCategory;

    if (query.search && query.search.trim().length > 0) {
      const escaped = escapeRegex(query.search.trim());
      filter.$or = [
        { agencyName: { $regex: escaped, $options: 'i' } },
        { registrationNumber: { $regex: escaped, $options: 'i' } },
      ];
    }

    const sortField = query.sortBy || 'createdAt';
    const sortDir = query.sortOrder === 'asc' ? 1 : -1;

    const [total, docs] = await Promise.all([
      this.repository.countAgencies(filter),
      this.repository.listAgencies(filter, { [sortField]: sortDir }, skip, limit),
    ]);

    const totalPages = Math.ceil(total / limit) || 1;

    return {
      agencies: docs.map(toAdminSummaryDTO),
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    };
  }

  public async adminGetAgencyDetails(agencyId: string): Promise<AdminAgencyDetailsDTO> {
    if (!Types.ObjectId.isValid(agencyId)) {
      throw new NotFoundError('Agency not found');
    }

    const agency = await this.repository.findAgencyById(agencyId);
    if (!agency) {
      throw new NotFoundError('Agency not found');
    }

    const [businessProfile, docs] = await Promise.all([
      this.repository.findBusinessProfileById(agency.businessProfileId),
      this.repository.findDocumentsByAgencyId(agency._id.toString()),
    ]);

    return {
      agency: toAgencyDTO(agency),
      businessProfile: businessProfile
        ? {
            id: businessProfile._id.toString(),
            businessName: businessProfile.businessName,
            businessType: businessProfile.businessType,
            contactNumber: businessProfile.contactNumber,
            verificationStatus: businessProfile.verificationStatus,
          }
        : null,
      documents: docs.map(toAgencyDocumentDTO),
    };
  }

  /**
   * Executes an admin verification review using conditional atomic updates and an ACID replica-set transaction
   * synchronizing Agency, BusinessProfile, and AuditLog atomically.
   */
  public async adminReviewAgency(
    adminAccountId: string,
    agencyId: string,
    dto: AdminReviewAgencyDTO,
    meta: AgencyRequestMeta = {}
  ): Promise<AgencyDTO> {
    if (!Types.ObjectId.isValid(agencyId)) {
      throw new NotFoundError('Agency not found');
    }

    const agency = await this.repository.findAgencyById(agencyId);
    if (!agency) {
      throw new NotFoundError('Agency not found');
    }

    // Prevent self-verification / privilege self-escalation
    if (agency.accountId.toString() === adminAccountId.toString()) {
      throw new ForbiddenError('Administrators cannot review their own business agency');
    }

    const currentStatus = agency.verificationStatus;
    const nextStatus = dto.status;

    if (nextStatus === currentStatus) {
      throw new ConflictError(`Agency is already in ${currentStatus} verification status`);
    }

    const allowedNext = ALLOWED_AGENCY_VERIFICATION_TRANSITIONS[currentStatus] || [];
    if (!allowedNext.includes(nextStatus)) {
      throw new UnprocessableEntityError(
        `Invalid verification status transition from ${currentStatus} to ${nextStatus}`
      );
    }

    const trimmedReason = dto.rejectionReason?.trim() || null;
    if (
      nextStatus === VERIFICATION_STATUSES.REJECTED &&
      (!trimmedReason || trimmedReason.length < 5)
    ) {
      throw new ValidationError(
        'A meaningful rejectionReason (at least 5 characters) is required when rejecting an agency',
        [{ field: 'rejectionReason', message: 'Rejection reason is required' }]
      );
    }

    const now = new Date();
    const adminObjectId = new Types.ObjectId(adminAccountId);
    const verifiedAt = nextStatus === VERIFICATION_STATUSES.VERIFIED ? now : null;
    const rejectionReason =
      nextStatus === VERIFICATION_STATUSES.REJECTED ? trimmedReason : null;

    const updatedAgency = await this.repository.runTransaction(async (session) => {
      const updated = await this.repository.conditionalUpdateVerification(
        agencyId,
        currentStatus,
        {
          verificationStatus: nextStatus,
          verifiedAt,
          reviewedAt: now,
          reviewedBy: adminObjectId,
          rejectionReason,
        },
        session
      );

      if (!updated) {
        throw new ConflictError(
          'Agency verification state was modified concurrently. Please refresh and try again.'
        );
      }

      const syncedProfile = await this.repository.syncBusinessProfileVerification(
        updated.businessProfileId,
        {
          verificationStatus: nextStatus,
          verifiedAt,
          reviewedAt: now,
          reviewedBy: adminObjectId,
          rejectionReason,
        },
        session
      );

      if (!syncedProfile) {
        throw new NotFoundError('Associated business profile not found for verification sync');
      }

      const auditReason =
        rejectionReason ||
        dto.notes?.trim() ||
        `Admin transitioned agency verification status from ${currentStatus} to ${nextStatus}`;

      await this.auditService.createLog(
        {
          adminAccountId,
          targetAccountId: updated.accountId,
          targetEntity: 'AGENCY',
          targetId: updated._id,
          action: mapTransitionAuditAction(currentStatus, nextStatus),
          reason: auditReason,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            agencyId: updated._id.toString(),
            previousStatus: currentStatus,
            newStatus: nextStatus,
            beforeState: { verificationStatus: currentStatus },
            afterState: {
              verificationStatus: nextStatus,
              rejectionReason,
            },
          },
        },
        session
      );

      return updated;
    });

    return toAgencyDTO(updatedAgency);
  }
}

export const agencyService = new AgencyService();
