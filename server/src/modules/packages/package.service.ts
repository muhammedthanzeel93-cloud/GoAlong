import { Types } from 'mongoose';
import {
  ACCOUNT_STATUSES,
  DESTINATION_PUBLICATION_STATUSES,
  DESTINATION_VERIFICATION_STATUSES,
  PACKAGE_PRICING_UNITS,
  PACKAGE_STATUSES,
  VERIFICATION_STATUSES,
  type KeralaDistrict,
} from '@keram/constants';
import {
  MAX_FILE_SIZE_BYTES,
  SUPPORTED_IMAGE_MIME_TYPES,
} from '../media/media.types.js';
import {
  AuditLogService,
  auditLogService as defaultAuditService,
} from '../audit/audit-log.service.js';
import { OwnershipService } from '../../shared/utils/ownership.util.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from '../../shared/errors/index.js';
import type { IAgencyDocument } from '../agencies/agency.types.js';
import {
  PackageRepository,
  packageRepository as defaultPackageRepo,
} from './package.repository.js';
import {
  EDITABLE_PACKAGE_STATUSES,
  SUBMITTABLE_PACKAGE_STATUSES,
  type AdminListPackagesQuery,
  type AdminPackageDetailDTO,
  type AdminPackageSummaryDTO,
  type AdminReviewPackageDTO,
  type BusinessListPackagesQuery,
  type BusinessPackageDTO,
  type CreatePackageDTO,
  type CreatePackageItineraryDayInput,
  type ITravelPackageDocument,
  type ITravelPackageItineraryDay,
  type PackageRequestMeta,
  type PaginatedResult,
  type PublicPackageDetailDTO,
  type PublicPackageSummaryDTO,
  type PublicPackagesQuery,
  type PublicSearchPackagesQuery,
  type UpdatePackageDTO,
} from './package.types.js';

interface MongoDuplicateError extends Error {
  code?: number;
  keyPattern?: Record<string, unknown>;
}

function isMongoDuplicateKeyError(err: unknown): err is MongoDuplicateError {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: number }).code === 11000
  );
}

function slugifyTitle(title: string): string {
  return (
    title
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 120) || 'travel-package'
  );
}

function toBusinessPackageDTO(doc: ITravelPackageDocument): BusinessPackageDTO {
  return {
    id: doc._id.toString(),
    agencyId: doc.agencyId.toString(),
    createdBy: doc.createdBy.toString(),
    updatedBy: doc.updatedBy.toString(),
    title: doc.title,
    slug: doc.slug,
    shortDescription: doc.shortDescription,
    description: doc.description,
    packageCategory: doc.packageCategory,
    tags: doc.tags || [],
    destinationIds: (doc.destinationIds || []).map((id) => id.toString()),
    districts: doc.districts || [],
    startLocation: doc.startLocation,
    endLocation: doc.endLocation,
    itinerary: (doc.itinerary || []).map((day) => ({
      dayNumber: day.dayNumber,
      title: day.title,
      description: day.description,
      activities: day.activities || [],
      destinationId: day.destinationId ? day.destinationId.toString() : null,
      estimatedDuration: day.estimatedDuration,
    })),
    durationDays: doc.durationDays,
    durationNights: doc.durationNights,
    inclusions: doc.inclusions || [],
    exclusions: doc.exclusions || [],
    importantInformation: doc.importantInformation ?? null,
    cancellationPolicy: doc.cancellationPolicy,
    currency: doc.currency,
    basePrice: doc.basePrice,
    childPrice: doc.childPrice ?? null,
    groupPricing: doc.groupPricing
      ? {
          minGroupSize: doc.groupPricing.minGroupSize,
          maxGroupSize: doc.groupPricing.maxGroupSize ?? null,
          pricePerPerson: doc.groupPricing.pricePerPerson,
        }
      : null,
    pricingUnit: doc.pricingUnit,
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

function toAdminPackageSummaryDTO(
  doc: ITravelPackageDocument & { agencyName?: string }
): AdminPackageSummaryDTO {
  return {
    id: doc._id.toString(),
    agencyId: doc.agencyId.toString(),
    agencyName: doc.agencyName,
    title: doc.title,
    slug: doc.slug,
    packageCategory: doc.packageCategory,
    districts: doc.districts || [],
    durationDays: doc.durationDays,
    durationNights: doc.durationNights,
    currency: doc.currency,
    basePrice: doc.basePrice,
    status: doc.status,
    submittedAt: doc.submittedAt ?? null,
    publishedAt: doc.publishedAt ?? null,
    reviewedAt: doc.reviewedAt ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export class PackageService {
  constructor(
    private readonly repository: PackageRepository = defaultPackageRepo,
    private readonly auditService: AuditLogService = defaultAuditService
  ) {}

  private async generateUniqueSlug(title: string, excludeId?: string): Promise<string> {
    const base = slugifyTitle(title);
    let candidate = base;
    let suffix = 1;
    while ((await this.repository.countBySlug(candidate, excludeId)) > 0) {
      suffix += 1;
      candidate = `${base}-${suffix}`;
    }
    return candidate;
  }

  /**
   * Validates destination references (must exist, be VERIFIED & PUBLISHED) and derives Kerala districts.
   */
  private async validateDestinationsAndDeriveDistricts(
    destinationIdStrs: string[],
    itinerary: Array<{ destinationId?: string | Types.ObjectId | null }>
  ): Promise<KeralaDistrict[]> {
    const itineraryDestIds = itinerary
      .map((d) => (d.destinationId ? d.destinationId.toString() : null))
      .filter((id): id is string => Boolean(id));

    const allDestIds = Array.from(new Set([...destinationIdStrs, ...itineraryDestIds]));
    const foundDestinations = await this.repository.findDestinationsByIds(allDestIds);

    if (foundDestinations.length !== allDestIds.length) {
      const foundSet = new Set(foundDestinations.map((d) => d._id.toString()));
      const missing = allDestIds.filter((id) => !foundSet.has(id));
      throw new UnprocessableEntityError(
        `One or more referenced destinations do not exist: ${missing.join(', ')}`
      );
    }

    for (const dest of foundDestinations) {
      if (
        dest.verificationStatus !== DESTINATION_VERIFICATION_STATUSES.VERIFIED ||
        dest.publicationStatus !== DESTINATION_PUBLICATION_STATUSES.PUBLISHED
      ) {
        throw new UnprocessableEntityError(
          `Destination '${dest.name}' (${dest._id.toString()}) must be VERIFIED and PUBLISHED before linking to a package`
        );
      }
    }

    const packageDestSet = new Set(destinationIdStrs);
    const derivedDistricts = new Set<KeralaDistrict>();
    for (const dest of foundDestinations) {
      if (packageDestSet.has(dest._id.toString())) {
        derivedDistricts.add(dest.district);
      }
    }

    return Array.from(derivedDistricts);
  }

  /**
   * Validates media ownership, MIME type, size bounds, and forbids private BUSINESS_DOCUMENT exposure.
   */
  private async validateMediaOwnership(
    accountId: string,
    coverMediaId: string,
    galleryMediaIds: string[]
  ): Promise<void> {
    const allMediaIds = Array.from(new Set([coverMediaId, ...galleryMediaIds]));
    const foundMedia = await this.repository.findMediaByIds(allMediaIds);

    if (foundMedia.length !== allMediaIds.length) {
      const foundSet = new Set(foundMedia.map((m) => m._id.toString()));
      const missing = allMediaIds.filter((id) => !foundSet.has(id));
      throw new UnprocessableEntityError(
        `Referenced media asset not found: ${missing.join(', ')}`
      );
    }

    for (const media of foundMedia) {
      if (media.uploaderId.toString() !== accountId.toString()) {
        throw new ForbiddenError(
          `You do not have permission to associate media belonging to another user (${media._id.toString()})`
        );
      }

      if (media.entityType === 'BUSINESS_DOCUMENT') {
        throw new UnprocessableEntityError(
          `Private verification documents cannot be attached as public travel package media (${media._id.toString()})`
        );
      }

      if (!SUPPORTED_IMAGE_MIME_TYPES.includes(media.mimeType)) {
        throw new ValidationError(
          `Unsupported image MIME type for package media: ${media.mimeType}`
        );
      }

      if (media.fileSizeBytes > MAX_FILE_SIZE_BYTES) {
        throw new ValidationError('Media file size exceeds maximum allowed size (5 MB)');
      }
    }
  }

  private assertDurationAndItineraryInvariants(
    durationDays: number,
    durationNights: number,
    itinerary: Array<{ dayNumber: number }>
  ): void {
    if (durationNights > durationDays) {
      throw new ValidationError('durationNights cannot exceed durationDays', [
        { field: 'durationNights', message: 'Nights cannot exceed days' },
      ]);
    }
    const dayNums = itinerary.map((d) => d.dayNumber);
    if (new Set(dayNums).size !== dayNums.length) {
      throw new ValidationError('Itinerary contains duplicate day numbers', [
        { field: 'itinerary', message: 'Duplicate dayNumber values are not allowed' },
      ]);
    }
    if (itinerary.length > durationDays) {
      throw new ValidationError('Itinerary length cannot exceed durationDays', [
        { field: 'itinerary', message: 'Too many itinerary days' },
      ]);
    }
    const sorted = [...dayNums].sort((a, b) => a - b);
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i] !== i + 1) {
        throw new ValidationError('Itinerary day numbers must be sequential starting at 1', [
          { field: 'itinerary', message: 'Sequential day numbering 1..N is required' },
        ]);
      }
    }
  }

  private mapItineraryForStorage(
    days: CreatePackageItineraryDayInput[]
  ): ITravelPackageItineraryDay[] {
    return [...days]
      .sort((a, b) => a.dayNumber - b.dayNumber)
      .map((day) => ({
        dayNumber: day.dayNumber,
        title: day.title.trim(),
        description: day.description.trim(),
        activities: (day.activities || []).map((a) => a.trim()),
        destinationId: day.destinationId ? new Types.ObjectId(day.destinationId) : null,
        estimatedDuration: day.estimatedDuration?.trim(),
      }));
  }

  private assertAuthoritativeVerifiedAgency(agency: IAgencyDocument | undefined): IAgencyDocument {
    if (!agency) {
      throw new ForbiddenError('Verified travel agency profile is required');
    }
    if (agency.verificationStatus !== VERIFICATION_STATUSES.VERIFIED) {
      throw new ForbiddenError(
        `Verified travel agency required. Current status: ${agency.verificationStatus}`
      );
    }
    return agency;
  }

  // --- 1. Business Agency Package Operations ---

  public async createPackage(
    accountId: string,
    agencyInput: IAgencyDocument,
    dto: CreatePackageDTO,
    meta: PackageRequestMeta = {}
  ): Promise<BusinessPackageDTO> {
    const agency = this.assertAuthoritativeVerifiedAgency(agencyInput);
    const sanitized = OwnershipService.sanitizeOwnershipFields(
      dto as unknown as Record<string, unknown>,
      [
        'agencyId',
        'createdBy',
        'updatedBy',
        'accountId',
        'ownerId',
        'status',
        'publishedAt',
        'submittedAt',
        'reviewedAt',
        'reviewedBy',
        'rejectionReason',
        'districts',
        'deletedAt',
      ]
    ) as unknown as CreatePackageDTO;

    this.assertDurationAndItineraryInvariants(
      sanitized.durationDays,
      sanitized.durationNights,
      sanitized.itinerary
    );

    const [derivedDistricts] = await Promise.all([
      this.validateDestinationsAndDeriveDistricts(sanitized.destinationIds, sanitized.itinerary),
      this.validateMediaOwnership(
        accountId,
        sanitized.coverMediaId,
        sanitized.galleryMediaIds || []
      ),
    ]);

    const slug = await this.generateUniqueSlug(sanitized.title);
    const accountObjectId = new Types.ObjectId(accountId);

    try {
      const created = await this.repository.runTransaction(async (session) => {
        const pkg = await this.repository.createPackage(
          {
            agencyId: agency._id,
            createdBy: accountObjectId,
            updatedBy: accountObjectId,
            title: sanitized.title.trim(),
            slug,
            shortDescription: sanitized.shortDescription.trim(),
            description: sanitized.description.trim(),
            packageCategory: sanitized.packageCategory,
            tags: (sanitized.tags || []).map((t) => t.trim().toLowerCase()),
            destinationIds: sanitized.destinationIds.map((id) => new Types.ObjectId(id)),
            districts: derivedDistricts,
            startLocation: sanitized.startLocation.trim(),
            endLocation: sanitized.endLocation.trim(),
            itinerary: this.mapItineraryForStorage(sanitized.itinerary),
            durationDays: sanitized.durationDays,
            durationNights: sanitized.durationNights,
            inclusions: sanitized.inclusions.map((i) => i.trim()),
            exclusions: (sanitized.exclusions || []).map((e) => e.trim()),
            importantInformation: sanitized.importantInformation?.trim() ?? null,
            cancellationPolicy: sanitized.cancellationPolicy.trim(),
            currency: 'INR',
            basePrice: sanitized.basePrice,
            childPrice: sanitized.childPrice ?? null,
            groupPricing: sanitized.groupPricing ?? null,
            pricingUnit: sanitized.pricingUnit || PACKAGE_PRICING_UNITS.PER_PERSON,
            coverMediaId: new Types.ObjectId(sanitized.coverMediaId),
            galleryMediaIds: (sanitized.galleryMediaIds || []).map(
              (id) => new Types.ObjectId(id)
            ),
            status: PACKAGE_STATUSES.DRAFT,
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
            targetEntity: 'TRAVEL_PACKAGE',
            targetId: pkg._id,
            action: 'PACKAGE_CREATED',
            reason: `Travel agency created draft package '${pkg.title}'`,
            metadata: {
              ipAddress: meta.ipAddress,
              userAgent: meta.userAgent,
              agencyId: agency._id.toString(),
              packageId: pkg._id.toString(),
              afterState: {
                title: pkg.title,
                slug: pkg.slug,
                status: pkg.status,
              },
            },
          },
          session
        );

        return pkg;
      });

      return toBusinessPackageDTO(created);
    } catch (error: unknown) {
      if (isMongoDuplicateKeyError(error)) {
        throw new ConflictError('A travel package with this slug already exists');
      }
      throw error;
    }
  }

  public async listOwnPackages(
    agency: IAgencyDocument,
    query: BusinessListPackagesQuery
  ): Promise<PaginatedResult<BusinessPackageDTO>> {
    this.assertAuthoritativeVerifiedAgency(agency);
    const { items, total, page, limit } = await this.repository.findBusinessPackages(
      agency._id,
      query
    );
    const totalPages = Math.ceil(total / limit) || 1;
    return {
      items: items.map(toBusinessPackageDTO),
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

  public async getOwnPackage(
    agency: IAgencyDocument,
    packageId: string
  ): Promise<BusinessPackageDTO> {
    this.assertAuthoritativeVerifiedAgency(agency);
    const pkg = await this.repository.findByIdAndAgency(packageId, agency._id);
    if (!pkg) {
      throw new NotFoundError('Travel package not found');
    }
    return toBusinessPackageDTO(pkg);
  }

  public async updateOwnPackage(
    accountId: string,
    agency: IAgencyDocument,
    packageId: string,
    dto: UpdatePackageDTO,
    meta: PackageRequestMeta = {}
  ): Promise<BusinessPackageDTO> {
    this.assertAuthoritativeVerifiedAgency(agency);

    const existing = await this.repository.findByIdAndAgency(packageId, agency._id);
    if (!existing) {
      throw new NotFoundError('Travel package not found');
    }

    if (!EDITABLE_PACKAGE_STATUSES.includes(existing.status)) {
      throw new UnprocessableEntityError(
        `Cannot modify package in '${existing.status}' status. Only DRAFT or REJECTED packages can be edited.`
      );
    }

    const sanitized = OwnershipService.sanitizeOwnershipFields(
      dto as unknown as Record<string, unknown>,
      [
        'agencyId',
        'createdBy',
        'updatedBy',
        'accountId',
        'ownerId',
        'status',
        'publishedAt',
        'submittedAt',
        'reviewedAt',
        'reviewedBy',
        'rejectionReason',
        'districts',
        'deletedAt',
      ]
    ) as UpdatePackageDTO;

    const effectiveDays = sanitized.durationDays ?? existing.durationDays;
    const effectiveNights = sanitized.durationNights ?? existing.durationNights;
    const effectiveItinerary =
      sanitized.itinerary ??
      (existing.itinerary || []).map((d) => ({ dayNumber: d.dayNumber }));

    this.assertDurationAndItineraryInvariants(effectiveDays, effectiveNights, effectiveItinerary);

    const updates: Partial<ITravelPackageDocument> = {
      updatedBy: new Types.ObjectId(accountId),
    };

    if (sanitized.title !== undefined && sanitized.title.trim() !== existing.title) {
      updates.title = sanitized.title.trim();
      updates.slug = await this.generateUniqueSlug(sanitized.title, existing._id.toString());
    }
    if (sanitized.shortDescription !== undefined) {
      updates.shortDescription = sanitized.shortDescription.trim();
    }
    if (sanitized.description !== undefined) updates.description = sanitized.description.trim();
    if (sanitized.packageCategory !== undefined) {
      updates.packageCategory = sanitized.packageCategory;
    }
    if (sanitized.tags !== undefined) {
      updates.tags = sanitized.tags.map((t) => t.trim().toLowerCase());
    }
    if (sanitized.startLocation !== undefined) {
      updates.startLocation = sanitized.startLocation.trim();
    }
    if (sanitized.endLocation !== undefined) updates.endLocation = sanitized.endLocation.trim();
    if (sanitized.durationDays !== undefined) updates.durationDays = sanitized.durationDays;
    if (sanitized.durationNights !== undefined) updates.durationNights = sanitized.durationNights;
    if (sanitized.inclusions !== undefined) {
      updates.inclusions = sanitized.inclusions.map((i) => i.trim());
    }
    if (sanitized.exclusions !== undefined) {
      updates.exclusions = sanitized.exclusions.map((e) => e.trim());
    }
    if (sanitized.importantInformation !== undefined) {
      updates.importantInformation = sanitized.importantInformation?.trim() ?? null;
    }
    if (sanitized.cancellationPolicy !== undefined) {
      updates.cancellationPolicy = sanitized.cancellationPolicy.trim();
    }
    if (sanitized.basePrice !== undefined) updates.basePrice = sanitized.basePrice;
    if (sanitized.childPrice !== undefined) updates.childPrice = sanitized.childPrice;
    if (sanitized.groupPricing !== undefined) updates.groupPricing = sanitized.groupPricing;
    if (sanitized.pricingUnit !== undefined) updates.pricingUnit = sanitized.pricingUnit;

    if (sanitized.destinationIds !== undefined || sanitized.itinerary !== undefined) {
      const effectiveDestIds =
        sanitized.destinationIds ?? existing.destinationIds.map((id) => id.toString());
      const effectiveItineraryInput =
        sanitized.itinerary ??
        (existing.itinerary || []).map((day) => ({
          dayNumber: day.dayNumber,
          title: day.title,
          description: day.description,
          activities: day.activities,
          destinationId: day.destinationId ? day.destinationId.toString() : null,
          estimatedDuration: day.estimatedDuration,
        }));

      const districts = await this.validateDestinationsAndDeriveDistricts(
        effectiveDestIds,
        effectiveItineraryInput
      );

      if (sanitized.destinationIds !== undefined) {
        updates.destinationIds = sanitized.destinationIds.map((id) => new Types.ObjectId(id));
      }
      updates.districts = districts;

      if (sanitized.itinerary !== undefined) {
        updates.itinerary = this.mapItineraryForStorage(sanitized.itinerary);
      }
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

    const updated = await this.repository.runTransaction(async (session) => {
      const res = await this.repository.updateByIdAndAgencyConditional(
        packageId,
        agency._id,
        EDITABLE_PACKAGE_STATUSES,
        updates,
        session
      );

      if (!res) {
        throw new ConflictError('Package could not be updated because its status changed concurrently');
      }

      await this.auditService.createLog(
        {
          adminAccountId: accountId,
          targetAccountId: accountId,
          targetEntity: 'TRAVEL_PACKAGE',
          targetId: res._id,
          action: 'PACKAGE_UPDATED',
          reason: `Travel agency updated package '${res.title}'`,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            agencyId: agency._id.toString(),
            packageId: res._id.toString(),
            beforeState: {
              title: existing.title,
              basePrice: existing.basePrice,
              status: existing.status,
            },
            afterState: {
              title: res.title,
              basePrice: res.basePrice,
              status: res.status,
            },
          },
        },
        session
      );

      return res;
    });

    return toBusinessPackageDTO(updated);
  }

  public async submitPackageForReview(
    accountId: string,
    agency: IAgencyDocument,
    packageId: string,
    meta: PackageRequestMeta = {}
  ): Promise<BusinessPackageDTO> {
    this.assertAuthoritativeVerifiedAgency(agency);

    const existing = await this.repository.findByIdAndAgency(packageId, agency._id);
    if (!existing) {
      throw new NotFoundError('Travel package not found');
    }

    if (existing.status === PACKAGE_STATUSES.PENDING_REVIEW) {
      throw new ConflictError('Travel package is already pending administrative review');
    }

    if (!SUBMITTABLE_PACKAGE_STATUSES.includes(existing.status)) {
      throw new UnprocessableEntityError(
        `Cannot submit package in '${existing.status}' status for review`
      );
    }

    const updated = await this.repository.runTransaction(async (session) => {
      const res = await this.repository.updateByIdAndAgencyConditional(
        packageId,
        agency._id,
        SUBMITTABLE_PACKAGE_STATUSES,
        {
          status: PACKAGE_STATUSES.PENDING_REVIEW,
          submittedAt: new Date(),
          rejectionReason: null,
          updatedBy: new Types.ObjectId(accountId),
        },
        session
      );

      if (!res) {
        throw new ConflictError('Package review submission conflicted with a concurrent update');
      }

      await this.auditService.createLog(
        {
          adminAccountId: accountId,
          targetAccountId: accountId,
          targetEntity: 'TRAVEL_PACKAGE',
          targetId: res._id,
          action: 'PACKAGE_SUBMITTED_FOR_REVIEW',
          reason: `Travel agency submitted package '${res.title}' for review`,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            agencyId: agency._id.toString(),
            packageId: res._id.toString(),
            previousStatus: existing.status,
            newStatus: PACKAGE_STATUSES.PENDING_REVIEW,
          },
        },
        session
      );

      return res;
    });

    return toBusinessPackageDTO(updated);
  }

  public async archiveOwnPackage(
    accountId: string,
    agency: IAgencyDocument,
    packageId: string,
    meta: PackageRequestMeta = {}
  ): Promise<{ archivedPackageId: string }> {
    this.assertAuthoritativeVerifiedAgency(agency);

    const existing = await this.repository.findByIdAndAgency(packageId, agency._id);
    if (!existing) {
      throw new NotFoundError('Travel package not found');
    }

    await this.repository.runTransaction(async (session) => {
      const archived = await this.repository.softArchiveByIdAndAgency(
        packageId,
        agency._id,
        new Types.ObjectId(accountId),
        session
      );
      if (!archived) {
        throw new NotFoundError('Travel package not found');
      }

      await this.auditService.createLog(
        {
          adminAccountId: accountId,
          targetAccountId: accountId,
          targetEntity: 'TRAVEL_PACKAGE',
          targetId: archived._id,
          action: 'PACKAGE_ARCHIVED',
          reason: `Travel agency archived package '${existing.title}'`,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            agencyId: agency._id.toString(),
            packageId: archived._id.toString(),
            previousStatus: existing.status,
            newStatus: PACKAGE_STATUSES.ARCHIVED,
          },
        },
        session
      );
    });

    return { archivedPackageId: existing._id.toString() };
  }

  // --- 2. Public Discovery Operations ---

  public async listPublicPackages(
    query: PublicPackagesQuery
  ): Promise<PaginatedResult<PublicPackageSummaryDTO>> {
    return this.repository.findPublicPackages(query);
  }

  public async searchPublicPackages(
    query: PublicSearchPackagesQuery
  ): Promise<PaginatedResult<PublicPackageSummaryDTO>> {
    return this.repository.findPublicPackages(query);
  }

  public async getPublicPackageBySlug(slug: string): Promise<PublicPackageDetailDTO> {
    const pkg = await this.repository.findPublicBySlug(slug);
    if (!pkg) {
      throw new NotFoundError('Travel package not found');
    }
    return pkg;
  }

  // --- 3. Admin Package Moderation Operations ---

  public async adminListPackages(
    query: AdminListPackagesQuery
  ): Promise<PaginatedResult<AdminPackageSummaryDTO>> {
    const { items, total, page, limit } = await this.repository.findAdminPackages(query);
    const totalPages = Math.ceil(total / limit) || 1;
    return {
      items: items.map(toAdminPackageSummaryDTO),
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

  public async adminGetPackageById(packageId: string): Promise<AdminPackageDetailDTO> {
    const pkg = await this.repository.findById(packageId, true);
    if (!pkg) {
      throw new NotFoundError('Travel package not found');
    }

    const [agency, destinations] = await Promise.all([
      this.repository.findAgencyById(pkg.agencyId),
      this.repository.findDestinationsByIds(pkg.destinationIds.map((id) => id.toString())),
    ]);

    return {
      package: toBusinessPackageDTO(pkg),
      agency: agency
        ? {
            id: agency._id.toString(),
            agencyName: agency.agencyName,
            registrationNumber: agency.registrationNumber,
            verificationStatus: agency.verificationStatus,
            district: agency.district,
          }
        : null,
      destinations: destinations.map((d) => ({
        id: d._id.toString(),
        name: d.name,
        slug: d.slug,
        district: d.district,
      })),
    };
  }

  public async adminReviewPackage(
    adminId: string,
    packageId: string,
    dto: AdminReviewPackageDTO,
    meta: PackageRequestMeta = {}
  ): Promise<BusinessPackageDTO> {
    const pkg = await this.repository.findById(packageId, false);
    if (!pkg) {
      throw new NotFoundError('Travel package not found');
    }

    const agency = await this.repository.findAgencyById(pkg.agencyId);
    if (!agency) {
      throw new NotFoundError('Owning travel agency not found');
    }

    if (agency.accountId.toString() === adminId.toString()) {
      throw new ForbiddenError('Administrators cannot review packages belonging to their own agency');
    }

    if (
      (dto.action === 'APPROVE' && pkg.status === PACKAGE_STATUSES.PUBLISHED) ||
      (dto.action === 'REJECT' && pkg.status === PACKAGE_STATUSES.REJECTED)
    ) {
      throw new ConflictError(`Travel package is already in '${pkg.status}' status`);
    }

    if (pkg.status !== PACKAGE_STATUSES.PENDING_REVIEW) {
      throw new UnprocessableEntityError(
        `Only PENDING_REVIEW packages can be moderated. Current status: ${pkg.status}`
      );
    }

    if (dto.action === 'REJECT' && (!dto.reason || dto.reason.trim().length < 5)) {
      throw new ValidationError(
        'A meaningful reason (at least 5 characters) is required when rejecting a package',
        [{ field: 'reason', message: 'Rejection reason is required' }]
      );
    }

    if (dto.action === 'APPROVE') {
      if (agency.verificationStatus !== VERIFICATION_STATUSES.VERIFIED) {
        throw new UnprocessableEntityError(
          `Cannot publish package for unverified agency (status: ${agency.verificationStatus})`
        );
      }

      const ownerAccount = await this.repository.findAccountById(agency.accountId);
      if (!ownerAccount || ownerAccount.status !== ACCOUNT_STATUSES.ACTIVE) {
        throw new UnprocessableEntityError(
          'Cannot publish package when the business owner account is inactive or suspended'
        );
      }
    }

    const nextStatus =
      dto.action === 'APPROVE' ? PACKAGE_STATUSES.PUBLISHED : PACKAGE_STATUSES.REJECTED;
    const now = new Date();
    const adminObjectId = new Types.ObjectId(adminId);
    const rejectionReason = dto.action === 'REJECT' ? dto.reason!.trim() : null;
    const publishedAt = dto.action === 'APPROVE' ? now : pkg.publishedAt;

    const updated = await this.repository.runTransaction(async (session) => {
      const res = await this.repository.conditionalStatusTransition(
        packageId,
        [PACKAGE_STATUSES.PENDING_REVIEW],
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
          'Package review state was modified concurrently. Please refresh and try again.'
        );
      }

      await this.auditService.createLog(
        {
          adminAccountId: adminId,
          targetAccountId: agency.accountId,
          targetEntity: 'TRAVEL_PACKAGE',
          targetId: res._id,
          action: dto.action === 'APPROVE' ? 'PACKAGE_APPROVED' : 'PACKAGE_REJECTED',
          reason:
            rejectionReason || `Administrator approved and published package '${res.title}'`,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            agencyId: agency._id.toString(),
            packageId: res._id.toString(),
            previousStatus: PACKAGE_STATUSES.PENDING_REVIEW,
            newStatus: nextStatus,
            beforeState: { status: PACKAGE_STATUSES.PENDING_REVIEW },
            afterState: { status: nextStatus, rejectionReason },
          },
        },
        session
      );

      return res;
    });

    return toBusinessPackageDTO(updated);
  }
}

export const packageService = new PackageService();
