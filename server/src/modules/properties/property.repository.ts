import {
  Types,
  type ClientSession,
  type FilterQuery,
  type PipelineStage,
} from 'mongoose';
import {
  ACCOUNT_STATUSES,
  PROPERTY_STATUSES,
  VERIFICATION_STATUSES,
  type PropertyStatus,
} from '@keram/constants';
import { AccountModel, type IAccountDocument } from '../auth/account.model.js';
import {
  BusinessProfileModel,
  type IBusinessProfileDocument,
} from '../users/business-profile.model.js';
import { MediaModel } from '../media/media.model.js';
import type { IMediaDocument } from '../media/media.types.js';
import { runInReplicaSetTransaction } from '../../shared/utils/transaction.util.js';
import { PropertyModel } from './property.model.js';
import type {
  AdminListPropertiesQuery,
  BusinessListPropertiesQuery,
  IPropertyDocument,
  NearbyPropertiesQuery,
  NearbyPropertiesResult,
  NearbyPropertySummaryDTO,
  PaginatedPropertiesResult,
  PublicPropertiesQuery,
  PublicPropertyDetailDTO,
  PublicPropertyMediaSummary,
  PublicPropertySummaryDTO,
} from './property.types.js';

function escapeRegex(str: string): string {
  return str.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
}

function buildPublicMatchFilter(query: {
  district?: PublicPropertiesQuery['district'];
  propertyType?: PublicPropertiesQuery['propertyType'];
  facilities?: PublicPropertiesQuery['facilities'];
  search?: string;
}): Record<string, unknown> {
  const filter: Record<string, unknown> = {
    status: PROPERTY_STATUSES.PUBLISHED,
    deletedAt: null,
  };

  if (query.district) {
    filter.district = query.district;
  }

  if (query.propertyType) {
    filter.propertyType = query.propertyType;
  }

  if (query.facilities && query.facilities.length > 0) {
    filter.facilities = { $all: query.facilities };
  }

  if (query.search && query.search.trim().length > 0) {
    const escaped = escapeRegex(query.search.trim());
    const regex = new RegExp(escaped, 'i');
    filter.$or = [
      { name: regex },
      { shortDescription: regex },
      { city: regex },
      { district: regex },
    ];
  }

  return filter;
}

function buildPublicSort(sortBy?: PublicPropertiesQuery['sortBy']): Record<string, 1 | -1> {
  switch (sortBy) {
    case 'name_asc':
      return { name: 1, publishedAt: -1 };
    case 'name_desc':
      return { name: -1, publishedAt: -1 };
    case 'newest':
    default:
      return { publishedAt: -1, createdAt: -1 };
  }
}

export class PropertyRepository {
  public async runTransaction<T>(
    operation: (session: ClientSession) => Promise<T>,
    options: { isProduction?: boolean } = {}
  ): Promise<T> {
    return runInReplicaSetTransaction(operation, options);
  }

  public async findBusinessProfileById(
    businessProfileId: string | Types.ObjectId
  ): Promise<IBusinessProfileDocument | null> {
    if (!Types.ObjectId.isValid(businessProfileId.toString())) return null;
    return BusinessProfileModel.findById(businessProfileId).exec();
  }

  public async findAccountById(
    accountId: string | Types.ObjectId
  ): Promise<IAccountDocument | null> {
    if (!Types.ObjectId.isValid(accountId.toString())) return null;
    return AccountModel.findById(accountId).exec();
  }

  public async findMediaByIds(mediaIds: string[]): Promise<IMediaDocument[]> {
    const objectIds = mediaIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    if (objectIds.length === 0) return [];
    return MediaModel.find({ _id: { $in: objectIds } }).exec();
  }

  public async slugExists(slug: string, excludePropertyId?: string): Promise<boolean> {
    const filter: FilterQuery<IPropertyDocument> = { slug };
    if (excludePropertyId && Types.ObjectId.isValid(excludePropertyId)) {
      filter._id = { $ne: new Types.ObjectId(excludePropertyId) };
    }
    const found = await PropertyModel.exists(filter).exec();
    return Boolean(found);
  }

  public async createProperty(
    data: Partial<IPropertyDocument>,
    session?: ClientSession
  ): Promise<IPropertyDocument> {
    const [created] = await PropertyModel.create([data], session ? { session } : {});
    return created;
  }

  public async findById(
    propertyId: string,
    includeDeleted = false
  ): Promise<IPropertyDocument | null> {
    if (!Types.ObjectId.isValid(propertyId)) return null;
    const filter: FilterQuery<IPropertyDocument> = { _id: new Types.ObjectId(propertyId) };
    if (!includeDeleted) {
      filter.deletedAt = null;
    }
    return PropertyModel.findOne(filter).exec();
  }

  public async findByIdAndBusinessProfile(
    propertyId: string,
    businessProfileId: string | Types.ObjectId
  ): Promise<IPropertyDocument | null> {
    if (!Types.ObjectId.isValid(propertyId)) return null;
    return PropertyModel.findOne({
      _id: new Types.ObjectId(propertyId),
      businessProfileId: new Types.ObjectId(businessProfileId.toString()),
      deletedAt: null,
    }).exec();
  }

  public async updateByIdAndBusinessProfileConditional(
    propertyId: string,
    businessProfileId: string | Types.ObjectId,
    expectedStatuses: PropertyStatus[],
    updates: Record<string, unknown>,
    session?: ClientSession
  ): Promise<IPropertyDocument | null> {
    return PropertyModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(propertyId),
        businessProfileId: new Types.ObjectId(businessProfileId.toString()),
        status: { $in: expectedStatuses },
        deletedAt: null,
      },
      { $set: updates },
      { new: true, runValidators: true, session }
    ).exec();
  }

  public async conditionalStatusTransition(
    propertyId: string,
    expectedStatuses: PropertyStatus[],
    updates: Record<string, unknown>,
    session?: ClientSession
  ): Promise<IPropertyDocument | null> {
    return PropertyModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(propertyId),
        status: { $in: expectedStatuses },
        deletedAt: null,
      },
      { $set: updates },
      { new: true, runValidators: true, session }
    ).exec();
  }

  public async softArchiveByIdAndBusinessProfile(
    propertyId: string,
    businessProfileId: string | Types.ObjectId,
    updatedBy: Types.ObjectId,
    session?: ClientSession
  ): Promise<IPropertyDocument | null> {
    return PropertyModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(propertyId),
        businessProfileId: new Types.ObjectId(businessProfileId.toString()),
        deletedAt: null,
      },
      {
        $set: {
          status: PROPERTY_STATUSES.ARCHIVED,
          deletedAt: new Date(),
          updatedBy,
        },
      },
      { new: true, session }
    ).exec();
  }

  public async findBusinessProperties(
    businessProfileId: string | Types.ObjectId,
    query: BusinessListPropertiesQuery
  ): Promise<{ items: IPropertyDocument[]; total: number; page: number; limit: number }> {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 50) : 20;
    const skip = (page - 1) * limit;

    const filter: FilterQuery<IPropertyDocument> = {
      businessProfileId: new Types.ObjectId(businessProfileId.toString()),
      deletedAt: null,
    };

    if (query.status) filter.status = query.status;
    if (query.propertyType) filter.propertyType = query.propertyType;
    if (query.search && query.search.trim().length > 0) {
      const escaped = escapeRegex(query.search.trim());
      filter.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { slug: { $regex: escaped, $options: 'i' } },
        { city: { $regex: escaped, $options: 'i' } },
      ];
    }

    const sortField = query.sortBy || 'createdAt';
    const sortDir = query.sortOrder === 'asc' ? 1 : -1;

    const [total, items] = await Promise.all([
      PropertyModel.countDocuments(filter).exec(),
      PropertyModel.find(filter)
        .sort({ [sortField]: sortDir })
        .skip(skip)
        .limit(limit)
        .exec(),
    ]);

    return { items, total, page, limit };
  }

  public async findAdminProperties(
    query: AdminListPropertiesQuery
  ): Promise<{
    items: Array<IPropertyDocument & { businessName?: string }>;
    total: number;
    page: number;
    limit: number;
  }> {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 100) : 20;
    const skip = (page - 1) * limit;

    const filter: FilterQuery<IPropertyDocument> = {};
    if (query.status) filter.status = query.status;
    if (query.businessProfileId && Types.ObjectId.isValid(query.businessProfileId)) {
      filter.businessProfileId = new Types.ObjectId(query.businessProfileId);
    }
    if (query.district) filter.district = query.district;
    if (query.propertyType) filter.propertyType = query.propertyType;
    if (query.search && query.search.trim().length > 0) {
      const escaped = escapeRegex(query.search.trim());
      filter.$or = [
        { name: { $regex: escaped, $options: 'i' } },
        { slug: { $regex: escaped, $options: 'i' } },
        { city: { $regex: escaped, $options: 'i' } },
      ];
    }

    const sortField = query.sortBy || 'submittedAt';
    const sortDir = query.sortOrder === 'asc' ? 1 : -1;

    const [total, docs] = await Promise.all([
      PropertyModel.countDocuments(filter).exec(),
      PropertyModel.find(filter)
        .sort({ [sortField]: sortDir, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
    ]);

    const profileIds = Array.from(
      new Set(docs.map((d) => d.businessProfileId.toString()))
    ).map((id) => new Types.ObjectId(id));
    const profiles =
      profileIds.length > 0
        ? await BusinessProfileModel.find({ _id: { $in: profileIds } })
            .select('_id businessName')
            .exec()
        : [];
    const nameMap = new Map(profiles.map((p) => [p._id.toString(), p.businessName]));

    const enriched = docs.map((d) => {
      const item = d as IPropertyDocument & { businessName?: string };
      item.businessName = nameMap.get(d.businessProfileId.toString());
      return item;
    });

    return { items: enriched, total, page, limit };
  }

  private getLookupCollections() {
    return {
      businessProfilesCollection: BusinessProfileModel.collection.collectionName,
      accountsCollection: AccountModel.collection.collectionName,
      mediaCollection: MediaModel.collection.collectionName,
    };
  }

  private buildPublicEligibilityStages(): PipelineStage[] {
    const { businessProfilesCollection, accountsCollection } = this.getLookupCollections();
    return [
      {
        $lookup: {
          from: businessProfilesCollection,
          let: { bpId: '$businessProfileId' },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ['$_id', '$$bpId'] },
                verificationStatus: VERIFICATION_STATUSES.VERIFIED,
              },
            },
            {
              $project: {
                _id: 1,
                accountId: 1,
                businessName: 1,
                businessType: 1,
              },
            },
          ],
          as: 'businessDoc',
        },
      },
      { $unwind: '$businessDoc' },
      {
        $lookup: {
          from: accountsCollection,
          let: { accId: '$businessDoc.accountId' },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ['$_id', '$$accId'] },
                status: ACCOUNT_STATUSES.ACTIVE,
              },
            },
            { $project: { _id: 1 } },
          ],
          as: 'accountDoc',
        },
      },
      { $unwind: '$accountDoc' },
    ];
  }

  /**
   * Public faceted discovery enforcing PUBLISHED, not archived, VERIFIED business, and ACTIVE account.
   */
  public async findPublicProperties(
    query: PublicPropertiesQuery
  ): Promise<PaginatedPropertiesResult<PublicPropertySummaryDTO>> {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 50) : 20;
    const skip = (page - 1) * limit;

    const matchStage = buildPublicMatchFilter(query);
    const sortStage = buildPublicSort(query.sortBy);
    const { mediaCollection } = this.getLookupCollections();

    const pipeline: PipelineStage[] = [
      { $match: matchStage },
      { $sort: sortStage },
      ...this.buildPublicEligibilityStages(),
      {
        $facet: {
          metadata: [{ $count: 'total' }],
          data: [
            { $skip: skip },
            { $limit: limit },
            {
              $lookup: {
                from: mediaCollection,
                localField: 'coverMediaId',
                foreignField: '_id',
                pipeline: [{ $project: { _id: 1, url: 1, altText: 1 } }],
                as: 'coverMediaDoc',
              },
            },
          ],
        },
      },
    ];

    interface AggregatedRow {
      _id: Types.ObjectId;
      name: string;
      slug: string;
      propertyType: IPropertyDocument['propertyType'];
      shortDescription: string;
      district: IPropertyDocument['district'];
      city: string;
      state: string;
      location: IPropertyDocument['location'];
      facilities: IPropertyDocument['facilities'];
      publishedAt: Date | null;
      businessDoc: {
        _id: Types.ObjectId;
        businessName: string;
        businessType: string;
      };
      coverMediaDoc: Array<{ _id: Types.ObjectId; url: string; altText?: string }>;
    }

    const [facetResult] = await PropertyModel.aggregate<{
      metadata: Array<{ total: number }>;
      data: AggregatedRow[];
    }>(pipeline).exec();

    const total = facetResult?.metadata?.[0]?.total ?? 0;
    const rows = facetResult?.data ?? [];
    const totalPages = Math.ceil(total / limit) || 1;

    const items: PublicPropertySummaryDTO[] = rows.map((row) => ({
      id: row._id.toString(),
      name: row.name,
      slug: row.slug,
      propertyType: row.propertyType,
      shortDescription: row.shortDescription,
      district: row.district,
      city: row.city,
      state: row.state,
      location: row.location,
      facilities: row.facilities || [],
      coverMedia: row.coverMediaDoc?.[0]
        ? {
            id: row.coverMediaDoc[0]._id.toString(),
            url: row.coverMediaDoc[0].url,
            altText: row.coverMediaDoc[0].altText,
          }
        : null,
      business: {
        id: row.businessDoc._id.toString(),
        businessName: row.businessDoc.businessName,
        businessType: row.businessDoc.businessType,
      },
      publishedAt: row.publishedAt ?? null,
    }));

    return {
      items,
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

  /**
   * Bounded $geoNear proximity query backed by the 2dsphere index.
   */
  public async findNearbyPublicProperties(
    query: NearbyPropertiesQuery
  ): Promise<NearbyPropertiesResult> {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 50) : 20;
    const radiusKm = Math.min(Math.max(query.radius || 25, 0.5), 100);
    const maxDistanceMeters = radiusKm * 1000;
    const skip = (page - 1) * limit;

    const matchFilter = buildPublicMatchFilter({
      district: query.district,
      propertyType: query.propertyType,
      facilities: query.facilities,
    });
    const { mediaCollection } = this.getLookupCollections();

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
      ...this.buildPublicEligibilityStages(),
      {
        $facet: {
          metadata: [{ $count: 'total' }],
          data: [
            { $skip: skip },
            { $limit: limit },
            {
              $lookup: {
                from: mediaCollection,
                localField: 'coverMediaId',
                foreignField: '_id',
                pipeline: [{ $project: { _id: 1, url: 1, altText: 1 } }],
                as: 'coverMediaDoc',
              },
            },
          ],
        },
      },
    ];

    interface NearbyRow {
      _id: Types.ObjectId;
      name: string;
      slug: string;
      propertyType: IPropertyDocument['propertyType'];
      shortDescription: string;
      district: IPropertyDocument['district'];
      city: string;
      state: string;
      location: IPropertyDocument['location'];
      facilities: IPropertyDocument['facilities'];
      publishedAt: Date | null;
      distanceMeters: number;
      distanceKm: number;
      businessDoc: {
        _id: Types.ObjectId;
        businessName: string;
        businessType: string;
      };
      coverMediaDoc: Array<{ _id: Types.ObjectId; url: string; altText?: string }>;
    }

    const [facetResult] = await PropertyModel.aggregate<{
      metadata: Array<{ total: number }>;
      data: NearbyRow[];
    }>(pipeline).exec();

    const total = facetResult?.metadata?.[0]?.total ?? 0;
    const rows = facetResult?.data ?? [];
    const totalPages = Math.ceil(total / limit) || 1;

    const items: NearbyPropertySummaryDTO[] = rows.map((row) => ({
      id: row._id.toString(),
      name: row.name,
      slug: row.slug,
      propertyType: row.propertyType,
      shortDescription: row.shortDescription,
      district: row.district,
      city: row.city,
      state: row.state,
      location: row.location,
      facilities: row.facilities || [],
      coverMedia: row.coverMediaDoc?.[0]
        ? {
            id: row.coverMediaDoc[0]._id.toString(),
            url: row.coverMediaDoc[0].url,
            altText: row.coverMediaDoc[0].altText,
          }
        : null,
      business: {
        id: row.businessDoc._id.toString(),
        businessName: row.businessDoc.businessName,
        businessType: row.businessDoc.businessType,
      },
      publishedAt: row.publishedAt ?? null,
      distanceMeters: Math.round(row.distanceMeters),
      distanceKm: row.distanceKm,
    }));

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
      radiusKm,
      searchCenter: {
        latitude: query.latitude,
        longitude: query.longitude,
      },
    };
  }

  public async findPublicBySlug(slug: string): Promise<PublicPropertyDetailDTO | null> {
    const normalizedSlug = slug.trim().toLowerCase();
    const { mediaCollection } = this.getLookupCollections();

    const pipeline: PipelineStage[] = [
      {
        $match: {
          slug: normalizedSlug,
          status: PROPERTY_STATUSES.PUBLISHED,
          deletedAt: null,
        },
      },
      ...this.buildPublicEligibilityStages(),
      {
        $lookup: {
          from: mediaCollection,
          localField: 'coverMediaId',
          foreignField: '_id',
          pipeline: [{ $project: { _id: 1, url: 1, altText: 1 } }],
          as: 'coverMediaDoc',
        },
      },
      {
        $lookup: {
          from: mediaCollection,
          localField: 'galleryMediaIds',
          foreignField: '_id',
          pipeline: [{ $project: { _id: 1, url: 1, altText: 1 } }],
          as: 'galleryMediaDocs',
        },
      },
      { $limit: 1 },
    ];

    interface DetailRow {
      _id: Types.ObjectId;
      name: string;
      slug: string;
      propertyType: IPropertyDocument['propertyType'];
      shortDescription: string;
      description: string;
      address: string;
      district: IPropertyDocument['district'];
      city: string;
      state: string;
      postalCode: string;
      location: IPropertyDocument['location'];
      contactPhone: string;
      contactEmail: string;
      website?: string | null;
      facilities: IPropertyDocument['facilities'];
      galleryMediaIds: Types.ObjectId[];
      publishedAt: Date | null;
      businessDoc: {
        _id: Types.ObjectId;
        businessName: string;
        businessType: string;
      };
      coverMediaDoc: Array<{ _id: Types.ObjectId; url: string; altText?: string }>;
      galleryMediaDocs: Array<{ _id: Types.ObjectId; url: string; altText?: string }>;
    }

    const [row] = await PropertyModel.aggregate<DetailRow>(pipeline).exec();
    if (!row) return null;

    const galleryMap = new Map<string, PublicPropertyMediaSummary>(
      (row.galleryMediaDocs || []).map((m) => [
        m._id.toString(),
        { id: m._id.toString(), url: m.url, altText: m.altText },
      ])
    );

    const orderedGallery = (row.galleryMediaIds || [])
      .map((id) => galleryMap.get(id.toString()))
      .filter((m): m is PublicPropertyMediaSummary => Boolean(m));

    return {
      id: row._id.toString(),
      name: row.name,
      slug: row.slug,
      propertyType: row.propertyType,
      shortDescription: row.shortDescription,
      description: row.description,
      address: row.address,
      district: row.district,
      city: row.city,
      state: row.state,
      postalCode: row.postalCode,
      location: row.location,
      contactPhone: row.contactPhone,
      contactEmail: row.contactEmail,
      website: row.website ?? null,
      facilities: row.facilities || [],
      coverMedia: row.coverMediaDoc?.[0]
        ? {
            id: row.coverMediaDoc[0]._id.toString(),
            url: row.coverMediaDoc[0].url,
            altText: row.coverMediaDoc[0].altText,
          }
        : null,
      galleryMedia: orderedGallery,
      business: {
        id: row.businessDoc._id.toString(),
        businessName: row.businessDoc.businessName,
        businessType: row.businessDoc.businessType,
      },
      publishedAt: row.publishedAt ?? null,
    };
  }

  public async explainNearbyQuery(
    query: NearbyPropertiesQuery
  ): Promise<Record<string, unknown>> {
    const radiusKm = Math.min(Math.max(query.radius || 25, 0.5), 100);
    const matchFilter = buildPublicMatchFilter({
      district: query.district,
      propertyType: query.propertyType,
      facilities: query.facilities,
    });

    return PropertyModel.aggregate([
      {
        $geoNear: {
          near: {
            type: 'Point',
            coordinates: [query.longitude, query.latitude],
          },
          distanceField: 'distanceMeters',
          maxDistance: radiusKm * 1000,
          spherical: true,
          query: matchFilter,
        },
      },
    ])
      .explain('executionStats') as Promise<Record<string, unknown>>;
  }
}

export const propertyRepository = new PropertyRepository();
