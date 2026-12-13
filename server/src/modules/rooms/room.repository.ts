import {
  Types,
  type ClientSession,
  type FilterQuery,
  type PipelineStage,
} from 'mongoose';
import {
  ACCOUNT_STATUSES,
  PROPERTY_STATUSES,
  ROOM_TYPE_STATUSES,
  VERIFICATION_STATUSES,
  type RoomTypeStatus,
} from '@keram/constants';
import { AccountModel } from '../auth/account.model.js';
import { BusinessProfileModel } from '../users/business-profile.model.js';
import { MediaModel } from '../media/media.model.js';
import type { IMediaDocument } from '../media/media.types.js';
import { PropertyModel } from '../properties/property.model.js';
import type { IPropertyDocument } from '../properties/property.types.js';
import { runInReplicaSetTransaction } from '../../shared/utils/transaction.util.js';
import { RoomTypeModel } from './room-type.model.js';
import type {
  BusinessListRoomsQuery,
  IRoomTypeDocument,
  PaginatedRoomsResult,
  PublicListPropertyRoomsQuery,
  PublicRoomMediaSummary,
  PublicRoomTypeDetailDTO,
  PublicRoomTypeSummaryDTO,
} from './room.types.js';

function buildPublicRoomSort(sortBy?: PublicListPropertyRoomsQuery['sortBy']): Record<string, 1 | -1> {
  switch (sortBy) {
    case 'price_desc':
      return { basePricePaise: -1, createdAt: -1 };
    case 'occupancy_desc':
      return { maxOccupancy: -1, basePricePaise: 1 };
    case 'newest':
      return { createdAt: -1 };
    case 'price_asc':
    default:
      return { basePricePaise: 1, createdAt: -1 };
  }
}

export class RoomRepository {
  public async runTransaction<T>(
    operation: (session: ClientSession) => Promise<T>,
    options: { isProduction?: boolean } = {}
  ): Promise<T> {
    return runInReplicaSetTransaction(operation, options);
  }

  public async findPropertyByIdAndBusinessProfile(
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

  public async findMediaByIds(mediaIds: string[]): Promise<IMediaDocument[]> {
    const objectIds = mediaIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    if (objectIds.length === 0) return [];
    return MediaModel.find({ _id: { $in: objectIds } }).exec();
  }

  public async slugExistsInProperty(
    propertyId: string | Types.ObjectId,
    slug: string,
    excludeRoomTypeId?: string
  ): Promise<boolean> {
    const filter: FilterQuery<IRoomTypeDocument> = {
      propertyId: new Types.ObjectId(propertyId.toString()),
      slug,
    };
    if (excludeRoomTypeId && Types.ObjectId.isValid(excludeRoomTypeId)) {
      filter._id = { $ne: new Types.ObjectId(excludeRoomTypeId) };
    }
    const found = await RoomTypeModel.exists(filter).exec();
    return Boolean(found);
  }

  public async createRoomType(
    data: Partial<IRoomTypeDocument>,
    session?: ClientSession
  ): Promise<IRoomTypeDocument> {
    const [created] = await RoomTypeModel.create([data], session ? { session } : {});
    return created;
  }

  public async findByIdAndBusinessProfile(
    roomTypeId: string,
    businessProfileId: string | Types.ObjectId
  ): Promise<IRoomTypeDocument | null> {
    if (!Types.ObjectId.isValid(roomTypeId)) return null;
    return RoomTypeModel.findOne({
      _id: new Types.ObjectId(roomTypeId),
      businessProfileId: new Types.ObjectId(businessProfileId.toString()),
      deletedAt: null,
    }).exec();
  }

  public async updateByIdAndBusinessProfileConditional(
    roomTypeId: string,
    businessProfileId: string | Types.ObjectId,
    expectedStatuses: RoomTypeStatus[],
    updates: Record<string, unknown>,
    session?: ClientSession
  ): Promise<IRoomTypeDocument | null> {
    return RoomTypeModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(roomTypeId),
        businessProfileId: new Types.ObjectId(businessProfileId.toString()),
        status: { $in: expectedStatuses },
        deletedAt: null,
      },
      { $set: updates },
      { new: true, runValidators: true, session }
    ).exec();
  }

  public async softArchiveByIdAndBusinessProfile(
    roomTypeId: string,
    businessProfileId: string | Types.ObjectId,
    updatedBy: Types.ObjectId,
    session?: ClientSession
  ): Promise<IRoomTypeDocument | null> {
    return RoomTypeModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(roomTypeId),
        businessProfileId: new Types.ObjectId(businessProfileId.toString()),
        deletedAt: null,
      },
      {
        $set: {
          status: ROOM_TYPE_STATUSES.ARCHIVED,
          deletedAt: new Date(),
          updatedBy,
        },
      },
      { new: true, session }
    ).exec();
  }

  public async findBusinessPropertyRooms(
    propertyId: string,
    businessProfileId: string | Types.ObjectId,
    query: BusinessListRoomsQuery
  ): Promise<{ items: IRoomTypeDocument[]; total: number; page: number; limit: number }> {
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 50) : 20;
    const skip = (page - 1) * limit;

    const filter: FilterQuery<IRoomTypeDocument> = {
      propertyId: new Types.ObjectId(propertyId),
      businessProfileId: new Types.ObjectId(businessProfileId.toString()),
      deletedAt: null,
    };
    if (query.status) filter.status = query.status;
    if (query.roomCategory) filter.roomCategory = query.roomCategory;

    const sortField = query.sortBy || 'createdAt';
    const sortDir = query.sortOrder === 'asc' ? 1 : -1;

    const [total, items] = await Promise.all([
      RoomTypeModel.countDocuments(filter).exec(),
      RoomTypeModel.find(filter)
        .sort({ [sortField]: sortDir })
        .skip(skip)
        .limit(limit)
        .exec(),
    ]);

    return { items, total, page, limit };
  }

  private getLookupCollections() {
    return {
      propertiesCollection: PropertyModel.collection.collectionName,
      businessProfilesCollection: BusinessProfileModel.collection.collectionName,
      accountsCollection: AccountModel.collection.collectionName,
      mediaCollection: MediaModel.collection.collectionName,
    };
  }

  private buildPublicEligibilityStages(): PipelineStage[] {
    const {
      propertiesCollection,
      businessProfilesCollection,
      accountsCollection,
    } = this.getLookupCollections();

    return [
      {
        $lookup: {
          from: propertiesCollection,
          let: { propId: '$propertyId' },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ['$_id', '$$propId'] },
                status: PROPERTY_STATUSES.PUBLISHED,
                deletedAt: null,
              },
            },
            {
              $project: {
                _id: 1,
                businessProfileId: 1,
                name: 1,
                slug: 1,
                district: 1,
                city: 1,
              },
            },
          ],
          as: 'propertyDoc',
        },
      },
      { $unwind: '$propertyDoc' },
      {
        $lookup: {
          from: businessProfilesCollection,
          let: { bpId: '$propertyDoc.businessProfileId' },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ['$_id', '$$bpId'] },
                verificationStatus: VERIFICATION_STATUSES.VERIFIED,
              },
            },
            { $project: { _id: 1, accountId: 1 } },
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

  public async isPublicPropertyEligible(propertyId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(propertyId)) return false;
    const { businessProfilesCollection, accountsCollection } = this.getLookupCollections();
    const [eligible] = await PropertyModel.aggregate<{ _id: Types.ObjectId }>([
      {
        $match: {
          _id: new Types.ObjectId(propertyId),
          status: PROPERTY_STATUSES.PUBLISHED,
          deletedAt: null,
        },
      },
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
            { $project: { _id: 1, accountId: 1 } },
          ],
          as: 'bpDoc',
        },
      },
      { $unwind: '$bpDoc' },
      {
        $lookup: {
          from: accountsCollection,
          let: { accId: '$bpDoc.accountId' },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ['$_id', '$$accId'] },
                status: ACCOUNT_STATUSES.ACTIVE,
              },
            },
            { $project: { _id: 1 } },
          ],
          as: 'accDoc',
        },
      },
      { $unwind: '$accDoc' },
      { $project: { _id: 1 } },
      { $limit: 1 },
    ]).exec();

    return Boolean(eligible);
  }

  public async findPublicPropertyRooms(
    propertyId: string,
    query: PublicListPropertyRoomsQuery
  ): Promise<PaginatedRoomsResult<PublicRoomTypeSummaryDTO> | null> {
    const propertyEligible = await this.isPublicPropertyEligible(propertyId);
    if (!propertyEligible) return null;

    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? Math.min(query.limit, 50) : 20;
    const skip = (page - 1) * limit;

    const matchStage: Record<string, unknown> = {
      propertyId: new Types.ObjectId(propertyId),
      status: ROOM_TYPE_STATUSES.ACTIVE,
      deletedAt: null,
    };
    if (query.roomCategory) matchStage.roomCategory = query.roomCategory;
    if (query.minOccupancy !== undefined) {
      matchStage.maxOccupancy = { $gte: query.minOccupancy };
    }

    const sortStage = buildPublicRoomSort(query.sortBy);
    const { mediaCollection } = this.getLookupCollections();

    const pipeline: PipelineStage[] = [
      { $match: matchStage },
      { $sort: sortStage },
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

    interface RoomRow {
      _id: Types.ObjectId;
      propertyId: Types.ObjectId;
      name: string;
      slug: string;
      description: string;
      roomCategory: IRoomTypeDocument['roomCategory'];
      maxAdults: number;
      maxChildren: number;
      maxOccupancy: number;
      bedConfiguration: string;
      bedCount: number;
      roomSize: number;
      roomSizeUnit: IRoomTypeDocument['roomSizeUnit'];
      facilities: IRoomTypeDocument['facilities'];
      basePricePaise: number;
      currency: 'INR';
      pricingUnit: IRoomTypeDocument['pricingUnit'];
      coverMediaDoc: Array<{ _id: Types.ObjectId; url: string; altText?: string }>;
    }

    const [facet] = await RoomTypeModel.aggregate<{
      metadata: Array<{ total: number }>;
      data: RoomRow[];
    }>(pipeline).exec();

    const total = facet?.metadata?.[0]?.total ?? 0;
    const rows = facet?.data ?? [];
    const totalPages = Math.ceil(total / limit) || 1;

    return {
      items: rows.map((row) => ({
        id: row._id.toString(),
        propertyId: row.propertyId.toString(),
        name: row.name,
        slug: row.slug,
        description: row.description,
        roomCategory: row.roomCategory,
        maxAdults: row.maxAdults,
        maxChildren: row.maxChildren,
        maxOccupancy: row.maxOccupancy,
        bedConfiguration: row.bedConfiguration,
        bedCount: row.bedCount,
        roomSize: row.roomSize,
        roomSizeUnit: row.roomSizeUnit,
        facilities: row.facilities || [],
        basePricePaise: row.basePricePaise,
        currency: row.currency,
        pricingUnit: row.pricingUnit,
        coverMedia: row.coverMediaDoc?.[0]
          ? {
              id: row.coverMediaDoc[0]._id.toString(),
              url: row.coverMediaDoc[0].url,
              altText: row.coverMediaDoc[0].altText,
            }
          : null,
      })),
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

  public async findPublicRoomById(roomTypeId: string): Promise<PublicRoomTypeDetailDTO | null> {
    if (!Types.ObjectId.isValid(roomTypeId)) return null;
    const { mediaCollection } = this.getLookupCollections();

    const pipeline: PipelineStage[] = [
      {
        $match: {
          _id: new Types.ObjectId(roomTypeId),
          status: ROOM_TYPE_STATUSES.ACTIVE,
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
      propertyId: Types.ObjectId;
      name: string;
      slug: string;
      description: string;
      roomCategory: IRoomTypeDocument['roomCategory'];
      maxAdults: number;
      maxChildren: number;
      maxOccupancy: number;
      bedConfiguration: string;
      bedCount: number;
      roomSize: number;
      roomSizeUnit: IRoomTypeDocument['roomSizeUnit'];
      facilities: IRoomTypeDocument['facilities'];
      basePricePaise: number;
      currency: 'INR';
      pricingUnit: IRoomTypeDocument['pricingUnit'];
      galleryMediaIds: Types.ObjectId[];
      propertyDoc: {
        _id: Types.ObjectId;
        name: string;
        slug: string;
        district: string;
        city: string;
      };
      coverMediaDoc: Array<{ _id: Types.ObjectId; url: string; altText?: string }>;
      galleryMediaDocs: Array<{ _id: Types.ObjectId; url: string; altText?: string }>;
    }

    const [row] = await RoomTypeModel.aggregate<DetailRow>(pipeline).exec();
    if (!row) return null;

    const galleryMap = new Map<string, PublicRoomMediaSummary>(
      (row.galleryMediaDocs || []).map((m) => [
        m._id.toString(),
        { id: m._id.toString(), url: m.url, altText: m.altText },
      ])
    );

    const orderedGallery = (row.galleryMediaIds || [])
      .map((id) => galleryMap.get(id.toString()))
      .filter((m): m is PublicRoomMediaSummary => Boolean(m));

    return {
      id: row._id.toString(),
      propertyId: row.propertyId.toString(),
      name: row.name,
      slug: row.slug,
      description: row.description,
      roomCategory: row.roomCategory,
      maxAdults: row.maxAdults,
      maxChildren: row.maxChildren,
      maxOccupancy: row.maxOccupancy,
      bedConfiguration: row.bedConfiguration,
      bedCount: row.bedCount,
      roomSize: row.roomSize,
      roomSizeUnit: row.roomSizeUnit,
      facilities: row.facilities || [],
      basePricePaise: row.basePricePaise,
      currency: row.currency,
      pricingUnit: row.pricingUnit,
      coverMedia: row.coverMediaDoc?.[0]
        ? {
            id: row.coverMediaDoc[0]._id.toString(),
            url: row.coverMediaDoc[0].url,
            altText: row.coverMediaDoc[0].altText,
          }
        : null,
      galleryMedia: orderedGallery,
      property: {
        id: row.propertyDoc._id.toString(),
        name: row.propertyDoc.name,
        slug: row.propertyDoc.slug,
        district: row.propertyDoc.district,
        city: row.propertyDoc.city,
      },
    };
  }
}

export const roomRepository = new RoomRepository();
