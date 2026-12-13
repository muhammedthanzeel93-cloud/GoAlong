import {
  Types,
  type ClientSession,
  type FilterQuery,
  type PipelineStage,
} from 'mongoose';
import {
  ACCOUNT_STATUSES,
  PACKAGE_STATUSES,
  VERIFICATION_STATUSES,
  type KeralaDistrict,
  type PackageStatus,
} from '@keram/constants';
import { AccountModel, type IAccountDocument } from '../auth/account.model.js';
import { AgencyModel } from '../agencies/agency.model.js';
import type { IAgencyDocument } from '../agencies/agency.types.js';
import { DestinationModel } from '../destinations/destination.model.js';
import type { IDestinationDocument } from '../destinations/destinations.types.js';
import { MediaModel } from '../media/media.model.js';
import type { IMediaDocument } from '../media/media.types.js';
import { runInReplicaSetTransaction } from '../../shared/utils/transaction.util.js';
import { TravelPackageModel } from './package.model.js';
import type {
  AdminListPackagesQuery,
  BusinessListPackagesQuery,
  ITravelPackageDocument,
  PaginatedResult,
  PublicPackageDetailDTO,
  PublicPackageMediaSummary,
  PublicPackageSummaryDTO,
  PublicPackagesQuery,
} from './package.types.js';

function escapeRegex(str: string): string {
  return str.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
}

function buildPublicMatchFilter(
  query: PublicPackagesQuery & { q?: string }
): Record<string, unknown> {
  const filter: Record<string, unknown> = {
    status: PACKAGE_STATUSES.PUBLISHED,
    deletedAt: null,
  };

  if (query.packageCategory) {
    filter.packageCategory = query.packageCategory;
  }

  if (query.district) {
    filter.districts = query.district;
  }

  if (query.destinationId && Types.ObjectId.isValid(query.destinationId)) {
    filter.destinationIds = new Types.ObjectId(query.destinationId);
  }

  if (query.minDays !== undefined || query.maxDays !== undefined) {
    const daysFilter: Record<string, number> = {};
    if (query.minDays !== undefined) daysFilter.$gte = query.minDays;
    if (query.maxDays !== undefined) daysFilter.$lte = query.maxDays;
    filter.durationDays = daysFilter;
  }

  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    const priceFilter: Record<string, number> = {};
    if (query.minPrice !== undefined) priceFilter.$gte = query.minPrice;
    if (query.maxPrice !== undefined) priceFilter.$lte = query.maxPrice;
    filter.basePrice = priceFilter;
  }

  if (query.q && query.q.trim().length > 0) {
    const sanitized = escapeRegex(query.q.trim());
    const regex = new RegExp(sanitized, 'i');
    filter.$or = [
      { title: regex },
      { shortDescription: regex },
      { tags: regex },
      { startLocation: regex },
      { endLocation: regex },
    ];
  }

  return filter;
}

function buildPublicSort(sortBy?: PublicPackagesQuery['sortBy']): Record<string, 1 | -1> {
  switch (sortBy) {
    case 'price_asc':
      return { basePrice: 1, publishedAt: -1 };
    case 'price_desc':
      return { basePrice: -1, publishedAt: -1 };
    case 'duration_asc':
      return { durationDays: 1, publishedAt: -1 };
    case 'duration_desc':
      return { durationDays: -1, publishedAt: -1 };
    case 'newest':
    default:
      return { publishedAt: -1, createdAt: -1 };
  }
}

export class PackageRepository {
  public async runTransaction<T>(
    operation: (session: ClientSession) => Promise<T>,
    options: { isProduction?: boolean } = {}
  ): Promise<T> {
    return runInReplicaSetTransaction(operation, options);
  }

  public async findAgencyById(
    agencyId: string | Types.ObjectId,
    session?: ClientSession
  ): Promise<IAgencyDocument | null> {
    if (!Types.ObjectId.isValid(agencyId.toString())) return null;
    const query = AgencyModel.findById(agencyId);
    if (session) query.session(session);
    return query.exec();
  }

  public async findAccountById(
    accountId: string | Types.ObjectId,
    session?: ClientSession
  ): Promise<IAccountDocument | null> {
    if (!Types.ObjectId.isValid(accountId.toString())) return null;
    const query = AccountModel.findById(accountId);
    if (session) query.session(session);
    return query.exec();
  }

  public async findDestinationsByIds(ids: string[]): Promise<IDestinationDocument[]> {
    const objectIds = ids
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    if (objectIds.length === 0) return [];
    return DestinationModel.find({ _id: { $in: objectIds } }).exec();
  }

  public async findMediaByIds(ids: string[]): Promise<IMediaDocument[]> {
    const objectIds = ids
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    if (objectIds.length === 0) return [];
    return MediaModel.find({ _id: { $in: objectIds } }).exec();
  }

  public async countBySlug(slug: string, excludePackageId?: string): Promise<number> {
    const filter: FilterQuery<ITravelPackageDocument> = { slug: slug.toLowerCase() };
    if (excludePackageId && Types.ObjectId.isValid(excludePackageId)) {
      filter._id = { $ne: new Types.ObjectId(excludePackageId) };
    }
    return TravelPackageModel.countDocuments(filter).exec();
  }

  public async createPackage(
    data: Partial<ITravelPackageDocument>,
    session: ClientSession
  ): Promise<ITravelPackageDocument> {
    const docs = await TravelPackageModel.create([data], { session });
    const created = docs[0];
    if (!created) {
      throw new Error('Failed to create travel package');
    }
    return created;
  }

  public async findById(
    packageId: string,
    includeArchived = false,
    session?: ClientSession
  ): Promise<ITravelPackageDocument | null> {
    if (!Types.ObjectId.isValid(packageId)) return null;
    const filter: FilterQuery<ITravelPackageDocument> = {
      _id: new Types.ObjectId(packageId),
    };
    if (!includeArchived) {
      filter.deletedAt = null;
    }
    const query = TravelPackageModel.findOne(filter);
    if (session) query.session(session);
    return query.exec();
  }

  public async findByIdAndAgency(
    packageId: string,
    agencyId: string | Types.ObjectId,
    session?: ClientSession
  ): Promise<ITravelPackageDocument | null> {
    if (
      !Types.ObjectId.isValid(packageId) ||
      !Types.ObjectId.isValid(agencyId.toString())
    ) {
      return null;
    }
    const query = TravelPackageModel.findOne({
      _id: new Types.ObjectId(packageId),
      agencyId: new Types.ObjectId(agencyId.toString()),
      deletedAt: null,
    });
    if (session) query.session(session);
    return query.exec();
  }

  public async updateByIdAndAgencyConditional(
    packageId: string,
    agencyId: string | Types.ObjectId,
    allowedStatuses: readonly PackageStatus[],
    updates: Partial<ITravelPackageDocument>,
    session: ClientSession
  ): Promise<ITravelPackageDocument | null> {
    return TravelPackageModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(packageId),
        agencyId: new Types.ObjectId(agencyId.toString()),
        deletedAt: null,
        status: { $in: [...allowedStatuses] },
      },
      { $set: updates },
      { new: true, runValidators: true, session }
    ).exec();
  }

  public async conditionalStatusTransition(
    packageId: string,
    expectedStatuses: readonly PackageStatus[],
    updates: Partial<ITravelPackageDocument>,
    session: ClientSession
  ): Promise<ITravelPackageDocument | null> {
    return TravelPackageModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(packageId),
        deletedAt: null,
        status: { $in: [...expectedStatuses] },
      },
      { $set: updates },
      { new: true, runValidators: true, session }
    ).exec();
  }

  public async softArchiveByIdAndAgency(
    packageId: string,
    agencyId: string | Types.ObjectId,
    updatedBy: Types.ObjectId,
    session: ClientSession
  ): Promise<ITravelPackageDocument | null> {
    return TravelPackageModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(packageId),
        agencyId: new Types.ObjectId(agencyId.toString()),
        deletedAt: null,
      },
      {
        $set: {
          status: PACKAGE_STATUSES.ARCHIVED,
          deletedAt: new Date(),
          updatedBy,
        },
      },
      { new: true, session }
    ).exec();
  }

  public async findBusinessPackages(
    agencyId: string | Types.ObjectId,
    query: BusinessListPackagesQuery
  ): Promise<{ items: ITravelPackageDocument[]; total: number; page: number; limit: number }> {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 50) : 20;
    const skip = (page - 1) * limit;

    const filter: FilterQuery<ITravelPackageDocument> = {
      agencyId: new Types.ObjectId(agencyId.toString()),
      deletedAt: null,
    };

    if (query.status) filter.status = query.status;
    if (query.packageCategory) filter.packageCategory = query.packageCategory;
    if (query.search && query.search.trim().length > 0) {
      const escaped = escapeRegex(query.search.trim());
      filter.$or = [
        { title: { $regex: escaped, $options: 'i' } },
        { slug: { $regex: escaped, $options: 'i' } },
      ];
    }

    const sortField = query.sortBy || 'createdAt';
    const sortDir = query.sortOrder === 'asc' ? 1 : -1;

    const [total, items] = await Promise.all([
      TravelPackageModel.countDocuments(filter).exec(),
      TravelPackageModel.find(filter)
        .sort({ [sortField]: sortDir })
        .skip(skip)
        .limit(limit)
        .exec(),
    ]);

    return { items, total, page, limit };
  }

  public async findAdminPackages(
    query: AdminListPackagesQuery
  ): Promise<{
    items: Array<ITravelPackageDocument & { agencyName?: string }>;
    total: number;
    page: number;
    limit: number;
  }> {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 100) : 20;
    const skip = (page - 1) * limit;

    const filter: FilterQuery<ITravelPackageDocument> = {};
    if (query.status) filter.status = query.status;
    if (query.agencyId && Types.ObjectId.isValid(query.agencyId)) {
      filter.agencyId = new Types.ObjectId(query.agencyId);
    }
    if (query.packageCategory) filter.packageCategory = query.packageCategory;
    if (query.search && query.search.trim().length > 0) {
      const escaped = escapeRegex(query.search.trim());
      filter.$or = [
        { title: { $regex: escaped, $options: 'i' } },
        { slug: { $regex: escaped, $options: 'i' } },
      ];
    }

    const sortField = query.sortBy || 'submittedAt';
    const sortDir = query.sortOrder === 'asc' ? 1 : -1;

    const [total, docs] = await Promise.all([
      TravelPackageModel.countDocuments(filter).exec(),
      TravelPackageModel.find(filter)
        .sort({ [sortField]: sortDir, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
    ]);

    const agencyIds = Array.from(new Set(docs.map((d) => d.agencyId.toString()))).map(
      (id) => new Types.ObjectId(id)
    );
    const agencies =
      agencyIds.length > 0
        ? await AgencyModel.find({ _id: { $in: agencyIds } })
            .select('_id agencyName')
            .exec()
        : [];
    const agencyNameMap = new Map(agencies.map((a) => [a._id.toString(), a.agencyName]));

    const enriched = docs.map((d) => {
      const item = d as ITravelPackageDocument & { agencyName?: string };
      item.agencyName = agencyNameMap.get(d.agencyId.toString());
      return item;
    });

    return { items: enriched, total, page, limit };
  }

  /**
   * Executes indexed public package discovery enforcing:
   * - status = PUBLISHED
   * - deletedAt = null
   * - owning agency verificationStatus = VERIFIED
   * - owning business account status = ACTIVE
   */
  public async findPublicPackages(
    query: PublicPackagesQuery & { q?: string }
  ): Promise<PaginatedResult<PublicPackageSummaryDTO>> {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 50) : 20;
    const skip = (page - 1) * limit;

    const matchStage = buildPublicMatchFilter(query);
    const sortStage = buildPublicSort(query.sortBy);

    const pipeline: PipelineStage[] = [
      { $match: matchStage },
      { $sort: sortStage },
      {
        $lookup: {
          from: 'agencies',
          let: { aid: '$agencyId' },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ['$_id', '$$aid'] },
                verificationStatus: VERIFICATION_STATUSES.VERIFIED,
              },
            },
            {
              $project: {
                _id: 1,
                accountId: 1,
                agencyName: 1,
                district: 1,
                businessCategory: 1,
              },
            },
          ],
          as: 'agencyDoc',
        },
      },
      { $unwind: '$agencyDoc' },
      {
        $lookup: {
          from: 'accounts',
          let: { accId: '$agencyDoc.accountId' },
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
      {
        $facet: {
          metadata: [{ $count: 'total' }],
          data: [
            { $skip: skip },
            { $limit: limit },
            {
              $lookup: {
                from: 'media',
                localField: 'coverMediaId',
                foreignField: '_id',
                pipeline: [{ $project: { _id: 1, url: 1, altText: 1 } }],
                as: 'coverMediaDoc',
              },
            },
            {
              $lookup: {
                from: 'destinations',
                localField: 'destinationIds',
                foreignField: '_id',
                pipeline: [{ $project: { _id: 1, name: 1, slug: 1, district: 1 } }],
                as: 'destinationDocs',
              },
            },
          ],
        },
      },
    ];

    interface AggregatedRow {
      _id: Types.ObjectId;
      title: string;
      slug: string;
      shortDescription: string;
      packageCategory: PublicPackageSummaryDTO['packageCategory'];
      tags: string[];
      districts: KeralaDistrict[];
      startLocation: string;
      endLocation: string;
      durationDays: number;
      durationNights: number;
      currency: 'INR';
      basePrice: number;
      childPrice?: number | null;
      pricingUnit: PublicPackageSummaryDTO['pricingUnit'];
      publishedAt: Date | null;
      agencyDoc: {
        _id: Types.ObjectId;
        agencyName: string;
        district: KeralaDistrict;
        businessCategory: string;
      };
      coverMediaDoc?: Array<{ _id: Types.ObjectId; url: string; altText?: string }>;
      destinationDocs?: Array<{
        _id: Types.ObjectId;
        name: string;
        slug: string;
        district: KeralaDistrict;
      }>;
    }

    const [facetResult] = await TravelPackageModel.aggregate(pipeline).exec();
    const total: number = facetResult?.metadata?.[0]?.total || 0;
    const rawRows: AggregatedRow[] = facetResult?.data || [];
    const totalPages = Math.ceil(total / limit) || 1;

    const items: PublicPackageSummaryDTO[] = rawRows.map((row) => {
      const cover = row.coverMediaDoc?.[0];
      return {
        id: row._id.toString(),
        title: row.title,
        slug: row.slug,
        shortDescription: row.shortDescription,
        packageCategory: row.packageCategory,
        tags: row.tags || [],
        districts: row.districts || [],
        startLocation: row.startLocation,
        endLocation: row.endLocation,
        durationDays: row.durationDays,
        durationNights: row.durationNights,
        currency: row.currency,
        basePrice: row.basePrice,
        childPrice: row.childPrice ?? null,
        pricingUnit: row.pricingUnit,
        coverMedia: cover
          ? {
              id: cover._id.toString(),
              url: cover.url,
              altText: cover.altText,
            }
          : null,
        agency: {
          id: row.agencyDoc._id.toString(),
          agencyName: row.agencyDoc.agencyName,
          district: row.agencyDoc.district,
          businessCategory: row.agencyDoc.businessCategory,
        },
        destinations: (row.destinationDocs || []).map((d) => ({
          id: d._id.toString(),
          name: d.name,
          slug: d.slug,
          district: d.district,
        })),
        publishedAt: row.publishedAt ?? null,
      };
    });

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
   * Retrieves a single publicly eligible package by slug.
   */
  public async findPublicBySlug(slug: string): Promise<PublicPackageDetailDTO | null> {
    const pkg = await TravelPackageModel.findOne({
      slug: slug.trim().toLowerCase(),
      status: PACKAGE_STATUSES.PUBLISHED,
      deletedAt: null,
    }).exec();

    if (!pkg) return null;

    const agency = await this.findAgencyById(pkg.agencyId);
    if (!agency || agency.verificationStatus !== VERIFICATION_STATUSES.VERIFIED) {
      return null;
    }

    const account = await this.findAccountById(agency.accountId);
    if (!account || account.status !== ACCOUNT_STATUSES.ACTIVE) {
      return null;
    }

    const mediaIds = Array.from(
      new Set([
        pkg.coverMediaId.toString(),
        ...(pkg.galleryMediaIds || []).map((id) => id.toString()),
      ])
    );

    const [mediaDocs, destDocs] = await Promise.all([
      this.findMediaByIds(mediaIds),
      this.findDestinationsByIds(pkg.destinationIds.map((id) => id.toString())),
    ]);

    const mediaMap = new Map<string, PublicPackageMediaSummary>(
      mediaDocs.map((m) => [
        m._id.toString(),
        { id: m._id.toString(), url: m.url, altText: m.altText },
      ])
    );

    return {
      id: pkg._id.toString(),
      title: pkg.title,
      slug: pkg.slug,
      shortDescription: pkg.shortDescription,
      description: pkg.description,
      packageCategory: pkg.packageCategory,
      tags: pkg.tags || [],
      districts: pkg.districts || [],
      startLocation: pkg.startLocation,
      endLocation: pkg.endLocation,
      durationDays: pkg.durationDays,
      durationNights: pkg.durationNights,
      currency: pkg.currency,
      basePrice: pkg.basePrice,
      childPrice: pkg.childPrice ?? null,
      pricingUnit: pkg.pricingUnit,
      groupPricing: pkg.groupPricing
        ? {
            minGroupSize: pkg.groupPricing.minGroupSize,
            maxGroupSize: pkg.groupPricing.maxGroupSize ?? null,
            pricePerPerson: pkg.groupPricing.pricePerPerson,
          }
        : null,
      inclusions: pkg.inclusions,
      exclusions: pkg.exclusions,
      importantInformation: pkg.importantInformation ?? null,
      cancellationPolicy: pkg.cancellationPolicy,
      itinerary: (pkg.itinerary || []).map((day) => ({
        dayNumber: day.dayNumber,
        title: day.title,
        description: day.description,
        activities: day.activities || [],
        destinationId: day.destinationId ? day.destinationId.toString() : null,
        estimatedDuration: day.estimatedDuration,
      })),
      coverMedia: mediaMap.get(pkg.coverMediaId.toString()) || null,
      galleryMedia: (pkg.galleryMediaIds || [])
        .map((id) => mediaMap.get(id.toString()))
        .filter((m): m is PublicPackageMediaSummary => Boolean(m)),
      agency: {
        id: agency._id.toString(),
        agencyName: agency.agencyName,
        district: agency.district,
        businessCategory: agency.businessCategory,
      },
      destinations: destDocs.map((d) => ({
        id: d._id.toString(),
        name: d.name,
        slug: d.slug,
        district: d.district,
      })),
      publishedAt: pkg.publishedAt ?? null,
    };
  }

  /**
   * Returns MongoDB execution stats for verifying index scans on public discovery queries.
   */
  public async explainPublicQuery(
    query: PublicPackagesQuery & { q?: string }
  ): Promise<Record<string, unknown>> {
    const filter = buildPublicMatchFilter(query);
    const sort = buildPublicSort(query.sortBy);
    const result = await TravelPackageModel.find(filter)
      .sort(sort)
      .limit(20)
      .explain('executionStats')
      .exec();
    return result as unknown as Record<string, unknown>;
  }
}

export const packageRepository = new PackageRepository();
