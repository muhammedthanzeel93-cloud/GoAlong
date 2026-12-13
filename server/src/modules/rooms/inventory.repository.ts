import { Types, type ClientSession } from 'mongoose';
import { ROOM_TYPE_STATUSES } from '@keram/constants';
import { runInReplicaSetTransaction } from '../../shared/utils/transaction.util.js';
import { ConflictError } from '../../shared/errors/index.js';
import { RoomTypeModel } from './room-type.model.js';
import { RoomInventoryModel } from './inventory.model.js';
import { roomRepository, RoomRepository } from './room.repository.js';
import { formatUtcDateOnly } from './room-date.util.js';
import type { IRoomInventoryDocument, PublicAvailabilityQuery } from './inventory.types.js';
import type { IRoomTypeDocument } from './room.types.js';

export class InventoryRepository {
  constructor(private readonly roomsRepo: RoomRepository = roomRepository) {}

  public async runTransaction<T>(
    operation: (session: ClientSession) => Promise<T>,
    options: { isProduction?: boolean } = {}
  ): Promise<T> {
    return runInReplicaSetTransaction(operation, options);
  }

  public async findRoomByIdAndBusinessProfile(
    roomTypeId: string,
    businessProfileId: string | Types.ObjectId
  ): Promise<IRoomTypeDocument | null> {
    return this.roomsRepo.findByIdAndBusinessProfile(roomTypeId, businessProfileId);
  }

  public async findInventoryByIdAndRoom(
    inventoryId: string,
    roomTypeId: string,
    businessProfileId: string | Types.ObjectId,
    session?: ClientSession
  ): Promise<IRoomInventoryDocument | null> {
    if (!Types.ObjectId.isValid(inventoryId) || !Types.ObjectId.isValid(roomTypeId)) return null;
    const query = RoomInventoryModel.findOne({
      _id: new Types.ObjectId(inventoryId),
      roomTypeId: new Types.ObjectId(roomTypeId),
      businessProfileId: new Types.ObjectId(businessProfileId.toString()),
    });
    if (session) query.session(session);
    return query.exec();
  }

  public async findInventoryRange(
    roomTypeId: string,
    businessProfileId: string | Types.ObjectId,
    startDate: Date,
    endDate: Date,
    page: number,
    limit: number
  ): Promise<{ items: IRoomInventoryDocument[]; total: number; page: number; limit: number }> {
    const safePage = page > 0 ? page : 1;
    const safeLimit = limit > 0 ? Math.min(limit, 90) : 31;
    const skip = (safePage - 1) * safeLimit;

    const filter = {
      roomTypeId: new Types.ObjectId(roomTypeId),
      businessProfileId: new Types.ObjectId(businessProfileId.toString()),
      date: { $gte: startDate, $lte: endDate },
    };

    const [total, items] = await Promise.all([
      RoomInventoryModel.countDocuments(filter).exec(),
      RoomInventoryModel.find(filter)
        .sort({ date: 1 })
        .skip(skip)
        .limit(safeLimit)
        .exec(),
    ]);

    return { items, total, page: safePage, limit: safeLimit };
  }

  public async upsertInventoryRange(
    propertyId: Types.ObjectId,
    roomTypeId: Types.ObjectId,
    businessProfileId: Types.ObjectId,
    dates: Date[],
    totalUnits: number,
    blockedUnits: number,
    maintenanceUnits: number,
    session: ClientSession
  ): Promise<{ createdCount: number; updatedCount: number; items: IRoomInventoryDocument[] }> {
    const availableUnits = totalUnits - blockedUnits - maintenanceUnits;
    if (availableUnits < 0) {
      throw new ConflictError(
        'Inventory invariant violated: blockedUnits + maintenanceUnits exceed totalUnits'
      );
    }

    const existing = await RoomInventoryModel.find({
      roomTypeId,
      date: { $in: dates },
    })
      .session(session)
      .exec();
    const existingSet = new Set(existing.map((doc) => doc.date.getTime()));

    let createdCount = 0;
    let updatedCount = 0;
    const ops = dates.map((date) => {
      if (existingSet.has(date.getTime())) {
        updatedCount += 1;
      } else {
        createdCount += 1;
      }

      return {
        updateOne: {
          filter: { roomTypeId, date },
          update: {
            $set: {
              propertyId,
              roomTypeId,
              businessProfileId,
              date,
              totalUnits,
              availableUnits,
              blockedUnits,
              maintenanceUnits,
            },
          },
          upsert: true,
        },
      };
    });

    if (ops.length > 0) {
      await RoomInventoryModel.bulkWrite(ops, { session, ordered: true });
    }

    const items = await RoomInventoryModel.find({
      roomTypeId,
      date: { $in: dates },
    })
      .sort({ date: 1 })
      .session(session)
      .exec();

    return { createdCount, updatedCount, items };
  }

  public async patchInventoryAtomic(
    inventoryId: string,
    roomTypeId: string,
    businessProfileId: Types.ObjectId,
    expectedVersion: number,
    nextValues: {
      totalUnits: number;
      availableUnits: number;
      blockedUnits: number;
      maintenanceUnits: number;
    },
    session: ClientSession
  ): Promise<IRoomInventoryDocument | null> {
    return RoomInventoryModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(inventoryId),
        roomTypeId: new Types.ObjectId(roomTypeId),
        businessProfileId,
        __v: expectedVersion,
      },
      {
        $set: {
          totalUnits: nextValues.totalUnits,
          availableUnits: nextValues.availableUnits,
          blockedUnits: nextValues.blockedUnits,
          maintenanceUnits: nextValues.maintenanceUnits,
        },
        $inc: { __v: 1 },
      },
      { new: true, runValidators: true, session }
    ).exec();
  }

  public async blockDatesAtomic(
    roomTypeId: Types.ObjectId,
    businessProfileId: Types.ObjectId,
    dates: Date[],
    units: number,
    blockType: 'MAINTENANCE' | 'OWNER_BLOCK',
    session: ClientSession
  ): Promise<IRoomInventoryDocument[]> {
    const targetField = blockType === 'MAINTENANCE' ? 'maintenanceUnits' : 'blockedUnits';
    const updatedDocs: IRoomInventoryDocument[] = [];

    for (const date of dates) {
      const updated = await RoomInventoryModel.findOneAndUpdate(
        {
          roomTypeId,
          businessProfileId,
          date,
          availableUnits: { $gte: units },
          $expr: {
            $lte: [
              { $add: ['$availableUnits', '$blockedUnits', '$maintenanceUnits'] },
              '$totalUnits',
            ],
          },
        },
        {
          $inc: {
            availableUnits: -units,
            [targetField]: units,
            __v: 1,
          },
        },
        { new: true, session }
      ).exec();

      if (!updated) {
        throw new ConflictError(
          `Insufficient available inventory or uninitialized calendar on ${formatUtcDateOnly(date)} to block ${units} unit(s)`
        );
      }

      updatedDocs.push(updated);
    }

    return updatedDocs;
  }

  public async unblockDatesAtomic(
    roomTypeId: Types.ObjectId,
    businessProfileId: Types.ObjectId,
    dates: Date[],
    units: number,
    blockType: 'MAINTENANCE' | 'OWNER_BLOCK',
    session: ClientSession
  ): Promise<IRoomInventoryDocument[]> {
    const sourceField = blockType === 'MAINTENANCE' ? 'maintenanceUnits' : 'blockedUnits';
    const updatedDocs: IRoomInventoryDocument[] = [];

    for (const date of dates) {
      const updated = await RoomInventoryModel.findOneAndUpdate(
        {
          roomTypeId,
          businessProfileId,
          date,
          [sourceField]: { $gte: units },
          $expr: {
            $lte: [
              { $add: ['$availableUnits', '$blockedUnits', '$maintenanceUnits', units] },
              { $add: ['$totalUnits', units] },
            ],
          },
        },
        {
          $inc: {
            [sourceField]: -units,
            availableUnits: units,
            __v: 1,
          },
        },
        { new: true, session }
      ).exec();

      if (!updated) {
        throw new ConflictError(
          `Insufficient ${sourceField} on ${formatUtcDateOnly(date)} to unblock ${units} unit(s)`
        );
      }

      updatedDocs.push(updated);
    }

    return updatedDocs;
  }

  public async findPublicPropertyAvailability(
    propertyId: string,
    startDate: Date,
    endDate: Date,
    query: PublicAvailabilityQuery
  ): Promise<{
    rooms: IRoomTypeDocument[];
    inventoryDocs: IRoomInventoryDocument[];
  } | null> {
    const isEligible = await this.roomsRepo.isPublicPropertyEligible(propertyId);
    if (!isEligible) return null;

    const roomFilter: Record<string, unknown> = {
      propertyId: new Types.ObjectId(propertyId),
      status: ROOM_TYPE_STATUSES.ACTIVE,
      deletedAt: null,
    };

    if (query.roomTypeId && Types.ObjectId.isValid(query.roomTypeId)) {
      roomFilter._id = new Types.ObjectId(query.roomTypeId);
    }
    if (query.adults !== undefined) {
      roomFilter.maxAdults = { $gte: query.adults };
    }
    if (query.adults !== undefined || query.children !== undefined) {
      const totalGuests = (query.adults ?? 1) + (query.children ?? 0);
      roomFilter.maxOccupancy = { $gte: totalGuests };
    }

    const rooms = await RoomTypeModel.find(roomFilter)
      .select(
        '_id propertyId name slug description roomCategory maxAdults maxChildren maxOccupancy bedConfiguration bedCount roomSize roomSizeUnit facilities basePricePaise currency pricingUnit coverMediaId galleryMediaIds status'
      )
      .sort({ basePricePaise: 1 })
      .lean<IRoomTypeDocument[]>()
      .exec();
    if (rooms.length === 0) {
      return { rooms: [], inventoryDocs: [] };
    }

    const roomIds = rooms.map((r) => r._id);
    const inventoryDocs = await RoomInventoryModel.find({
      propertyId: new Types.ObjectId(propertyId),
      roomTypeId: { $in: roomIds },
      date: { $gte: startDate, $lte: endDate },
    })
      .select('_id propertyId roomTypeId date totalUnits availableUnits blockedUnits maintenanceUnits')
      .sort({ date: 1 })
      .lean<IRoomInventoryDocument[]>()
      .exec();

    return { rooms, inventoryDocs };
  }

  public async explainInventoryRangeQuery(
    roomTypeId: string,
    startDate: Date,
    endDate: Date
  ): Promise<Record<string, unknown>> {
    const explained = await RoomInventoryModel.find({
      roomTypeId: new Types.ObjectId(roomTypeId),
      date: { $gte: startDate, $lte: endDate },
    })
      .sort({ date: 1 })
      .explain('executionStats');
    return explained as unknown as Record<string, unknown>;
  }

  public async explainPropertyInventoryAvailabilityQuery(
    propertyId: string,
    startDate: Date,
    endDate: Date
  ): Promise<Record<string, unknown>> {
    const explained = await RoomInventoryModel.find({
      propertyId: new Types.ObjectId(propertyId),
      date: { $gte: startDate, $lte: endDate },
    })
      .sort({ date: 1 })
      .explain('executionStats');
    return explained as unknown as Record<string, unknown>;
  }
}

export const inventoryRepository = new InventoryRepository();
