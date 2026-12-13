import { Types } from 'mongoose';
import {
  ELIGIBLE_PROPERTY_BUSINESS_TYPES,
  ROOM_PRICING_UNITS,
  ROOM_SIZE_UNITS,
  ROOM_TYPE_STATUSES,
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
import { RoomRepository, roomRepository as defaultRoomRepo } from './room.repository.js';
import {
  AUTHORABLE_PROPERTY_STATUSES,
  EDITABLE_ROOM_STATUSES,
  type BusinessListRoomsQuery,
  type BusinessRoomTypeDTO,
  type CreateRoomTypeDTO,
  type IRoomTypeDocument,
  type PaginatedRoomsResult,
  type PublicListPropertyRoomsQuery,
  type PublicRoomTypeDetailDTO,
  type PublicRoomTypeSummaryDTO,
  type RoomRequestMeta,
  type UpdateRoomTypeDTO,
} from './room.types.js';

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

function slugifyRoomName(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 110) || 'room-type'
  );
}

const PROTECTED_ROOM_FIELDS = [
  'propertyId',
  'businessProfileId',
  'accountId',
  'ownerId',
  'createdBy',
  'updatedBy',
  'slug',
  'deletedAt',
];

function toBusinessRoomTypeDTO(doc: IRoomTypeDocument): BusinessRoomTypeDTO {
  return {
    id: doc._id.toString(),
    propertyId: doc.propertyId.toString(),
    businessProfileId: doc.businessProfileId.toString(),
    accountId: doc.accountId.toString(),
    createdBy: doc.createdBy.toString(),
    updatedBy: doc.updatedBy.toString(),
    name: doc.name,
    slug: doc.slug,
    description: doc.description,
    roomCategory: doc.roomCategory,
    maxAdults: doc.maxAdults,
    maxChildren: doc.maxChildren,
    maxOccupancy: doc.maxOccupancy,
    bedConfiguration: doc.bedConfiguration,
    bedCount: doc.bedCount,
    roomSize: doc.roomSize,
    roomSizeUnit: doc.roomSizeUnit,
    facilities: doc.facilities || [],
    basePricePaise: doc.basePricePaise,
    currency: doc.currency,
    pricingUnit: doc.pricingUnit,
    coverMediaId: doc.coverMediaId ? doc.coverMediaId.toString() : null,
    galleryMediaIds: (doc.galleryMediaIds || []).map((id) => id.toString()),
    status: doc.status,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export class RoomService {
  constructor(
    private readonly repository: RoomRepository = defaultRoomRepo,
    private readonly auditService: AuditLogService = defaultAuditService
  ) {}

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
        `Business type '${businessProfile.businessType}' is not eligible to manage accommodation rooms`
      );
    }

    if (businessProfile.verificationStatus !== VERIFICATION_STATUSES.VERIFIED) {
      throw new ForbiddenError(
        `Verified business profile required. Current verification status: ${businessProfile.verificationStatus}`
      );
    }

    return businessProfile;
  }

  private assertRoomInvariants(data: {
    maxAdults: number;
    maxChildren: number;
    maxOccupancy: number;
    basePricePaise: number;
  }): void {
    if (!Number.isInteger(data.maxAdults) || data.maxAdults < 1) {
      throw new ValidationError('maxAdults must be an integer >= 1', [
        { field: 'maxAdults', message: 'Invalid adult capacity' },
      ]);
    }
    if (!Number.isInteger(data.maxChildren) || data.maxChildren < 0) {
      throw new ValidationError('maxChildren must be an integer >= 0', [
        { field: 'maxChildren', message: 'Invalid children capacity' },
      ]);
    }
    if (
      !Number.isInteger(data.maxOccupancy) ||
      data.maxOccupancy < data.maxAdults ||
      data.maxOccupancy > data.maxAdults + data.maxChildren
    ) {
      throw new ValidationError(
        'maxOccupancy must be an integer between maxAdults and (maxAdults + maxChildren)',
        [{ field: 'maxOccupancy', message: 'Invalid occupancy invariant' }]
      );
    }
    if (!Number.isInteger(data.basePricePaise) || data.basePricePaise < 0) {
      throw new ValidationError('basePricePaise must be a non-negative integer', [
        { field: 'basePricePaise', message: 'Monetary amount must be integer paise >= 0' },
      ]);
    }
  }

  private async validateMediaOwnership(
    accountId: string,
    coverMediaId: string | null | undefined,
    galleryMediaIds: string[]
  ): Promise<void> {
    if (new Set(galleryMediaIds).size !== galleryMediaIds.length) {
      throw new ValidationError('Duplicate media IDs are not permitted in galleryMediaIds', [
        { field: 'galleryMediaIds', message: 'galleryMediaIds must contain unique IDs' },
      ]);
    }

    const allIds = coverMediaId
      ? Array.from(new Set([coverMediaId, ...galleryMediaIds]))
      : Array.from(new Set(galleryMediaIds));

    if (allIds.length === 0) return;

    const foundMedia = await this.repository.findMediaByIds(allIds);
    if (foundMedia.length !== allIds.length) {
      const foundSet = new Set(foundMedia.map((m) => m._id.toString()));
      const missing = allIds.filter((id) => !foundSet.has(id));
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
          `Private verification documents cannot be attached to public room listings (${media._id.toString()})`
        );
      }

      if (!SUPPORTED_IMAGE_MIME_TYPES.includes(media.mimeType)) {
        throw new ValidationError(
          `Unsupported image MIME type for room media: ${media.mimeType}`
        );
      }

      if (media.fileSizeBytes > MAX_FILE_SIZE_BYTES) {
        throw new ValidationError('Media file size exceeds maximum allowed size (5 MB)');
      }
    }
  }

  // --- 1. Business Room Type Management ---

  public async createRoomType(
    accountId: string,
    businessProfileInput: IBusinessProfileDocument,
    propertyId: string,
    dto: CreateRoomTypeDTO,
    meta: RoomRequestMeta = {}
  ): Promise<BusinessRoomTypeDTO> {
    const businessProfile = this.assertEligibleVerifiedBusiness(businessProfileInput);
    const property = await this.repository.findPropertyByIdAndBusinessProfile(
      propertyId,
      businessProfile._id
    );
    if (!property) {
      throw new NotFoundError('Property not found');
    }

    if (!AUTHORABLE_PROPERTY_STATUSES.includes(property.status)) {
      throw new UnprocessableEntityError(
        `Cannot create room types when property is in '${property.status}' status`
      );
    }

    const sanitized = OwnershipService.sanitizeOwnershipFields(
      dto as unknown as Record<string, unknown>,
      PROTECTED_ROOM_FIELDS
    ) as unknown as CreateRoomTypeDTO;

    this.assertRoomInvariants(sanitized);
    await this.validateMediaOwnership(
      accountId,
      sanitized.coverMediaId,
      sanitized.galleryMediaIds || []
    );

    const slug = slugifyRoomName(sanitized.name);
    if (await this.repository.slugExistsInProperty(property._id, slug)) {
      throw new ConflictError(
        `A room type with slug '${slug}' already exists for this property`
      );
    }

    const accountObjectId = new Types.ObjectId(accountId);

    try {
      const created = await this.repository.runTransaction(async (session) => {
        const room = await this.repository.createRoomType(
          {
            propertyId: property._id,
            businessProfileId: businessProfile._id,
            accountId: businessProfile.accountId,
            createdBy: accountObjectId,
            updatedBy: accountObjectId,
            name: sanitized.name.trim(),
            slug,
            description: sanitized.description.trim(),
            roomCategory: sanitized.roomCategory,
            maxAdults: sanitized.maxAdults,
            maxChildren: sanitized.maxChildren,
            maxOccupancy: sanitized.maxOccupancy,
            bedConfiguration: sanitized.bedConfiguration.trim(),
            bedCount: sanitized.bedCount,
            roomSize: sanitized.roomSize,
            roomSizeUnit: sanitized.roomSizeUnit || ROOM_SIZE_UNITS.SQ_FT,
            facilities: sanitized.facilities || [],
            basePricePaise: sanitized.basePricePaise,
            currency: 'INR',
            pricingUnit: sanitized.pricingUnit || ROOM_PRICING_UNITS.PER_NIGHT,
            coverMediaId: sanitized.coverMediaId ? new Types.ObjectId(sanitized.coverMediaId) : null,
            galleryMediaIds: (sanitized.galleryMediaIds || []).map(
              (id) => new Types.ObjectId(id)
            ),
            status: sanitized.status || ROOM_TYPE_STATUSES.ACTIVE,
            deletedAt: null,
          },
          session
        );

        await this.auditService.createLog(
          {
            adminAccountId: accountId,
            targetAccountId: accountId,
            targetEntity: 'ROOM_TYPE',
            targetId: room._id,
            action: 'ROOM_TYPE_CREATED',
            reason: `Business created room type '${room.name}' for property '${property.name}'`,
            metadata: {
              ipAddress: meta.ipAddress,
              userAgent: meta.userAgent,
              propertyId: property._id.toString(),
              businessProfileId: businessProfile._id.toString(),
              roomTypeId: room._id.toString(),
              afterState: {
                name: room.name,
                slug: room.slug,
                roomCategory: room.roomCategory,
                basePricePaise: room.basePricePaise,
                status: room.status,
              },
            },
          },
          session
        );

        return room;
      });

      return toBusinessRoomTypeDTO(created);
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictError('A room type with this slug already exists for this property');
      }
      throw error;
    }
  }

  public async listBusinessPropertyRooms(
    businessProfileInput: IBusinessProfileDocument,
    propertyId: string,
    query: BusinessListRoomsQuery
  ): Promise<PaginatedRoomsResult<BusinessRoomTypeDTO>> {
    const businessProfile = this.assertEligibleVerifiedBusiness(businessProfileInput);
    const property = await this.repository.findPropertyByIdAndBusinessProfile(
      propertyId,
      businessProfile._id
    );
    if (!property) {
      throw new NotFoundError('Property not found');
    }

    const { items, total, page, limit } = await this.repository.findBusinessPropertyRooms(
      propertyId,
      businessProfile._id,
      query
    );
    const totalPages = Math.ceil(total / limit) || 1;

    return {
      items: items.map(toBusinessRoomTypeDTO),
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

  public async getOwnRoomType(
    businessProfileInput: IBusinessProfileDocument,
    roomTypeId: string
  ): Promise<BusinessRoomTypeDTO> {
    const businessProfile = this.assertEligibleVerifiedBusiness(businessProfileInput);
    const room = await this.repository.findByIdAndBusinessProfile(
      roomTypeId,
      businessProfile._id
    );
    if (!room) {
      throw new NotFoundError('Room type not found');
    }
    return toBusinessRoomTypeDTO(room);
  }

  public async updateOwnRoomType(
    accountId: string,
    businessProfileInput: IBusinessProfileDocument,
    roomTypeId: string,
    dto: UpdateRoomTypeDTO,
    meta: RoomRequestMeta = {}
  ): Promise<BusinessRoomTypeDTO> {
    const businessProfile = this.assertEligibleVerifiedBusiness(businessProfileInput);
    const existing = await this.repository.findByIdAndBusinessProfile(
      roomTypeId,
      businessProfile._id
    );
    if (!existing) {
      throw new NotFoundError('Room type not found');
    }

    if (!EDITABLE_ROOM_STATUSES.includes(existing.status)) {
      throw new UnprocessableEntityError(
        `Cannot modify room type in '${existing.status}' status`
      );
    }

    const parentProperty = await this.repository.findPropertyByIdAndBusinessProfile(
      existing.propertyId.toString(),
      businessProfile._id
    );
    if (!parentProperty || !AUTHORABLE_PROPERTY_STATUSES.includes(parentProperty.status)) {
      throw new UnprocessableEntityError(
        `Cannot modify room types while parent property is in '${parentProperty?.status ?? 'ARCHIVED'}' status`
      );
    }

    const sanitized = OwnershipService.sanitizeOwnershipFields(
      dto as unknown as Record<string, unknown>,
      PROTECTED_ROOM_FIELDS
    ) as UpdateRoomTypeDTO;

    const effectiveMaxAdults = sanitized.maxAdults ?? existing.maxAdults;
    const effectiveMaxChildren = sanitized.maxChildren ?? existing.maxChildren;
    const effectiveMaxOccupancy = sanitized.maxOccupancy ?? existing.maxOccupancy;
    const effectivePrice = sanitized.basePricePaise ?? existing.basePricePaise;

    this.assertRoomInvariants({
      maxAdults: effectiveMaxAdults,
      maxChildren: effectiveMaxChildren,
      maxOccupancy: effectiveMaxOccupancy,
      basePricePaise: effectivePrice,
    });

    if (sanitized.coverMediaId !== undefined || sanitized.galleryMediaIds !== undefined) {
      const effectiveCover =
        sanitized.coverMediaId !== undefined
          ? sanitized.coverMediaId
          : existing.coverMediaId?.toString() ?? null;
      const effectiveGallery =
        sanitized.galleryMediaIds ?? existing.galleryMediaIds.map((id) => id.toString());
      await this.validateMediaOwnership(accountId, effectiveCover, effectiveGallery);
    }

    const updates: Record<string, unknown> = {
      updatedBy: new Types.ObjectId(accountId),
    };

    if (sanitized.name !== undefined && sanitized.name.trim() !== existing.name) {
      const nextSlug = slugifyRoomName(sanitized.name);
      if (
        await this.repository.slugExistsInProperty(
          existing.propertyId,
          nextSlug,
          existing._id.toString()
        )
      ) {
        throw new ConflictError(
          `A room type with slug '${nextSlug}' already exists for this property`
        );
      }
      updates.name = sanitized.name.trim();
      updates.slug = nextSlug;
    }

    if (sanitized.description !== undefined) updates.description = sanitized.description.trim();
    if (sanitized.roomCategory !== undefined) updates.roomCategory = sanitized.roomCategory;
    if (sanitized.maxAdults !== undefined) updates.maxAdults = sanitized.maxAdults;
    if (sanitized.maxChildren !== undefined) updates.maxChildren = sanitized.maxChildren;
    if (sanitized.maxOccupancy !== undefined) updates.maxOccupancy = sanitized.maxOccupancy;
    if (sanitized.bedConfiguration !== undefined) {
      updates.bedConfiguration = sanitized.bedConfiguration.trim();
    }
    if (sanitized.bedCount !== undefined) updates.bedCount = sanitized.bedCount;
    if (sanitized.roomSize !== undefined) updates.roomSize = sanitized.roomSize;
    if (sanitized.roomSizeUnit !== undefined) updates.roomSizeUnit = sanitized.roomSizeUnit;
    if (sanitized.facilities !== undefined) updates.facilities = sanitized.facilities;
    if (sanitized.basePricePaise !== undefined) updates.basePricePaise = sanitized.basePricePaise;
    if (sanitized.pricingUnit !== undefined) updates.pricingUnit = sanitized.pricingUnit;
    if (sanitized.coverMediaId !== undefined) {
      updates.coverMediaId = sanitized.coverMediaId ? new Types.ObjectId(sanitized.coverMediaId) : null;
    }
    if (sanitized.galleryMediaIds !== undefined) {
      updates.galleryMediaIds = sanitized.galleryMediaIds.map((id) => new Types.ObjectId(id));
    }
    if (sanitized.status !== undefined) updates.status = sanitized.status;

    const updated = await this.repository.runTransaction(async (session) => {
      const res = await this.repository.updateByIdAndBusinessProfileConditional(
        roomTypeId,
        businessProfile._id,
        EDITABLE_ROOM_STATUSES,
        updates,
        session
      );

      if (!res) {
        throw new ConflictError('Room type could not be updated due to concurrent state change');
      }

      await this.auditService.createLog(
        {
          adminAccountId: accountId,
          targetAccountId: accountId,
          targetEntity: 'ROOM_TYPE',
          targetId: res._id,
          action: 'ROOM_TYPE_UPDATED',
          reason: `Business updated room type '${res.name}'`,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            propertyId: existing.propertyId.toString(),
            businessProfileId: businessProfile._id.toString(),
            roomTypeId: res._id.toString(),
            beforeState: {
              name: existing.name,
              basePricePaise: existing.basePricePaise,
              status: existing.status,
            },
            afterState: {
              name: res.name,
              basePricePaise: res.basePricePaise,
              status: res.status,
            },
          },
        },
        session
      );

      return res;
    });

    return toBusinessRoomTypeDTO(updated);
  }

  public async archiveOwnRoomType(
    accountId: string,
    businessProfileInput: IBusinessProfileDocument,
    roomTypeId: string,
    meta: RoomRequestMeta = {}
  ): Promise<{ archivedRoomTypeId: string }> {
    const businessProfile = this.assertEligibleVerifiedBusiness(businessProfileInput);
    const existing = await this.repository.findByIdAndBusinessProfile(
      roomTypeId,
      businessProfile._id
    );
    if (!existing) {
      throw new NotFoundError('Room type not found');
    }

    await this.repository.runTransaction(async (session) => {
      const archived = await this.repository.softArchiveByIdAndBusinessProfile(
        roomTypeId,
        businessProfile._id,
        new Types.ObjectId(accountId),
        session
      );
      if (!archived) {
        throw new NotFoundError('Room type not found');
      }

      await this.auditService.createLog(
        {
          adminAccountId: accountId,
          targetAccountId: accountId,
          targetEntity: 'ROOM_TYPE',
          targetId: archived._id,
          action: 'ROOM_TYPE_ARCHIVED',
          reason: `Business archived room type '${existing.name}'`,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            propertyId: existing.propertyId.toString(),
            businessProfileId: businessProfile._id.toString(),
            roomTypeId: archived._id.toString(),
            previousStatus: existing.status,
            newStatus: ROOM_TYPE_STATUSES.ARCHIVED,
          },
        },
        session
      );
    });

    return { archivedRoomTypeId: existing._id.toString() };
  }

  // --- 2. Public Room Discovery ---

  public async listPublicPropertyRooms(
    propertyId: string,
    query: PublicListPropertyRoomsQuery
  ): Promise<PaginatedRoomsResult<PublicRoomTypeSummaryDTO>> {
    const res = await this.repository.findPublicPropertyRooms(propertyId, query);
    if (!res) {
      throw new NotFoundError('Property not found');
    }
    return res;
  }

  public async getPublicRoomById(roomTypeId: string): Promise<PublicRoomTypeDetailDTO> {
    const room = await this.repository.findPublicRoomById(roomTypeId);
    if (!room) {
      throw new NotFoundError('Room type not found');
    }
    return room;
  }
}

export const roomService = new RoomService();
