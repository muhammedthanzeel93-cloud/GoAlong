import { Types, type ClientSession } from 'mongoose';
import {
  BOOKING_STATUSES,
  HOLD_STATUSES,
} from '@keram/constants';
import { AccountModel, type IAccountDocument } from '../auth/account.model.js';
import {
  BusinessProfileModel,
  type IBusinessProfileDocument,
} from '../users/business-profile.model.js';
import { PropertyModel } from '../properties/property.model.js';
import type { IPropertyDocument } from '../properties/property.types.js';
import { RoomTypeModel } from '../rooms/room-type.model.js';
import type { IRoomTypeDocument } from '../rooms/room.types.js';
import { RoomInventoryModel } from '../rooms/inventory.model.js';
import { formatUtcDateOnly } from '../rooms/room-date.util.js';
import { runInReplicaSetTransaction } from '../../shared/utils/transaction.util.js';
import { ConflictError } from '../../shared/errors/index.js';
import { BookingModel } from './booking.model.js';
import { InventoryHoldModel } from './inventory-hold.model.js';
import { BookingIdempotencyModel } from './booking-idempotency.model.js';
import { PaymentModel } from '../payments/payment.model.js';
import type { IPaymentDocument } from '../payments/payment.types.js';
import type {
  HoldResponseDTO,
  IBookingDocument,
  IBookingIdempotencyDocument,
  IInventoryHoldDocument,
  ListTouristBookingsQueryDTO,
} from './booking.types.js';

function isDuplicateKeyError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: number }).code === 11000
  );
}

export interface BookingEligibilityContext {
  touristAccount: IAccountDocument | null;
  property: IPropertyDocument | null;
  businessProfile: IBusinessProfileDocument | null;
  businessOwnerAccount: IAccountDocument | null;
  roomType: IRoomTypeDocument | null;
}

export class BookingRepository {
  public async runTransaction<T>(
    operation: (session: ClientSession) => Promise<T>,
    options: { isProduction?: boolean } = {}
  ): Promise<T> {
    return runInReplicaSetTransaction(operation, options);
  }

  public async loadBookingContext(
    touristAccountId: string,
    propertyId: string,
    roomTypeId: string,
    session?: ClientSession
  ): Promise<BookingEligibilityContext> {
    if (
      !Types.ObjectId.isValid(touristAccountId) ||
      !Types.ObjectId.isValid(propertyId) ||
      !Types.ObjectId.isValid(roomTypeId)
    ) {
      return {
        touristAccount: null,
        property: null,
        businessProfile: null,
        businessOwnerAccount: null,
        roomType: null,
      };
    }

    const qOpts = session ? { session } : undefined;
    const [touristAccount, property, roomType] = await Promise.all([
      AccountModel.findById(touristAccountId, null, qOpts).exec(),
      PropertyModel.findOne({ _id: new Types.ObjectId(propertyId), deletedAt: null }, null, qOpts).exec(),
      RoomTypeModel.findOne({ _id: new Types.ObjectId(roomTypeId), deletedAt: null }, null, qOpts).exec(),
    ]);

    if (!property) {
      return {
        touristAccount,
        property: null,
        businessProfile: null,
        businessOwnerAccount: null,
        roomType,
      };
    }

    const businessProfile = await BusinessProfileModel.findById(
      property.businessProfileId,
      null,
      qOpts
    ).exec();

    const businessOwnerAccount = businessProfile
      ? await AccountModel.findById(businessProfile.accountId, null, qOpts).exec()
      : null;

    return {
      touristAccount,
      property,
      businessProfile,
      businessOwnerAccount,
      roomType,
    };
  }

  /**
   * Atomically decrements availableUnits across every stay night inside the replica-set transaction.
   * Aborts with INSUFFICIENT_INVENTORY if any single night lacks record or available units.
   */
  public async decrementStayInventory(
    propertyId: Types.ObjectId,
    roomTypeId: Types.ObjectId,
    stayDates: Date[],
    numberOfRooms: number,
    session: ClientSession
  ): Promise<void> {
    for (const date of stayDates) {
      const updated = await RoomInventoryModel.findOneAndUpdate(
        {
          propertyId,
          roomTypeId,
          date,
          availableUnits: { $gte: numberOfRooms },
        },
        {
          $inc: {
            availableUnits: -numberOfRooms,
            __v: 1,
          },
        },
        { new: true, session }
      ).exec();

      if (!updated) {
        throw new ConflictError(
          `Insufficient room inventory for ${formatUtcDateOnly(date)} (${numberOfRooms} room(s) requested)`,
          'INSUFFICIENT_INVENTORY'
        );
      }
    }
  }

  /**
   * Atomically restores held rooms to availableUnits across every stay night inside a transaction,
   * preserving availableUnits + blockedUnits + maintenanceUnits <= totalUnits.
   */
  public async restoreStayInventory(
    propertyId: Types.ObjectId,
    roomTypeId: Types.ObjectId,
    stayDates: Date[],
    numberOfRooms: number,
    session: ClientSession
  ): Promise<void> {
    for (const date of stayDates) {
      const updated = await RoomInventoryModel.findOneAndUpdate(
        {
          propertyId,
          roomTypeId,
          date,
          $expr: {
            $lte: [
              { $add: ['$availableUnits', '$blockedUnits', '$maintenanceUnits', numberOfRooms] },
              '$totalUnits',
            ],
          },
        },
        {
          $inc: {
            availableUnits: numberOfRooms,
            __v: 1,
          },
        },
        { new: true, session }
      ).exec();

      if (!updated) {
        throw new ConflictError(
          `Inventory invariant conflict restoring ${numberOfRooms} unit(s) on ${formatUtcDateOnly(date)}`,
          'INVENTORY_RESTORE_CONFLICT'
        );
      }
    }
  }

  public async createBooking(
    data: Partial<IBookingDocument>,
    session: ClientSession
  ): Promise<IBookingDocument> {
    const [created] = await BookingModel.create([data], { session });
    return created;
  }

  public async createHold(
    data: Partial<IInventoryHoldDocument>,
    session: ClientSession
  ): Promise<IInventoryHoldDocument> {
    const [created] = await InventoryHoldModel.create([data], { session });
    return created;
  }

  public async findHoldByIdAndTourist(
    holdId: string,
    touristAccountId: string,
    session?: ClientSession
  ): Promise<IInventoryHoldDocument | null> {
    if (!Types.ObjectId.isValid(holdId) || !Types.ObjectId.isValid(touristAccountId)) {
      return null;
    }
    const query = InventoryHoldModel.findOne({
      _id: new Types.ObjectId(holdId),
      touristAccountId: new Types.ObjectId(touristAccountId),
    });
    if (session) query.session(session);
    return query.exec();
  }

  public async findBookingById(
    bookingId: string | Types.ObjectId,
    session?: ClientSession
  ): Promise<IBookingDocument | null> {
    const query = BookingModel.findById(bookingId);
    if (session) query.session(session);
    return query.exec();
  }

  public async transitionHoldStatusConditional(
    holdId: Types.ObjectId,
    expectedStatuses: string[],
    nextStatus: string,
    releasedAt: Date | null,
    session: ClientSession,
    extraFilter: Record<string, unknown> = {}
  ): Promise<IInventoryHoldDocument | null> {
    return InventoryHoldModel.findOneAndUpdate(
      {
        _id: holdId,
        status: { $in: expectedStatuses },
        ...extraFilter,
      },
      {
        $set: {
          status: nextStatus,
          releasedAt,
        },
      },
      { new: true, session }
    ).exec();
  }

  public async transitionBookingStatusConditional(
    bookingId: Types.ObjectId,
    expectedStatus: string,
    nextStatus: string,
    session: ClientSession
  ): Promise<IBookingDocument | null> {
    return BookingModel.findOneAndUpdate(
      {
        _id: bookingId,
        status: expectedStatus,
      },
      {
        $set: {
          status: nextStatus,
        },
      },
      { new: true, session }
    ).exec();
  }

  // --- Idempotency Methods ---

  public async tryAcquireIdempotencyLock(
    touristAccountId: string,
    idempotencyKey: string,
    requestHash: string,
    expiresAt: Date
  ): Promise<{ acquired: boolean }> {
    try {
      await BookingIdempotencyModel.create({
        touristAccountId: new Types.ObjectId(touristAccountId),
        idempotencyKey,
        requestHash,
        status: 'IN_PROGRESS',
        expiresAt,
      });
      return { acquired: true };
    } catch (error: unknown) {
      if (isDuplicateKeyError(error)) {
        return { acquired: false };
      }
      throw error;
    }
  }

  public async findIdempotencyRecord(
    touristAccountId: string,
    idempotencyKey: string
  ): Promise<IBookingIdempotencyDocument | null> {
    return BookingIdempotencyModel.findOne({
      touristAccountId: new Types.ObjectId(touristAccountId),
      idempotencyKey,
    }).exec();
  }

  public async completeIdempotencyRecord(
    touristAccountId: string,
    idempotencyKey: string,
    bookingId: Types.ObjectId,
    holdId: Types.ObjectId,
    responseStatus: number,
    responseSnapshot: HoldResponseDTO,
    session: ClientSession
  ): Promise<void> {
    await BookingIdempotencyModel.updateOne(
      {
        touristAccountId: new Types.ObjectId(touristAccountId),
        idempotencyKey,
        status: 'IN_PROGRESS',
      },
      {
        $set: {
          status: 'COMPLETED',
          bookingId,
          holdId,
          responseStatus,
          responseSnapshot,
        },
      },
      { session }
    ).exec();
  }

  public async releaseFailedIdempotencyLock(
    touristAccountId: string,
    idempotencyKey: string,
    requestHash: string
  ): Promise<void> {
    await BookingIdempotencyModel.deleteOne({
      touristAccountId: new Types.ObjectId(touristAccountId),
      idempotencyKey,
      requestHash,
      status: 'IN_PROGRESS',
    }).exec();
  }

  // --- Expiry Worker Queries & Explain Plans ---

  public async findExpiredActiveHoldIds(now: Date, batchSize: number): Promise<Types.ObjectId[]> {
    const safeBatch = Math.min(Math.max(batchSize, 1), 100);
    const docs = await InventoryHoldModel.find({
      status: HOLD_STATUSES.ACTIVE,
      expiresAt: { $lte: now },
    })
      .select('_id')
      .sort({ expiresAt: 1 })
      .limit(safeBatch)
      .lean()
      .exec();

    return docs.map((d) => d._id as Types.ObjectId);
  }

  public async findActiveHoldById(
    holdId: Types.ObjectId,
    now: Date,
    session: ClientSession
  ): Promise<IInventoryHoldDocument | null> {
    return InventoryHoldModel.findOne({
      _id: holdId,
      status: HOLD_STATUSES.ACTIVE,
      expiresAt: { $lte: now },
    })
      .session(session)
      .exec();
  }

  public async explainExpiryScanQuery(now: Date): Promise<Record<string, unknown>> {
    const explained = await InventoryHoldModel.find({
      status: HOLD_STATUSES.ACTIVE,
      expiresAt: { $lte: now },
    })
      .select('_id')
      .sort({ expiresAt: 1 })
      .limit(50)
      .explain('executionStats');
    return explained as unknown as Record<string, unknown>;
  }

  public async countActiveBookingsAwaitingPayment(propertyId: string): Promise<number> {
    return BookingModel.countDocuments({
      propertyId: new Types.ObjectId(propertyId),
      status: BOOKING_STATUSES.AWAITING_PAYMENT,
    }).exec();
  }

  public async findTouristAccountById(
    touristAccountId: string
  ): Promise<IAccountDocument | null> {
    if (!Types.ObjectId.isValid(touristAccountId)) return null;
    return AccountModel.findById(touristAccountId)
      .select('_id accountType status')
      .lean<IAccountDocument>();
  }

  public async findBookingsByTouristPaginated(
    touristAccountId: string,
    query: ListTouristBookingsQueryDTO,
    todayIstUtc: Date
  ): Promise<{
    bookings: IBookingDocument[];
    total: number;
    propertiesById: Map<string, Pick<IPropertyDocument, '_id' | 'name' | 'slug' | 'district' | 'city'>>;
    roomTypesById: Map<string, Pick<IRoomTypeDocument, '_id' | 'name' | 'slug' | 'roomCategory'>>;
  }> {
    const filter: Record<string, unknown> = {
      touristAccountId: new Types.ObjectId(touristAccountId),
    };

    if (query.status) {
      filter.status = query.status;
    }

    if (query.scope === 'upcoming') {
      filter.checkOutDate = { $gte: todayIstUtc };
      if (!query.status) {
        filter.status = {
          $in: [BOOKING_STATUSES.AWAITING_PAYMENT, BOOKING_STATUSES.CONFIRMED],
        };
      }
    } else if (query.scope === 'past') {
      filter.$or = [
        { checkOutDate: { $lt: todayIstUtc } },
        {
          status: {
            $in: [
              BOOKING_STATUSES.EXPIRED,
              BOOKING_STATUSES.RELEASED,
              BOOKING_STATUSES.CANCELLED,
            ],
          },
        },
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const [bookings, total] = await Promise.all([
      BookingModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(query.limit)
        .lean<IBookingDocument[]>(),
      BookingModel.countDocuments(filter).exec(),
    ]);

    const propertyIds = Array.from(
      new Set(bookings.map((b) => b.propertyId.toString()))
    ).map((id) => new Types.ObjectId(id));
    const roomTypeIds = Array.from(
      new Set(bookings.map((b) => b.roomTypeId.toString()))
    ).map((id) => new Types.ObjectId(id));

    const [props, rooms] = await Promise.all([
      propertyIds.length
        ? PropertyModel.find({ _id: { $in: propertyIds } })
            .select('_id name slug district city')
            .lean<Array<Pick<IPropertyDocument, '_id' | 'name' | 'slug' | 'district' | 'city'>>>()
        : Promise.resolve([]),
      roomTypeIds.length
        ? RoomTypeModel.find({ _id: { $in: roomTypeIds } })
            .select('_id name slug roomCategory')
            .lean<Array<Pick<IRoomTypeDocument, '_id' | 'name' | 'slug' | 'roomCategory'>>>()
        : Promise.resolve([]),
    ]);

    const propertiesById = new Map(props.map((p) => [p._id.toString(), p]));
    const roomTypesById = new Map(rooms.map((r) => [r._id.toString(), r]));

    return { bookings, total, propertiesById, roomTypesById };
  }

  public async findBookingDetailForTourist(
    bookingId: string,
    touristAccountId: string
  ): Promise<{
    booking: IBookingDocument;
    property: Pick<IPropertyDocument, '_id' | 'name' | 'slug' | 'district' | 'city'> | null;
    roomType: Pick<IRoomTypeDocument, '_id' | 'name' | 'slug' | 'roomCategory'> | null;
    hold: IInventoryHoldDocument | null;
    latestPayment: IPaymentDocument | null;
  } | null> {
    if (!Types.ObjectId.isValid(bookingId) || !Types.ObjectId.isValid(touristAccountId)) {
      return null;
    }

    const booking = await BookingModel.findOne({
      _id: new Types.ObjectId(bookingId),
      touristAccountId: new Types.ObjectId(touristAccountId),
    }).lean<IBookingDocument>();

    if (!booking) {
      return null;
    }

    const [property, roomType, hold, latestPayment] = await Promise.all([
      PropertyModel.findById(booking.propertyId)
        .select('_id name slug district city')
        .lean<Pick<IPropertyDocument, '_id' | 'name' | 'slug' | 'district' | 'city'>>(),
      RoomTypeModel.findById(booking.roomTypeId)
        .select('_id name slug roomCategory')
        .lean<Pick<IRoomTypeDocument, '_id' | 'name' | 'slug' | 'roomCategory'>>(),
      InventoryHoldModel.findById(booking.holdId).lean<IInventoryHoldDocument>(),
      PaymentModel.findOne({
        bookingId: booking._id,
        touristAccountId: booking.touristAccountId,
      })
        .sort({ createdAt: -1 })
        .lean<IPaymentDocument>(),
    ]);

    return {
      booking,
      property: property ?? null,
      roomType: roomType ?? null,
      hold: hold ?? null,
      latestPayment: latestPayment ?? null,
    };
  }
}

export const bookingRepository = new BookingRepository();
