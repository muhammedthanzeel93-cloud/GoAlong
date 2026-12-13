import { Types } from 'mongoose';
import {
  DESTINATION_VERIFICATION_STATUSES,
  DESTINATION_PUBLICATION_STATUSES,
  DESTINATION_SUBMISSION_STATUSES,
} from '@keram/constants';
import {
  NotFoundError,
  ForbiddenError,
  ConflictError,
  UnprocessableEntityError,
} from '../../shared/errors/index.js';
import {
  destinationsRepository,
  DestinationsRepository,
} from './destinations.repository.js';
import { sharedPublicCache } from '../../shared/cache/memory-cache.util.js';
import type {
  IDestinationDocument,
  IDestinationCategoryDocument,
  IDestinationSubmissionDocument,
  DestinationFilterQuery,
  DestinationSearchResult,
  NearbyDestinationsResult,
} from './destinations.types.js';
import type {
  CreateDestinationSubmissionSchema,
  AdminCreateDestinationSchema,
  AdminUpdateDestinationSchema,
  AdminReviewSubmissionSchema,
  NearbyDestinationsQuerySchema,
} from './destinations.validation.js';

import type { z } from 'zod';

export class DestinationsService {
  constructor(private readonly repository: DestinationsRepository = destinationsRepository) {}

  public slugify(text: string): string {
    return text
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  public async generateUniqueSlug(name: string): Promise<string> {
    const baseSlug = this.slugify(name) || 'destination';
    let slug = baseSlug;
    let counter = 1;

    while ((await this.repository.countBySlug(slug)) > 0) {
      counter += 1;
      slug = `${baseSlug}-${counter}`;
    }

    return slug;
  }

  // --- Category Methods ---

  private static readonly ACTIVE_CATEGORIES_CACHE_KEY = 'public:destination-categories:active';
  private static readonly ACTIVE_CATEGORIES_TTL_MS = 5 * 60 * 1000;

  public async getActiveCategories(): Promise<IDestinationCategoryDocument[]> {
    const isDefaultRepo = this.repository === destinationsRepository;
    if (isDefaultRepo) {
      const cached = sharedPublicCache.get<IDestinationCategoryDocument[]>(
        DestinationsService.ACTIVE_CATEGORIES_CACHE_KEY
      );
      if (cached) return cached;
    }

    const categories = await this.repository.findActiveCategories();
    if (isDefaultRepo) {
      sharedPublicCache.set(
        DestinationsService.ACTIVE_CATEGORIES_CACHE_KEY,
        categories,
        DestinationsService.ACTIVE_CATEGORIES_TTL_MS
      );
    }
    return categories;
  }

  public async createCategory(
    data: { name: string; description?: string; icon?: string }
  ): Promise<IDestinationCategoryDocument> {
    const slug = this.slugify(data.name);
    const existing = await this.repository.findCategoryBySlug(slug);
    if (existing) {
      throw new ConflictError(`Category with slug '${slug}' already exists`);
    }

    const created = await this.repository.createCategory({
      name: data.name,
      slug,
      description: data.description,
      icon: data.icon,
      isActive: true,
    });
    sharedPublicCache.delete(DestinationsService.ACTIVE_CATEGORIES_CACHE_KEY);
    return created;
  }

  // --- Public Destination Methods ---

  public async getPublicDestinations(
    filters: DestinationFilterQuery
  ): Promise<DestinationSearchResult> {
    return this.repository.findPublic(filters);
  }

  public async getPublicDestinationBySlug(slug: string): Promise<IDestinationDocument> {
    const destination = await this.repository.findPublicBySlug(slug);
    if (!destination) {
      throw new NotFoundError('Destination not found');
    }
    return destination;
  }

  public async searchPublicDestinations(
    searchTerm: string,
    district?: string,
    categoryId?: string,
    page?: number,
    limit?: number
  ): Promise<DestinationSearchResult> {
    return this.repository.searchPublic(searchTerm, district, categoryId, page, limit);
  }

  public async getNearbyDestinations(
    query: z.input<typeof NearbyDestinationsQuerySchema>
  ): Promise<NearbyDestinationsResult> {
    return this.repository.findNearby({
      latitude: query.latitude,
      longitude: query.longitude,
      radiusKm: query.radiusKm,
      categoryId: query.categoryId,
      page: query.page,
      limit: query.limit,
    });
  }


  // --- Tourist Submission Methods ---

  public async createTouristSubmission(
    touristAccountId: string,
    input: z.input<typeof CreateDestinationSubmissionSchema>
  ): Promise<IDestinationSubmissionDocument> {

    const categoryObjectIds = (input.categoryIds || []).map((id) => new Types.ObjectId(id));

    return this.repository.createSubmission({
      submittedBy: new Types.ObjectId(touristAccountId),
      name: input.name,
      description: input.description,
      categoryIds: categoryObjectIds,
      submittedLocation: {
        type: 'Point',
        coordinates: input.coordinates,
      },
      submittedAddress: input.address,
      district: input.district,
      imageMediaIds: input.imageMediaIds || [],
      submissionStatus: DESTINATION_SUBMISSION_STATUSES.PENDING,
    });
  }

  public async getTouristSubmissions(
    touristAccountId: string,
    page = 1,
    limit = 20
  ): Promise<{ submissions: IDestinationSubmissionDocument[]; total: number; page: number; limit: number; totalPages: number }> {
    return this.repository.findSubmissionsByTourist(touristAccountId, page, limit);
  }

  public async getTouristSubmissionById(
    touristAccountId: string,
    submissionId: string
  ): Promise<IDestinationSubmissionDocument> {
    const submission = await this.repository.findSubmissionById(submissionId);
    if (!submission) {
      throw new NotFoundError('Submission not found');
    }

    if (submission.submittedBy.toString() !== touristAccountId) {
      throw new ForbiddenError('You do not have permission to view this submission');
    }

    return submission;
  }

  // --- Admin Destination Management ---

  public async createDestination(
    adminAccountId: string,
    input: z.input<typeof AdminCreateDestinationSchema>
  ): Promise<IDestinationDocument> {

    const verificationStatus =
      input.verificationStatus || DESTINATION_VERIFICATION_STATUSES.VERIFIED;
    const publicationStatus =
      input.publicationStatus || DESTINATION_PUBLICATION_STATUSES.DRAFT;

    if (
      publicationStatus === DESTINATION_PUBLICATION_STATUSES.PUBLISHED &&
      verificationStatus !== DESTINATION_VERIFICATION_STATUSES.VERIFIED
    ) {
      throw new UnprocessableEntityError('Unverified destinations cannot be published');
    }

    const slug = await this.generateUniqueSlug(input.name);
    const categoryObjectIds = (input.categoryIds || []).map((id) => new Types.ObjectId(id));

    const entryFee: import('./destinations.types.js').IEntryFee = {
      amount: input.entryFee?.amount ?? 0,
      currency: input.entryFee?.currency ?? 'INR',
      isFree: input.entryFee?.isFree ?? (input.entryFee?.amount ? false : true),
    };

    return this.repository.createDestination({
      name: input.name,
      slug,
      description: input.description,
      shortDescription: input.shortDescription,
      categoryIds: categoryObjectIds,
      location: {
        type: 'Point',
        coordinates: input.coordinates,
      },
      address: input.address,
      district: input.district,
      locality: input.locality,
      images: input.images || [],
      facilities: input.facilities || [],
      bestTimeToVisit: input.bestTimeToVisit,
      entryFee,
      verificationStatus,
      publicationStatus,
      publishedAt:
        publicationStatus === DESTINATION_PUBLICATION_STATUSES.PUBLISHED
          ? new Date()
          : undefined,
      createdBy: new Types.ObjectId(adminAccountId),
      verifiedBy:
        verificationStatus === DESTINATION_VERIFICATION_STATUSES.VERIFIED
          ? new Types.ObjectId(adminAccountId)
          : undefined,
    });
  }

  public async updateDestination(
    destinationId: string,
    input: z.input<typeof AdminUpdateDestinationSchema>
  ): Promise<IDestinationDocument> {

    const existing = await this.repository.findById(destinationId);
    if (!existing) {
      throw new NotFoundError('Destination not found');
    }

    const effectiveVerification =
      input.verificationStatus || existing.verificationStatus;
    const effectivePublication =
      input.publicationStatus || existing.publicationStatus;

    if (
      effectivePublication === DESTINATION_PUBLICATION_STATUSES.PUBLISHED &&
      effectiveVerification !== DESTINATION_VERIFICATION_STATUSES.VERIFIED
    ) {
      throw new UnprocessableEntityError('Unverified destinations cannot be published');
    }

    const updateData: Partial<IDestinationDocument> = {};

    if (input.name && input.name !== existing.name) {
      updateData.name = input.name;
      updateData.slug = await this.generateUniqueSlug(input.name);
    }

    if (input.description !== undefined) updateData.description = input.description;
    if (input.shortDescription !== undefined) updateData.shortDescription = input.shortDescription;
    if (input.address !== undefined) updateData.address = input.address;
    if (input.district !== undefined) updateData.district = input.district;
    if (input.locality !== undefined) updateData.locality = input.locality;
    if (input.images !== undefined) updateData.images = input.images;
    if (input.facilities !== undefined) updateData.facilities = input.facilities;
    if (input.bestTimeToVisit !== undefined) updateData.bestTimeToVisit = input.bestTimeToVisit;
    if (input.entryFee !== undefined) {
      updateData.entryFee = {
        amount: input.entryFee.amount ?? existing.entryFee?.amount ?? 0,
        currency: input.entryFee.currency ?? existing.entryFee?.currency ?? 'INR',
        isFree: input.entryFee.isFree ?? existing.entryFee?.isFree ?? true,
      };
    }
    if (input.verificationStatus !== undefined) updateData.verificationStatus = input.verificationStatus;
    if (input.publicationStatus !== undefined) {
      updateData.publicationStatus = input.publicationStatus;
      if (
        input.publicationStatus === DESTINATION_PUBLICATION_STATUSES.PUBLISHED &&
        !existing.publishedAt
      ) {
        updateData.publishedAt = new Date();
      }
    }

    if (input.categoryIds !== undefined) {
      updateData.categoryIds = input.categoryIds.map((id) => new Types.ObjectId(id));
    }

    if (input.coordinates !== undefined) {
      updateData.location = {
        type: 'Point',
        coordinates: input.coordinates,
      };
    }

    const updated = await this.repository.updateDestination(destinationId, updateData);
    if (!updated) {
      throw new NotFoundError('Destination not found');
    }
    return updated;
  }

  public async publishDestination(destinationId: string): Promise<IDestinationDocument> {
    const existing = await this.repository.findById(destinationId);
    if (!existing) {
      throw new NotFoundError('Destination not found');
    }

    if (existing.verificationStatus !== DESTINATION_VERIFICATION_STATUSES.VERIFIED) {
      throw new UnprocessableEntityError('Unverified destinations cannot be published');
    }

    const updated = await this.repository.updateDestination(destinationId, {
      publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
      publishedAt: new Date(),
    });

    if (!updated) {
      throw new NotFoundError('Destination not found');
    }
    return updated;
  }

  public async archiveDestination(destinationId: string): Promise<IDestinationDocument> {
    const existing = await this.repository.findById(destinationId);
    if (!existing) {
      throw new NotFoundError('Destination not found');
    }

    const updated = await this.repository.updateDestination(destinationId, {
      publicationStatus: DESTINATION_PUBLICATION_STATUSES.ARCHIVED,
    });

    if (!updated) {
      throw new NotFoundError('Destination not found');
    }
    return updated;
  }

  // --- Admin Submission Review ---

  public async getAdminSubmissions(
    status?: string,
    page = 1,
    limit = 20
  ): Promise<{ submissions: IDestinationSubmissionDocument[]; total: number; page: number; limit: number; totalPages: number }> {
    return this.repository.findAllSubmissions(status, page, limit);
  }

  public async reviewSubmission(
    adminAccountId: string,
    submissionId: string,
    input: z.input<typeof AdminReviewSubmissionSchema>
  ): Promise<{ submission: IDestinationSubmissionDocument; destination: IDestinationDocument | null }> {

    const submission = await this.repository.findSubmissionById(submissionId);
    if (!submission) {
      throw new NotFoundError('Submission not found');
    }

    // Idempotency: cannot review an already processed submission
    if (submission.submissionStatus !== DESTINATION_SUBMISSION_STATUSES.PENDING) {
      throw new ConflictError('Submission has already been reviewed');
    }

    if (input.action === 'REJECT') {
      const updatedSubmission = await this.repository.updateSubmission(submissionId, {
        submissionStatus: DESTINATION_SUBMISSION_STATUSES.REJECTED,
        reviewedBy: new Types.ObjectId(adminAccountId),
        reviewedAt: new Date(),
        reviewNotes: input.notes,
      });

      return { submission: updatedSubmission as IDestinationSubmissionDocument, destination: null };
    }

    // Action === 'APPROVE'
    const slug = await this.generateUniqueSlug(submission.name);
    const publicationStatus = input.publicationStatus || DESTINATION_PUBLICATION_STATUSES.DRAFT;
    const shortDesc =
      input.shortDescription ||
      (submission.description.length > 280
        ? `${submission.description.slice(0, 277)}...`
        : submission.description);

    const destination = await this.repository.createDestination({
      name: submission.name,
      slug,
      description: submission.description,
      shortDescription: shortDesc,
      categoryIds: submission.categoryIds,
      location: submission.submittedLocation,
      address: submission.submittedAddress,
      district: submission.district,
      images: submission.imageMediaIds.map((id) => ({ url: id, isCover: false })),
      facilities: [],
      entryFee: { amount: 0, currency: 'INR', isFree: true },
      verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
      publicationStatus,
      publishedAt:
        publicationStatus === DESTINATION_PUBLICATION_STATUSES.PUBLISHED ? new Date() : undefined,
      createdBy: submission.submittedBy,
      verifiedBy: new Types.ObjectId(adminAccountId),
    });

    const updatedSubmission = await this.repository.updateSubmission(submissionId, {
      submissionStatus: DESTINATION_SUBMISSION_STATUSES.APPROVED,
      reviewedBy: new Types.ObjectId(adminAccountId),
      reviewedAt: new Date(),
      reviewNotes: input.notes,
    });

    return {
      submission: updatedSubmission as IDestinationSubmissionDocument,
      destination,
    };
  }
}

export const destinationsService = new DestinationsService();
