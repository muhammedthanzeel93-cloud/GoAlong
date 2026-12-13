import { Types, type FilterQuery, type PipelineStage } from 'mongoose';
import {
  DESTINATION_VERIFICATION_STATUSES,
  DESTINATION_PUBLICATION_STATUSES,
} from '@keram/constants';
import { DestinationModel } from './destination.model.js';
import { DestinationCategoryModel } from './destination-category.model.js';
import { DestinationSubmissionModel } from './destination-submission.model.js';
import type {
  IDestinationDocument,
  IDestinationCategoryDocument,
  IDestinationSubmissionDocument,
  DestinationFilterQuery,
  DestinationSearchResult,
  NearbyDestinationQuery,
  NearbyDestinationsResult,
} from './destinations.types.js';


function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class DestinationsRepository {
  // --- Category Methods ---

  public async createCategory(
    data: Partial<IDestinationCategoryDocument>
  ): Promise<IDestinationCategoryDocument> {
    return DestinationCategoryModel.create(data);
  }

  public async findCategoryById(id: string): Promise<IDestinationCategoryDocument | null> {
    return DestinationCategoryModel.findById(id).exec();
  }

  public async findCategoryBySlug(slug: string): Promise<IDestinationCategoryDocument | null> {
    return DestinationCategoryModel.findOne({ slug: slug.toLowerCase() }).exec();
  }

  public async findActiveCategories(): Promise<IDestinationCategoryDocument[]> {
    return DestinationCategoryModel.find({ isActive: true })
      .select('_id name slug description icon')
      .sort({ name: 1 })
      .exec();
  }

  // --- Destination Methods ---

  public async createDestination(
    data: Partial<IDestinationDocument>
  ): Promise<IDestinationDocument> {
    return DestinationModel.create(data);
  }

  public async findById(id: string): Promise<IDestinationDocument | null> {
    return DestinationModel.findById(id).populate('categoryIds', 'name slug').exec();
  }

  public async findBySlug(slug: string): Promise<IDestinationDocument | null> {
    return DestinationModel.findOne({ slug: slug.toLowerCase() })
      .populate('categoryIds', 'name slug')
      .exec();
  }

  public async findPublicBySlug(slug: string): Promise<IDestinationDocument | null> {
    return DestinationModel.findOne({
      slug: slug.toLowerCase(),
      verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
      publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
    })
      .populate('categoryIds', 'name slug')
      .exec();
  }

  public async countBySlug(slug: string): Promise<number> {
    return DestinationModel.countDocuments({ slug: slug.toLowerCase() }).exec();
  }

  public async findPublic(filters: DestinationFilterQuery): Promise<DestinationSearchResult> {
    const page = filters.page && filters.page > 0 ? filters.page : 1;
    const limit = filters.limit && filters.limit > 0 ? Math.min(filters.limit, 100) : 20;
    const skip = (page - 1) * limit;

    const query: FilterQuery<IDestinationDocument> = {
      verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
      publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
    };

    if (filters.district) {
      query.district = filters.district;
    }

    if (filters.categoryId) {
      query.categoryIds = new Types.ObjectId(filters.categoryId);
    }

    if (filters.search && filters.search.trim().length > 0) {
      const sanitized = escapeRegex(filters.search.trim());
      query.name = { $regex: sanitized, $options: 'i' };
    }

    const sortField = filters.sortBy || 'createdAt';
    const sortDirection = filters.sortOrder === 'asc' ? 1 : -1;
    const sortOptions: Record<string, 1 | -1> = { [sortField]: sortDirection };

    const [destinations, total] = await Promise.all([
      DestinationModel.find(query)
        .populate('categoryIds', 'name slug')
        .sort(sortOptions)
        .skip(skip)
        .limit(limit)
        .exec(),
      DestinationModel.countDocuments(query).exec(),
    ]);

    const totalPages = Math.ceil(total / limit) || 1;

    return {
      destinations,
      total,
      page,
      limit,
      totalPages,
    };
  }

  public async searchPublic(
    searchTerm: string,
    district?: string,
    categoryId?: string,
    page: number = 1,
    limit: number = 20
  ): Promise<DestinationSearchResult> {
    const pageNum = page > 0 ? page : 1;
    const limitNum = limit > 0 ? Math.min(limit, 100) : 20;
    const skip = (pageNum - 1) * limitNum;

    const sanitized = escapeRegex(searchTerm.trim());
    const query: FilterQuery<IDestinationDocument> = {
      verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
      publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
      $or: [
        { name: { $regex: sanitized, $options: 'i' } },
        { description: { $regex: sanitized, $options: 'i' } },
        { shortDescription: { $regex: sanitized, $options: 'i' } },
        { locality: { $regex: sanitized, $options: 'i' } },
      ],
    };

    if (district) {
      query.district = district;
    }

    if (categoryId) {
      query.categoryIds = new Types.ObjectId(categoryId);
    }

    const [destinations, total] = await Promise.all([
      DestinationModel.find(query)
        .populate('categoryIds', 'name slug')
        .sort({ name: 1 })
        .skip(skip)
        .limit(limitNum)
        .exec(),
      DestinationModel.countDocuments(query).exec(),
    ]);

    const totalPages = Math.ceil(total / limitNum) || 1;

    return {
      destinations,
      total,
      page: pageNum,
      limit: limitNum,
      totalPages,
    };
  }

  public async findNearby(
    query: NearbyDestinationQuery
  ): Promise<NearbyDestinationsResult> {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 100) : 20;
    const radiusKm = query.radiusKm && query.radiusKm > 0 ? Math.min(query.radiusKm, 100) : 25;
    const maxDistanceMeters = radiusKm * 1000;
    const skip = (page - 1) * limit;

    const matchFilter: Record<string, unknown> = {
      verificationStatus: DESTINATION_VERIFICATION_STATUSES.VERIFIED,
      publicationStatus: DESTINATION_PUBLICATION_STATUSES.PUBLISHED,
    };

    if (query.categoryId) {
      matchFilter.categoryIds = new Types.ObjectId(query.categoryId);
    }

    const pipeline: PipelineStage[] = [
      {
        $geoNear: {
          near: {
            type: 'Point',
            coordinates: [query.longitude, query.latitude], // GeoJSON: [longitude, latitude]
          },
          distanceField: 'distanceMeters',
          maxDistance: maxDistanceMeters,
          spherical: true,
          query: matchFilter,
        },
      },
      {
        $addFields: {
          distanceKm: {
            $round: [{ $divide: ['$distanceMeters', 1000] }, 2],
          },
        },
      },
      {
        $facet: {
          metadata: [{ $count: 'total' }],
          data: [
            { $skip: skip },
            { $limit: limit },
            {
              $lookup: {
                from: 'destinationCategories',
                localField: 'categoryIds',
                foreignField: '_id',
                as: 'categoryIds',
                pipeline: [{ $project: { _id: 1, name: 1, slug: 1 } }],
              },
            },
          ],
        },
      },
    ];

    const [facetResult] = await DestinationModel.aggregate(pipeline).exec();
    const total = facetResult?.metadata?.[0]?.total || 0;
    const destinations = facetResult?.data || [];
    const totalPages = Math.ceil(total / limit) || 1;

    return {
      destinations,
      total,
      page,
      limit,
      totalPages,
      radiusKm,
      searchCenter: {
        latitude: query.latitude,
        longitude: query.longitude,
      },
    };
  }

  public async updateDestination(

    id: string,
    data: Partial<IDestinationDocument>
  ): Promise<IDestinationDocument | null> {
    return DestinationModel.findByIdAndUpdate(id, data, { new: true, runValidators: true }).exec();
  }

  // --- Submission Methods ---

  public async createSubmission(
    data: Partial<IDestinationSubmissionDocument>
  ): Promise<IDestinationSubmissionDocument> {
    return DestinationSubmissionModel.create(data);
  }

  public async findSubmissionById(id: string): Promise<IDestinationSubmissionDocument | null> {
    return DestinationSubmissionModel.findById(id).populate('categoryIds', 'name slug').exec();
  }

  public async findSubmissionsByTourist(
    touristAccountId: string,
    page: number = 1,
    limit: number = 20
  ): Promise<{ submissions: IDestinationSubmissionDocument[]; total: number; page: number; limit: number; totalPages: number }> {
    const skip = (page - 1) * limit;
    const query = { submittedBy: new Types.ObjectId(touristAccountId) };

    const [submissions, total] = await Promise.all([
      DestinationSubmissionModel.find(query)
        .populate('categoryIds', 'name slug')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      DestinationSubmissionModel.countDocuments(query).exec(),
    ]);

    const totalPages = Math.ceil(total / limit) || 1;
    return { submissions, total, page, limit, totalPages };
  }

  public async findAllSubmissions(
    status?: string,
    page: number = 1,
    limit: number = 20
  ): Promise<{ submissions: IDestinationSubmissionDocument[]; total: number; page: number; limit: number; totalPages: number }> {
    const skip = (page - 1) * limit;
    const query: FilterQuery<IDestinationSubmissionDocument> = {};
    if (status) {
      query.submissionStatus = status;
    }

    const [submissions, total] = await Promise.all([
      DestinationSubmissionModel.find(query)
        .populate('submittedBy', 'email')
        .populate('categoryIds', 'name slug')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      DestinationSubmissionModel.countDocuments(query).exec(),
    ]);

    const totalPages = Math.ceil(total / limit) || 1;
    return { submissions, total, page, limit, totalPages };
  }

  public async updateSubmission(
    id: string,
    data: Partial<IDestinationSubmissionDocument>
  ): Promise<IDestinationSubmissionDocument | null> {
    return DestinationSubmissionModel.findByIdAndUpdate(id, data, { new: true, runValidators: true }).exec();
  }
}

export const destinationsRepository = new DestinationsRepository();
