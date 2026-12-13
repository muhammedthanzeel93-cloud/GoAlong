import { Types } from 'mongoose';
import {
  ACCOUNT_STATUSES,
  ELIGIBLE_PROPERTY_BUSINESS_TYPES,
  PROPERTY_STATUSES,
  VERIFICATION_STATUSES,
} from '@keram/constants';
import {
  MAX_FILE_SIZE_BYTES,
  SUPPORTED_IMAGE_MIME_TYPES,
} from '../media/media.types.js';
import {
  AuditLogService,
  auditLogService as defaultAuditService,
} from '../audit/audit-log.service.js';
import type { IBusinessProfileDocument } from '../users/business-profile.model.js';
import { OwnershipService } from '../../shared/utils/ownership.util.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from '../../shared/errors/index.js';
import {
  PropertyRepository,
  propertyRepository as defaultPropertyRepo,
} from './property.repository.js';
import {
  EDITABLE_PROPERTY_STATUSES,
  SUBMITTABLE_PROPERTY_STATUSES,
  type AdminListPropertiesQuery,
  type AdminPropertyDetailDTO,
  type AdminPropertySummaryDTO,
  type AdminReviewPropertyDTO,
  type BusinessListPropertiesQuery,
  type BusinessPropertyDTO,
  type CreatePropertyDTO,
  type IPropertyDocument,
  type NearbyPropertiesQuery,
  type NearbyPropertiesResult,
  type PaginatedPropertiesResult,
  type PropertyRequestMeta,
  type PublicPropertiesQuery,
  type PublicPropertyDetailDTO,
  type PublicPropertySummaryDTO,
  type UpdatePropertyDTO,
} from './property.types.js';

interface MongoDuplicateError extends Error {
  code?: number;
}

function isMongoDuplicateKeyError(err: unknown): err is MongoDuplicateError {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: number }).code === 11000
  );
}

function slugifyName(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 120) || 'accommodation-property'
  );
}

const PROTECTED_PROPERTY_FIELDS = [
  'businessProfileId',
  'accountId',
  'ownerId',
  'createdBy',
  'updatedBy',
  'status',
  'publishedAt',
  'submittedAt',
  'reviewedAt',
  'reviewedBy',
  'rejectionReason',
  'deletedAt',
];

function toBusinessPropertyDTO(doc: IPropertyDocument): BusinessPropertyDTO {
  return {
    id: doc._id.toString(),
    businessProfileId: doc.businessProfileId.toString(),
    accountId: doc.accountId.toString(),
    createdBy: doc.createdBy.toString(),
    updatedBy: doc.updatedBy.toString(),
    name: doc.name,
    slug: doc.slug,
    propertyType: doc.propertyType,
    shortDescription: doc.shortDescription,
    description: doc.description,
    address: doc.address,
    district: doc.district,
    city: doc.city,
    state: doc.state,
    postalCode: doc.postalCode,
    location: doc.location,
    contactPhone: doc.contactPhone,
    contactEmail: doc.contactEmail,
    website: doc.website ?? null,
    facilities: doc.facilities || [],
    coverMediaId: doc.coverMediaId.toString(),
    galleryMediaIds: (doc.galleryMediaIds || []).map((id) => id.toString()),
    status: doc.status,
    submittedAt: doc.submittedAt ?? null,
    publishedAt: doc.publishedAt ?? null,
    reviewedAt: doc.reviewedAt ?? null,
    reviewedBy: doc.reviewedBy ? doc.reviewedBy.toString() : null,
    rejectionReason: doc.rejectionReason ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function toAdminPropertySummaryDTO(
  doc: IPropertyDocument & { businessName?: string }
): AdminPropertySummaryDTO {
  return {
    id: doc._id.toString(),
    name: doc.name,
    slug: doc.slug,
    propertyType: doc.propertyType,
    businessProfileId: doc.businessProfileId.toString(),
    businessName: doc.businessName,
    district: doc.district,
    city: doc.city,
    status: doc.status,
    submittedAt: doc.submittedAt ?? null,
    publishedAt: doc.publishedAt ?? null,
    reviewedAt: doc.reviewedAt ?? null,
    rejectionReason: doc.rejectionReason ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export class PropertyService {
  constructor(
    private readonly repository: PropertyRepository = defaultPropertyRepo,
    private readonly auditService: AuditLogService = defaultAuditService
  ) {}

  private async generateUniqueSlug(name: string, excludePropertyId?: string): Promise<string> {
    const base = slugifyName(name);
    if (!(await this.repository.slugExists(base, excludePropertyId))) {
      return base;
    }

    for (let attempt = 1; attempt <= 10; attempt++) {
      const candidate = `${base}-${attempt + 1}`;
      if (!(await this.repository.slugExists(candidate, excludePropertyId))) {
        return candidate;
      }
    }

    return `${base}-${Date.now().toString(36)}`;
  }

  private assertEligibleVerifiedBusiness(
    businessProfile: IBusinessProfileDocument | undefined
  ): IBusinessProfileDocument {
    if (!businessProfile) {
      throw new ForbiddenError('Verified accommodation business profile is required');
    }

    if (
      !(ELIGIBLE_PROPERTY_BUSINESS_TYPES as readonly string[]).includes(
        businessProfile.businessType
      )
    ) {
      throw new ForbiddenError(
        `Business type '${businessProfile.businessType}' is not eligible to manage accommodation properties`
      );
    }

    if (businessProfile.verificationStatus !== VERIFICATION_STATUSES.VERIFIED) {
      throw new ForbiddenError(
        `Verified business profile required. Current verification status: ${businessProfile.verificationStatus}`
      );
    }

    return businessProfile;
  }

  private assertValidCoordinates(location: { type: string; coordinates: [number, number] }): void {
    if (!location || location.type !== 'Point' || !Array.isArray(location.coordinates)) {
      throw new ValidationError('Invalid GeoJSON location object', [
        { field: 'location', message: 'Location must be a GeoJSON Point' },
      ]);
    }
    if (location.coordinates.length !== 2) {
      throw new ValidationError('GeoJSON coordinates must contain [longitude, latitude]', [
        { field: 'location.coordinates', message: 'Exactly 2 numeric coordinates required' },
      ]);
    }
    const [lon, lat] = location.coordinates;
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
      throw new ValidationError('Longitude must be between -180 and 180', [
        { field: 'location.coordinates[0]', message: 'Invalid longitude value' },
      ]);
    }
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      throw new ValidationError('Latitude must be between -90 and 90', [
        { field: 'location.coordinates[1]', message: 'Invalid latitude value' },
      ]);
    }
  }

  /**
   * Validates media existence, caller ownership, allowed image MIME type, size limit, and forbids private BUSINESS_DOCUMENT exposure.
   */
  private async validateMediaOwnership(
    accountId: string,
    coverMediaId: string,
    galleryMediaIds: string[]
  ): Promise<void> {
    if (new Set(galleryMediaIds).size !== galleryMediaIds.length) {
      throw new ValidationError('Duplicate media IDs are not permitted in galleryMediaIds', [
        { field: 'galleryMediaIds', message: 'galleryMediaIds must contain unique IDs' },
      ]);
    }

    const allMediaIds = Array.from(new Set([coverMediaId, ...galleryMediaIds]));
    const foundMedia = await this.repository.findMediaByIds(allMediaIds);

    if (foundMedia.length !== allMediaIds.length) {
      const foundSet = new Set(foundMedia.map((m) => m._id.toString()));
      const missing = allMediaIds.filter((id) => !foundSet.has(id));
      throw new UnprocessableEntityError(
        `Referenced media asset not found or unavailable: ${missing.join(', ')}`
      );
    }

    for (const media of foundMedia) {
      if (media.uploaderId.toString() !== accountId.toString()) {
        throw new ForbiddenError(
          `You do not have permission to attach media owned by another account (${media._id.toString()})`
        );
      }

      if (media.entityType === 'BUSINESS_DOCUMENT') {
        throw new UnprocessableEntityError(
          `Private business verification documents cannot be attached to public property listings (${media._id.toString()})`
        );
      }

      if (!SUPPORTED_IMAGE_MIME_TYPES.includes(media.mimeType)) {
        throw new ValidationError(
          `Unsupported image MIME type for property media: ${media.mimeType}`
        );
      }

      if (media.fileSizeBytes > MAX_FILE_SIZE_BYTES) {
        throw new ValidationError('Media file size exceeds maximum allowed size (5 MB)');
      }
    }
  }

  // --- 1. Business Property Management Operations ---

  public async createProperty(
    accountId: string,
    businessProfileInput: IBusinessProfileDocument,
    dto: CreatePropertyDTO,
    meta: PropertyRequestMeta = {}
  ): Promise<BusinessPropertyDTO> {
    const businessProfile = this.assertEligibleVerifiedBusiness(businessProfileInput);
    const sanitized = OwnershipService.sanitizeOwnershipFields(
      dto as unknown as Record<string, unknown>,
      PROTECTED_PROPERTY_FIELDS
    ) as unknown as CreatePropertyDTO;

    this.assertValidCoordinates(sanitized.location);
    await this.validateMediaOwnership(
      accountId,
      sanitized.coverMediaId,
      sanitized.galleryMediaIds || []
    );

    const slug = await this.generateUniqueSlug(sanitized.name);
    const accountObjectId = new Types.ObjectId(accountId);

    try {
      const created = await this.repository.runTransaction(async (session) => {
        const property = await this.repository.createProperty(
          {
            businessProfileId: businessProfile._id,
            accountId: businessProfile.accountId,
            createdBy: accountObjectId,
            updatedBy: accountObjectId,
            name: sanitized.name.trim(),
            slug,
            propertyType: sanitized.propertyType,
            shortDescription: sanitized.shortDescription.trim(),
            description: sanitized.description.trim(),
            address: sanitized.address.trim(),
            district: sanitized.district,
            city: sanitized.city.trim(),
            state: sanitized.state?.trim() || 'Kerala',
            postalCode: sanitized.postalCode.trim(),
            location: {
              type: 'Point',
              coordinates: [sanitized.location.coordinates[0], sanitized.location.coordinates[1]],
            },
            contactPhone: sanitized.contactPhone.trim(),
            contactEmail: sanitized.contactEmail.trim().toLowerCase(),
            website: sanitized.website ?? null,
            facilities: sanitized.facilities || [],
            coverMediaId: new Types.ObjectId(sanitized.coverMediaId),
            galleryMediaIds: (sanitized.galleryMediaIds || []).map(
              (id) => new Types.ObjectId(id)
            ),
            status: PROPERTY_STATUSES.DRAFT,
            submittedAt: null,
            publishedAt: null,
            reviewedAt: null,
            reviewedBy: null,
            rejectionReason: null,
            deletedAt: null,
          },
          session
        );

        await this.auditService.createLog(
          {
            adminAccountId: accountId,
            targetAccountId: accountId,
            targetEntity: 'PROPERTY',
            targetId: property._id,
            action: 'PROPERTY_CREATED',
            reason: `Business created draft property '${property.name}'`,
            metadata: {
              ipAddress: meta.ipAddress,
              userAgent: meta.userAgent,
              businessProfileId: businessProfile._id.toString(),
              propertyId: property._id.toString(),
              afterState: {
                name: property.name,
                slug: property.slug,
                propertyType: property.propertyType,
                status: property.status,
              },
            },
          },
          session
        );

        return property;
      });

      return toBusinessPropertyDTO(created);
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictError('A property with this slug already exists');
      }
      throw error;
    }
  }

  public async listOwnProperties(
    businessProfile: IBusinessProfileDocument,
    query: BusinessListPropertiesQuery
  ): Promise<PaginatedPropertiesResult<BusinessPropertyDTO>> {
    this.assertEligibleVerifiedBusiness(businessProfile);
    const { items, total, page, limit } = await this.repository.findBusinessProperties(
      businessProfile._id,
      query
    );
    const totalPages = Math.ceil(total / limit) || 1;
    return {
      items: items.map(toBusinessPropertyDTO),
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

  public async getOwnProperty(
    businessProfile: IBusinessProfileDocument,
    propertyId: string
  ): Promise<BusinessPropertyDTO> {
    this.assertEligibleVerifiedBusiness(businessProfile);
    const property = await this.repository.findByIdAndBusinessProfile(
      propertyId,
      businessProfile._id
    );
    if (!property) {
      throw new NotFoundError('Property not found');
    }
    return toBusinessPropertyDTO(property);
  }

  public async updateOwnProperty(
    accountId: string,
    businessProfile: IBusinessProfileDocument,
    propertyId: string,
    dto: UpdatePropertyDTO,
    meta: PropertyRequestMeta = {}
  ): Promise<BusinessPropertyDTO> {
    const verifiedProfile = this.assertEligibleVerifiedBusiness(businessProfile);
    const existing = await this.repository.findByIdAndBusinessProfile(
      propertyId,
      verifiedProfile._id
    );
    if (!existing) {
      throw new NotFoundError('Property not found');
    }

    if (!EDITABLE_PROPERTY_STATUSES.includes(existing.status)) {
      throw new UnprocessableEntityError(
        `Cannot modify property in '${existing.status}' status. Only DRAFT or REJECTED properties can be edited.`
      );
    }

    const sanitized = OwnershipService.sanitizeOwnershipFields(
      dto as unknown as Record<string, unknown>,
      PROTECTED_PROPERTY_FIELDS
    ) as UpdatePropertyDTO;

    const updates: Record<string, unknown> = {
      updatedBy: new Types.ObjectId(accountId),
    };

    if (existing.status === PROPERTY_STATUSES.REJECTED) {
      // Per Day 21 state machine: editing a REJECTED property transitions REJECTED -> DRAFT
      updates.status = PROPERTY_STATUSES.DRAFT;
      updates.rejectionReason = null;
      updates.reviewedAt = null;
      updates.reviewedBy = null;
    }

    if (sanitized.location !== undefined) {
      this.assertValidCoordinates(sanitized.location);
      updates.location = {
        type: 'Point',
        coordinates: [sanitized.location.coordinates[0], sanitized.location.coordinates[1]],
      };
    }

    if (sanitized.coverMediaId !== undefined || sanitized.galleryMediaIds !== undefined) {
      const effectiveCover = sanitized.coverMediaId ?? existing.coverMediaId.toString();
      const effectiveGallery =
        sanitized.galleryMediaIds ?? existing.galleryMediaIds.map((id) => id.toString());
      await this.validateMediaOwnership(accountId, effectiveCover, effectiveGallery);
      if (sanitized.coverMediaId !== undefined) {
        updates.coverMediaId = new Types.ObjectId(sanitized.coverMediaId);
      }
      if (sanitized.galleryMediaIds !== undefined) {
        updates.galleryMediaIds = sanitized.galleryMediaIds.map((id) => new Types.ObjectId(id));
      }
    }

    if (sanitized.name !== undefined && sanitized.name.trim() !== existing.name) {
      updates.name = sanitized.name.trim();
      updates.slug = await this.generateUniqueSlug(sanitized.name, existing._id.toString());
    }

    if (sanitized.propertyType !== undefined) updates.propertyType = sanitized.propertyType;
    if (sanitized.shortDescription !== undefined) {
      updates.shortDescription = sanitized.shortDescription.trim();
    }
    if (sanitized.description !== undefined) updates.description = sanitized.description.trim();
    if (sanitized.address !== undefined) updates.address = sanitized.address.trim();
    if (sanitized.district !== undefined) updates.district = sanitized.district;
    if (sanitized.city !== undefined) updates.city = sanitized.city.trim();
    if (sanitized.state !== undefined) updates.state = sanitized.state.trim();
    if (sanitized.postalCode !== undefined) updates.postalCode = sanitized.postalCode.trim();
    if (sanitized.contactPhone !== undefined) updates.contactPhone = sanitized.contactPhone.trim();
    if (sanitized.contactEmail !== undefined) {
      updates.contactEmail = sanitized.contactEmail.trim().toLowerCase();
    }
    if (sanitized.website !== undefined) updates.website = sanitized.website ?? null;
    if (sanitized.facilities !== undefined) updates.facilities = sanitized.facilities;

    const updated = await this.repository.runTransaction(async (session) => {
      const res = await this.repository.updateByIdAndBusinessProfileConditional(
        propertyId,
        verifiedProfile._id,
        EDITABLE_PROPERTY_STATUSES,
        updates,
        session
      );

      if (!res) {
        throw new ConflictError(
          'Property could not be updated because its status changed concurrently'
        );
      }

      await this.auditService.createLog(
        {
          adminAccountId: accountId,
          targetAccountId: accountId,
          targetEntity: 'PROPERTY',
          targetId: res._id,
          action: 'PROPERTY_UPDATED',
          reason: `Business updated property '${res.name}'`,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            businessProfileId: verifiedProfile._id.toString(),
            propertyId: res._id.toString(),
            beforeState: {
              name: existing.name,
              status: existing.status,
            },
            afterState: {
              name: res.name,
              status: res.status,
            },
          },
        },
        session
      );

      return res;
    });

    return toBusinessPropertyDTO(updated);
  }

  public async submitPropertyForReview(
    accountId: string,
    businessProfile: IBusinessProfileDocument,
    propertyId: string,
    meta: PropertyRequestMeta = {}
  ): Promise<BusinessPropertyDTO> {
    const verifiedProfile = this.assertEligibleVerifiedBusiness(businessProfile);
    const existing = await this.repository.findByIdAndBusinessProfile(
      propertyId,
      verifiedProfile._id
    );
    if (!existing) {
      throw new NotFoundError('Property not found');
    }

    if (existing.status === PROPERTY_STATUSES.PENDING_REVIEW) {
      throw new ConflictError('Property is already pending administrative review');
    }

    if (!SUBMITTABLE_PROPERTY_STATUSES.includes(existing.status)) {
      throw new UnprocessableEntityError(
        `Cannot submit property in '${existing.status}' status for review. Only DRAFT properties can be submitted.`
      );
    }

    const updated = await this.repository.runTransaction(async (session) => {
      const res = await this.repository.updateByIdAndBusinessProfileConditional(
        propertyId,
        verifiedProfile._id,
        SUBMITTABLE_PROPERTY_STATUSES,
        {
          status: PROPERTY_STATUSES.PENDING_REVIEW,
          submittedAt: new Date(),
          rejectionReason: null,
          updatedBy: new Types.ObjectId(accountId),
        },
        session
      );

      if (!res) {
        throw new ConflictError('Property review submission conflicted with a concurrent update');
      }

      await this.auditService.createLog(
        {
          adminAccountId: accountId,
          targetAccountId: accountId,
          targetEntity: 'PROPERTY',
          targetId: res._id,
          action: 'PROPERTY_SUBMITTED_FOR_REVIEW',
          reason: `Business submitted property '${res.name}' for review`,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            businessProfileId: verifiedProfile._id.toString(),
            propertyId: res._id.toString(),
            previousStatus: existing.status,
            newStatus: PROPERTY_STATUSES.PENDING_REVIEW,
          },
        },
        session
      );

      return res;
    });

    return toBusinessPropertyDTO(updated);
  }

  public async archiveOwnProperty(
    accountId: string,
    businessProfile: IBusinessProfileDocument,
    propertyId: string,
    meta: PropertyRequestMeta = {}
  ): Promise<{ archivedPropertyId: string }> {
    const verifiedProfile = this.assertEligibleVerifiedBusiness(businessProfile);
    const existing = await this.repository.findByIdAndBusinessProfile(
      propertyId,
      verifiedProfile._id
    );
    if (!existing) {
      throw new NotFoundError('Property not found');
    }

    await this.repository.runTransaction(async (session) => {
      const archived = await this.repository.softArchiveByIdAndBusinessProfile(
        propertyId,
        verifiedProfile._id,
        new Types.ObjectId(accountId),
        session
      );

      if (!archived) {
        throw new NotFoundError('Property not found');
      }

      await this.auditService.createLog(
        {
          adminAccountId: accountId,
          targetAccountId: accountId,
          targetEntity: 'PROPERTY',
          targetId: archived._id,
          action: 'PROPERTY_ARCHIVED',
          reason: `Business archived property '${existing.name}'`,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            businessProfileId: verifiedProfile._id.toString(),
            propertyId: archived._id.toString(),
            previousStatus: existing.status,
            newStatus: PROPERTY_STATUSES.ARCHIVED,
          },
        },
        session
      );
    });

    return { archivedPropertyId: existing._id.toString() };
  }

  // --- 2. Public Discovery Operations ---

  public async listPublicProperties(
    query: PublicPropertiesQuery
  ): Promise<PaginatedPropertiesResult<PublicPropertySummaryDTO>> {
    return this.repository.findPublicProperties(query);
  }

  public async findNearbyPublicProperties(
    query: NearbyPropertiesQuery
  ): Promise<NearbyPropertiesResult> {
    if (query.latitude < -90 || query.latitude > 90) {
      throw new ValidationError('Latitude must be between -90 and 90', [
        { field: 'latitude', message: 'Invalid latitude' },
      ]);
    }
    if (query.longitude < -180 || query.longitude > 180) {
      throw new ValidationError('Longitude must be between -180 and 180', [
        { field: 'longitude', message: 'Invalid longitude' },
      ]);
    }
    if (query.radius <= 0 || query.radius > 100) {
      throw new ValidationError('Search radius must be between 0.5 and 100 km', [
        { field: 'radius', message: 'Radius out of allowed bounds' },
      ]);
    }

    return this.repository.findNearbyPublicProperties(query);
  }

  public async getPublicPropertyBySlug(slug: string): Promise<PublicPropertyDetailDTO> {
    const property = await this.repository.findPublicBySlug(slug);
    if (!property) {
      throw new NotFoundError('Property not found');
    }
    return property;
  }

  // --- 3. Admin Moderation Operations ---

  public async adminListProperties(
    query: AdminListPropertiesQuery
  ): Promise<PaginatedPropertiesResult<AdminPropertySummaryDTO>> {
    const { items, total, page, limit } = await this.repository.findAdminProperties(query);
    const totalPages = Math.ceil(total / limit) || 1;
    return {
      items: items.map(toAdminPropertySummaryDTO),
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

  public async adminGetPropertyById(propertyId: string): Promise<AdminPropertyDetailDTO> {
    const property = await this.repository.findById(propertyId, true);
    if (!property) {
      throw new NotFoundError('Property not found');
    }

    const business = await this.repository.findBusinessProfileById(property.businessProfileId);

    return {
      property: toBusinessPropertyDTO(property),
      business: business
        ? {
            id: business._id.toString(),
            businessName: business.businessName,
            businessType: business.businessType,
            verificationStatus: business.verificationStatus,
          }
        : null,
    };
  }

  public async adminReviewProperty(
    adminId: string,
    propertyId: string,
    dto: AdminReviewPropertyDTO,
    meta: PropertyRequestMeta = {}
  ): Promise<BusinessPropertyDTO> {
    const property = await this.repository.findById(propertyId, false);
    if (!property) {
      throw new NotFoundError('Property not found');
    }

    const business = await this.repository.findBusinessProfileById(property.businessProfileId);
    if (!business) {
      throw new NotFoundError('Owning business profile not found');
    }

    if (business.accountId.toString() === adminId.toString()) {
      throw new ForbiddenError('Administrators cannot moderate properties belonging to their own account');
    }

    if (
      (dto.action === 'APPROVE' && property.status === PROPERTY_STATUSES.PUBLISHED) ||
      (dto.action === 'REJECT' && property.status === PROPERTY_STATUSES.REJECTED)
    ) {
      throw new ConflictError(`Property is already in '${property.status}' status`);
    }

    if (property.status !== PROPERTY_STATUSES.PENDING_REVIEW) {
      throw new UnprocessableEntityError(
        `Only PENDING_REVIEW properties can be moderated. Current status: ${property.status}`
      );
    }

    if (dto.action === 'REJECT' && (!dto.reason || dto.reason.trim().length < 5)) {
      throw new ValidationError(
        'A meaningful reason (at least 5 characters) is required when rejecting a property',
        [{ field: 'reason', message: 'Rejection reason is required' }]
      );
    }

    if (dto.action === 'APPROVE') {
      if (business.verificationStatus !== VERIFICATION_STATUSES.VERIFIED) {
        throw new UnprocessableEntityError(
          `Cannot publish property for unverified business (status: ${business.verificationStatus})`
        );
      }

      const ownerAccount = await this.repository.findAccountById(business.accountId);
      if (!ownerAccount || ownerAccount.status !== ACCOUNT_STATUSES.ACTIVE) {
        throw new UnprocessableEntityError(
          'Cannot publish property when the business owner account is inactive or suspended'
        );
      }
    }

    const nextStatus =
      dto.action === 'APPROVE' ? PROPERTY_STATUSES.PUBLISHED : PROPERTY_STATUSES.REJECTED;
    const now = new Date();
    const adminObjectId = new Types.ObjectId(adminId);
    const rejectionReason = dto.action === 'REJECT' ? dto.reason!.trim() : null;
    const publishedAt = dto.action === 'APPROVE' ? now : property.publishedAt;

    const updated = await this.repository.runTransaction(async (session) => {
      const res = await this.repository.conditionalStatusTransition(
        propertyId,
        [PROPERTY_STATUSES.PENDING_REVIEW],
        {
          status: nextStatus,
          reviewedAt: now,
          reviewedBy: adminObjectId,
          publishedAt,
          rejectionReason,
        },
        session
      );

      if (!res) {
        throw new ConflictError(
          'Property review state was modified concurrently. Please refresh and try again.'
        );
      }

      await this.auditService.createLog(
        {
          adminAccountId: adminId,
          targetAccountId: business.accountId,
          targetEntity: 'PROPERTY',
          targetId: res._id,
          action: dto.action === 'APPROVE' ? 'PROPERTY_APPROVED' : 'PROPERTY_REJECTED',
          reason:
            rejectionReason || `Administrator approved and published property '${res.name}'`,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            businessProfileId: business._id.toString(),
            propertyId: res._id.toString(),
            previousStatus: PROPERTY_STATUSES.PENDING_REVIEW,
            newStatus: nextStatus,
            beforeState: { status: PROPERTY_STATUSES.PENDING_REVIEW },
            afterState: { status: nextStatus, rejectionReason },
          },
        },
        session
      );

      return res;
    });

    return toBusinessPropertyDTO(updated);
  }
}

export const propertyService = new PropertyService();
