/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Types, type ClientSession } from 'mongoose';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  BOOKING_STATUSES,
  BUSINESS_TYPES,
  HOLD_STATUSES,
  PAYMENT_STATUSES,
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
  ROOM_CATEGORIES,
  ROOM_PRICING_UNITS,
  ROOM_SIZE_UNITS,
  ROOM_TYPE_STATUSES,
  VERIFICATION_STATUSES,
} from '@keram/constants';
import { BookingModel } from '../src/modules/bookings/booking.model.js';
import { InventoryHoldModel } from '../src/modules/bookings/inventory-hold.model.js';
import { BookingRepository } from '../src/modules/bookings/booking.repository.js';
import { BookingService } from '../src/modules/bookings/booking.service.js';
import { HoldExpiryService } from '../src/modules/bookings/hold-expiry.service.js';
import {
  CreateBookingHoldSchema,
  HoldIdParamSchema,
  IdempotencyKeyHeaderSchema,
  ListTouristBookingsQuerySchema,
  TouristBookingIdParamSchema,
} from '../src/modules/bookings/booking.validation.js';
import {
  addDaysToIsoDate,
  getTodayInIST,
  parseUtcDateOnly,
} from '../src/modules/rooms/room-date.util.js';
import { AuditLogRepository } from '../src/modules/audit/audit-log.repository.js';
import { AuditLogService } from '../src/modules/audit/audit-log.service.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from '../src/shared/errors/index.js';
import type { CreateAuditLogDTO, IAuditLogDocument } from '../src/modules/audit/audit-log.types.js';
import type {
  HoldResponseDTO,
  IBookingDocument,
  IBookingIdempotencyDocument,
  IInventoryHoldDocument,
} from '../src/modules/bookings/booking.types.js';

function cloneObj<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return new Date(value.getTime()) as unknown as T;
  if (value instanceof Types.ObjectId) return new Types.ObjectId(value.toString()) as unknown as T;
  if (Array.isArray(value)) return value.map((item) => cloneObj(item)) as unknown as T;
  const copy: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    copy[k] = cloneObj(v);
  }
  return copy as T;
}

describe('Day 23: Booking Engine, Availability Validation & Inventory Holds Test Suite', () => {
  let accounts: Map<string, any>;
  let businessProfiles: Map<string, any>;
  let properties: Map<string, any>;
  let roomTypes: Map<string, any>;
  let inventoryStore: Map<string, any>;
  let bookingsStore: Map<string, any>;
  let holdsStore: Map<string, any>;
  let idempotencyStore: Map<string, any>;
  let auditLogs: any[];

  const tourist1Id = new Types.ObjectId().toString();
  const tourist2Id = new Types.ObjectId().toString();
  const suspendedTouristId = new Types.ObjectId().toString();
  const businessOwnerId = new Types.ObjectId().toString();
  const propertyId = new Types.ObjectId().toString();
  const unpublishedPropertyId = new Types.ObjectId().toString();
  const roomTypeId = new Types.ObjectId().toString();
  const inactiveRoomTypeId = new Types.ObjectId().toString();
  const businessProfileId = new Types.ObjectId();

  let bookingRepo: BookingRepository;
  let bookingService: BookingService;
  let expiryService: HoldExpiryService;

  const todayIST = getTodayInIST();
  const day1 = addDaysToIsoDate(todayIST, 2);
  const day2 = addDaysToIsoDate(todayIST, 3);
  const day3 = addDaysToIsoDate(todayIST, 4);
  const day4 = addDaysToIsoDate(todayIST, 5);

  const validHoldPayload = (overrides: Record<string, unknown> = {}) => ({
    propertyId,
    roomTypeId,
    checkInDate: day1,
    checkOutDate: day3, // 2 nights: day1, day2 (day3 exclusive)
    numberOfRooms: 1,
    adults: 2,
    children: 1,
    guestDetails: {
      primaryGuestName: 'Aarav Menon',
      contactEmail: 'aarav.menon@example.com',
      contactPhone: '+919847011111',
      specialRequests: 'Upper floor preferred',
    },
    ...overrides,
  });

  function setInventory(dateStr: string, totalUnits: number, availableUnits: number, blockedUnits = 0) {
    const dt = parseUtcDateOnly(dateStr);
    const id = new Types.ObjectId();
    inventoryStore.set(`${roomTypeId}:${dateStr}`, {
      _id: id,
      __v: 0,
      propertyId: new Types.ObjectId(propertyId),
      roomTypeId: new Types.ObjectId(roomTypeId),
      businessProfileId,
      date: dt,
      totalUnits,
      availableUnits,
      blockedUnits,
      maintenanceUnits: 0,
    });
  }

  function getInventory(dateStr: string) {
    return inventoryStore.get(`${roomTypeId}:${dateStr}`);
  }

  beforeEach(() => {
    accounts = new Map();
    businessProfiles = new Map();
    properties = new Map();
    roomTypes = new Map();
    inventoryStore = new Map();
    bookingsStore = new Map();
    holdsStore = new Map();
    idempotencyStore = new Map();
    auditLogs = [];

    accounts.set(tourist1Id, {
      _id: new Types.ObjectId(tourist1Id),
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    accounts.set(tourist2Id, {
      _id: new Types.ObjectId(tourist2Id),
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    accounts.set(suspendedTouristId, {
      _id: new Types.ObjectId(suspendedTouristId),
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.SUSPENDED,
    });
    accounts.set(businessOwnerId, {
      _id: new Types.ObjectId(businessOwnerId),
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });

    businessProfiles.set(businessProfileId.toString(), {
      _id: businessProfileId,
      accountId: new Types.ObjectId(businessOwnerId),
      businessName: 'Munnar Ridge Sanctuary',
      businessType: BUSINESS_TYPES.RESORT,
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });

    properties.set(propertyId, {
      _id: new Types.ObjectId(propertyId),
      businessProfileId,
      accountId: new Types.ObjectId(businessOwnerId),
      propertyType: PROPERTY_TYPES.RESORT,
      status: PROPERTY_STATUSES.PUBLISHED,
      deletedAt: null,
    });
    properties.set(unpublishedPropertyId, {
      _id: new Types.ObjectId(unpublishedPropertyId),
      businessProfileId,
      accountId: new Types.ObjectId(businessOwnerId),
      propertyType: PROPERTY_TYPES.RESORT,
      status: PROPERTY_STATUSES.DRAFT,
      deletedAt: null,
    });

    roomTypes.set(roomTypeId, {
      _id: new Types.ObjectId(roomTypeId),
      propertyId: new Types.ObjectId(propertyId),
      businessProfileId,
      roomCategory: ROOM_CATEGORIES.DELUXE,
      maxAdults: 2,
      maxChildren: 2,
      maxOccupancy: 3,
      roomSize: 400,
      roomSizeUnit: ROOM_SIZE_UNITS.SQ_FT,
      basePricePaise: 500000, // INR 5,000.00
      currency: 'INR',
      pricingUnit: ROOM_PRICING_UNITS.PER_NIGHT,
      status: ROOM_TYPE_STATUSES.ACTIVE,
      deletedAt: null,
    });
    roomTypes.set(inactiveRoomTypeId, {
      _id: new Types.ObjectId(inactiveRoomTypeId),
      propertyId: new Types.ObjectId(propertyId),
      businessProfileId,
      roomCategory: ROOM_CATEGORIES.STANDARD,
      maxAdults: 2,
      maxChildren: 1,
      maxOccupancy: 2,
      basePricePaise: 300000,
      currency: 'INR',
      pricingUnit: ROOM_PRICING_UNITS.PER_NIGHT,
      status: ROOM_TYPE_STATUSES.INACTIVE,
      deletedAt: null,
    });

    setInventory(day1, 5, 5);
    setInventory(day2, 5, 5);
    setInventory(day3, 5, 5);
    setInventory(day4, 5, 5);

    class MockBookingRepository extends BookingRepository {
      public override async runTransaction<T>(
        operation: (session: ClientSession) => Promise<T>
      ): Promise<T> {
        const invSnap = cloneObj(Array.from(inventoryStore.entries()));
        const bookSnap = cloneObj(Array.from(bookingsStore.entries()));
        const holdSnap = cloneObj(Array.from(holdsStore.entries()));
        try {
          return await operation({} as ClientSession);
        } catch (err) {
          inventoryStore = new Map(invSnap);
          bookingsStore = new Map(bookSnap);
          holdsStore = new Map(holdSnap);
          throw err;
        }
      }

      public override async loadBookingContext(
        tId: string,
        pId: string,
        rId: string
      ) {
        const touristAccount = accounts.get(tId) || null;
        const prop = properties.get(pId) || null;
        const property = prop && prop.deletedAt === null ? prop : null;
        const businessProfile = property
          ? businessProfiles.get(property.businessProfileId.toString()) || null
          : null;
        const businessOwnerAccount = businessProfile
          ? accounts.get(businessProfile.accountId.toString()) || null
          : null;
        const room = roomTypes.get(rId) || null;
        const roomType = room && room.deletedAt === null ? room : null;

        return {
          touristAccount,
          property,
          businessProfile,
          businessOwnerAccount,
          roomType,
        };
      }

      public override async decrementStayInventory(
        pId: Types.ObjectId,
        rId: Types.ObjectId,
        stayDates: Date[],
        numberOfRooms: number
      ) {
        for (const dt of stayDates) {
          const dateStr = dt.toISOString().slice(0, 10);
          const inv = inventoryStore.get(`${rId.toString()}:${dateStr}`);
          if (
            !inv ||
            inv.propertyId.toString() !== pId.toString() ||
            inv.availableUnits < numberOfRooms
          ) {
            throw new ConflictError(
              `Insufficient room inventory for ${dateStr}`,
              'INSUFFICIENT_INVENTORY'
            );
          }
          inv.availableUnits -= numberOfRooms;
          inv.__v += 1;
        }
      }

      public override async restoreStayInventory(
        pId: Types.ObjectId,
        rId: Types.ObjectId,
        stayDates: Date[],
        numberOfRooms: number
      ) {
        for (const dt of stayDates) {
          const dateStr = dt.toISOString().slice(0, 10);
          const inv = inventoryStore.get(`${rId.toString()}:${dateStr}`);
          if (
            !inv ||
            inv.propertyId.toString() !== pId.toString() ||
            inv.availableUnits + inv.blockedUnits + inv.maintenanceUnits + numberOfRooms >
              inv.totalUnits
          ) {
            throw new ConflictError('Inventory restore invariant exceeded', 'INVENTORY_RESTORE_CONFLICT');
          }
          inv.availableUnits += numberOfRooms;
          inv.__v += 1;
        }
      }

      public override async createBooking(data: Partial<IBookingDocument>) {
        const now = new Date();
        const doc = cloneObj({ _id: data._id || new Types.ObjectId(), ...data, createdAt: now, updatedAt: now });
        bookingsStore.set(doc._id.toString(), doc);
        return doc as IBookingDocument;
      }

      public override async createHold(data: Partial<IInventoryHoldDocument>) {
        const now = new Date();
        const doc = cloneObj({ _id: data._id || new Types.ObjectId(), ...data, createdAt: now, updatedAt: now });
        holdsStore.set(doc._id.toString(), doc);
        return doc as IInventoryHoldDocument;
      }

      public override async findHoldByIdAndTourist(holdId: string, touristId: string) {
        const h = holdsStore.get(holdId);
        if (!h || h.touristAccountId.toString() !== touristId) return null;
        return cloneObj(h) as IInventoryHoldDocument;
      }

      public override async findBookingById(bookingId: string | Types.ObjectId) {
        const b = bookingsStore.get(bookingId.toString());
        return b ? (cloneObj(b) as IBookingDocument) : null;
      }

      public override async transitionHoldStatusConditional(
        holdId: Types.ObjectId,
        expectedStatuses: string[],
        nextStatus: string,
        releasedAt: Date | null,
        _session: ClientSession,
        extraFilter: Record<string, unknown> = {}
      ) {
        const h = holdsStore.get(holdId.toString());
        if (!h || !expectedStatuses.includes(h.status)) return null;
        if (
          extraFilter.touristAccountId &&
          h.touristAccountId.toString() !== extraFilter.touristAccountId.toString()
        ) {
          return null;
        }
        h.status = nextStatus;
        h.releasedAt = releasedAt;
        h.updatedAt = new Date();
        return cloneObj(h) as IInventoryHoldDocument;
      }

      public override async transitionBookingStatusConditional(
        bookingId: Types.ObjectId,
        expectedStatus: string,
        nextStatus: string
      ) {
        const b = bookingsStore.get(bookingId.toString());
        if (!b || b.status !== expectedStatus) return null;
        b.status = nextStatus;
        b.updatedAt = new Date();
        return cloneObj(b) as IBookingDocument;
      }

      public override async tryAcquireIdempotencyLock(
        tId: string,
        key: string,
        requestHash: string,
        expiresAt: Date
      ) {
        const mapKey = `${tId}:${key}`;
        if (idempotencyStore.has(mapKey)) return { acquired: false };
        idempotencyStore.set(mapKey, {
          _id: new Types.ObjectId(),
          touristAccountId: new Types.ObjectId(tId),
          idempotencyKey: key,
          requestHash,
          status: 'IN_PROGRESS',
          bookingId: null,
          holdId: null,
          responseStatus: null,
          responseSnapshot: null,
          expiresAt,
        });
        return { acquired: true };
      }

      public override async findIdempotencyRecord(tId: string, key: string) {
        const rec = idempotencyStore.get(`${tId}:${key}`);
        return rec ? (cloneObj(rec) as IBookingIdempotencyDocument) : null;
      }

      public override async completeIdempotencyRecord(
        tId: string,
        key: string,
        bookingId: Types.ObjectId,
        holdId: Types.ObjectId,
        responseStatus: number,
        responseSnapshot: HoldResponseDTO
      ) {
        const rec = idempotencyStore.get(`${tId}:${key}`);
        if (rec && rec.status === 'IN_PROGRESS') {
          rec.status = 'COMPLETED';
          rec.bookingId = bookingId;
          rec.holdId = holdId;
          rec.responseStatus = responseStatus;
          rec.responseSnapshot = cloneObj(responseSnapshot);
        }
      }

      public override async releaseFailedIdempotencyLock(
        tId: string,
        key: string,
        requestHash: string
      ) {
        const rec = idempotencyStore.get(`${tId}:${key}`);
        if (rec && rec.requestHash === requestHash && rec.status === 'IN_PROGRESS') {
          idempotencyStore.delete(`${tId}:${key}`);
        }
      }

      public override async findExpiredActiveHoldIds(now: Date, batchSize: number) {
        return Array.from(holdsStore.values())
          .filter((h) => h.status === HOLD_STATUSES.ACTIVE && h.expiresAt.getTime() <= now.getTime())
          .sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime())
          .slice(0, batchSize)
          .map((h) => h._id);
      }

      public override async findActiveHoldById(holdId: Types.ObjectId, now: Date) {
        const h = holdsStore.get(holdId.toString());
        if (!h || h.status !== HOLD_STATUSES.ACTIVE || h.expiresAt.getTime() > now.getTime()) {
          return null;
        }
        return cloneObj(h) as IInventoryHoldDocument;
      }

      public override async findTouristAccountById(tId: string) {
        return accounts.get(tId) || null;
      }

      public override async findBookingsByTouristPaginated(
        tId: string,
        query: { page: number; limit: number; scope: 'upcoming' | 'past' | 'all'; status?: string },
        todayIstUtc: Date
      ) {
        const all = Array.from(bookingsStore.values())
          .filter((b) => b.touristAccountId.toString() === tId)
          .filter((b) => (query.status ? b.status === query.status : true))
          .filter((b) => {
            if (query.scope === 'upcoming') {
              return (
                b.checkOutDate.getTime() >= todayIstUtc.getTime() &&
                (b.status === BOOKING_STATUSES.AWAITING_PAYMENT ||
                  b.status === BOOKING_STATUSES.CONFIRMED)
              );
            }
            if (query.scope === 'past') {
              return (
                b.checkOutDate.getTime() < todayIstUtc.getTime() ||
                [BOOKING_STATUSES.EXPIRED, BOOKING_STATUSES.RELEASED, BOOKING_STATUSES.CANCELLED].includes(
                  b.status
                )
              );
            }
            return true;
          })
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

        const total = all.length;
        const skip = (query.page - 1) * query.limit;
        const paged = all.slice(skip, skip + query.limit).map((b) => cloneObj(b));
        return {
          bookings: paged,
          total,
          propertiesById: new Map(
            Array.from(properties.entries()).map(([k, v]) => [
              k,
              { _id: v._id, name: v.name ?? 'Backwater Stay', slug: v.slug ?? 'backwater-stay', district: 'Alappuzha' as const, city: 'Alappuzha' },
            ])
          ),
          roomTypesById: new Map(
            Array.from(roomTypes.entries()).map(([k, v]) => [
              k,
              { _id: v._id, name: v.name ?? 'Deluxe Room', slug: v.slug ?? 'deluxe-room', roomCategory: v.roomCategory },
            ])
          ),
        };
      }

      public override async findBookingDetailForTourist(bId: string, tId: string) {
        const b = bookingsStore.get(bId);
        if (!b || b.touristAccountId.toString() !== tId) return null;
        const prop = properties.get(b.propertyId.toString());
        const room = roomTypes.get(b.roomTypeId.toString());
        const hold = holdsStore.get(b.holdId.toString()) ?? null;
        return {
          booking: cloneObj(b),
          property: prop
            ? { _id: prop._id, name: prop.name ?? 'Backwater Stay', slug: prop.slug ?? 'backwater-stay', district: 'Alappuzha' as const, city: 'Alappuzha' }
            : null,
          roomType: room
            ? { _id: room._id, name: room.name ?? 'Deluxe Room', slug: room.slug ?? 'deluxe-room', roomCategory: room.roomCategory }
            : null,
          hold: hold ? cloneObj(hold) : null,
          latestPayment: null,
        };
      }
    }

    class MockAuditRepo extends AuditLogRepository {
      public override async createLog(data: CreateAuditLogDTO): Promise<IAuditLogDocument> {
        const entry = { _id: new Types.ObjectId(), ...cloneObj(data), createdAt: new Date() };
        auditLogs.push(entry);
        return entry as unknown as IAuditLogDocument;
      }
    }

    bookingRepo = new MockBookingRepository();
    const auditService = new AuditLogService(new MockAuditRepo());
    bookingService = new BookingService(bookingRepo, auditService, 900);
    expiryService = new HoldExpiryService(bookingRepo, auditService);
  });

  // =========================================================================
  // AVAILABILITY & VALIDATION TESTS
  // =========================================================================

  it('1. Valid 1-night and multi-night stays honor check-out exclusive semantics and compute integer-paise quotes', async () => {
    // 2 nights: day1, day2 (day3 check-out exclusive!)
    const { response, isReplay } = await bookingService.createHold(
      tourist1Id,
      'idem-stay-valid-001',
      validHoldPayload({ numberOfRooms: 2, adults: 4, children: 2 })
    );
    assert.equal(isReplay, false);
    assert.equal(response.booking.nights, 2);
    assert.equal(response.booking.status, BOOKING_STATUSES.AWAITING_PAYMENT);
    assert.equal(response.booking.paymentStatus, PAYMENT_STATUSES.UNPAID);
    assert.match(response.booking.bookingReference, /^KER-\d{8}-[A-F0-9]{8}$/);
    assert.equal(response.hold.status, HOLD_STATUSES.ACTIVE);

    // 500000 * 2 rooms * 2 nights = 2000000 paise (INR 20,000)
    assert.equal(response.booking.priceSnapshot.subtotalPaise, 2000000);
    assert.equal(response.booking.priceSnapshot.taxPaise, 0);
    assert.equal(response.booking.priceSnapshot.taxApplied, false);
    assert.equal(response.booking.priceSnapshot.grandTotalPaise, 2000000);

    // Check-out exclusive verification: day1 & day2 decremented from 5->3; day3 untouched at 5!
    assert.equal(getInventory(day1).availableUnits, 3);
    assert.equal(getInventory(day2).availableUnits, 3);
    assert.equal(getInventory(day3).availableUnits, 5);
  });

  it('2. Rejects missing inventory date and insufficient inventory on first, middle, or final night with full rollback', async () => {
    // Missing inventory on final night (day4 deleted) -> checkIn day2..day4+1 consumes day2, day3, day4
    inventoryStore.delete(`${roomTypeId}:${day4}`);
    await assert.rejects(
      () =>
        bookingService.createHold(
          tourist1Id,
          'idem-missing-inv-001',
          validHoldPayload({ checkInDate: day2, checkOutDate: addDaysToIsoDate(day4, 1) })
        ),
      (err: any) => err instanceof ConflictError && err.code === 'INSUFFICIENT_INVENTORY'
    );
    // day2 & day3 rolled back to 5
    assert.equal(getInventory(day2).availableUnits, 5);
    assert.equal(getInventory(day3).availableUnits, 5);
    assert.equal(bookingsStore.size, 0);
    assert.equal(holdsStore.size, 0);

    // Insufficient inventory on middle night (day2 has only 1 room, request asks for 2)
    setInventory(day2, 5, 1);
    await assert.rejects(
      () =>
        bookingService.createHold(
          tourist1Id,
          'idem-mid-insufficient-001',
          validHoldPayload({ checkInDate: day1, checkOutDate: day4, numberOfRooms: 2, adults: 3 })
        ),
      (err: any) => err instanceof ConflictError && err.code === 'INSUFFICIENT_INVENTORY'
    );
    // day1 rolled back to 5!
    assert.equal(getInventory(day1).availableUnits, 5);
  });

  it('3. Rejects invalid dates, reversed dates, past IST dates, >30 nights, invalid room counts, and occupancy violations', async () => {
    const pastDate = addDaysToIsoDate(todayIST, -1);

    assert.equal(
      CreateBookingHoldSchema.safeParse(validHoldPayload({ checkInDate: '2026-02-30' })).success,
      false
    );
    assert.equal(
      CreateBookingHoldSchema.safeParse(validHoldPayload({ numberOfRooms: 0 })).success,
      false
    );
    assert.equal(
      CreateBookingHoldSchema.safeParse(validHoldPayload({ numberOfRooms: 11 })).success,
      false
    );
    assert.equal(IdempotencyKeyHeaderSchema.safeParse('short').success, false);

    // Past checkInDate rejected
    await assert.rejects(
      () =>
        bookingService.createHold(
          tourist1Id,
          'idem-past-001',
          validHoldPayload({ checkInDate: pastDate, checkOutDate: day1 })
        ),
      ValidationError
    );

    // Reversed checkOut <= checkIn rejected
    await assert.rejects(
      () =>
        bookingService.createHold(
          tourist1Id,
          'idem-rev-001',
          validHoldPayload({ checkInDate: day2, checkOutDate: day2 })
        ),
      ValidationError
    );

    // Stay > 30 nights rejected
    await assert.rejects(
      () =>
        bookingService.createHold(
          tourist1Id,
          'idem-max-nights-001',
          validHoldPayload({ checkInDate: day1, checkOutDate: addDaysToIsoDate(day1, 31) })
        ),
      ValidationError
    );

    // Occupancy limit exceeded (room has maxAdults=2, maxOccupancy=3 for 1 room)
    await assert.rejects(
      () =>
        bookingService.createHold(
          tourist1Id,
          'idem-occ-adults-001',
          validHoldPayload({ numberOfRooms: 1, adults: 3, children: 0 })
        ),
      UnprocessableEntityError
    );
    await assert.rejects(
      () =>
        bookingService.createHold(
          tourist1Id,
          'idem-occ-total-001',
          validHoldPayload({ numberOfRooms: 1, adults: 2, children: 2 }) // 4 > maxOccupancy 3
        ),
      UnprocessableEntityError
    );
  });

  it('4. Rejects non-tourist/suspended accounts, inactive rooms, unpublished properties, and unverified/suspended businesses', async () => {
    await assert.rejects(
      () => bookingService.createHold(businessOwnerId, 'idem-biz-001', validHoldPayload()),
      ForbiddenError
    );
    await assert.rejects(
      () => bookingService.createHold(suspendedTouristId, 'idem-susp-001', validHoldPayload()),
      ForbiddenError
    );
    await assert.rejects(
      () =>
        bookingService.createHold(
          tourist1Id,
          'idem-inactive-room-001',
          validHoldPayload({ roomTypeId: inactiveRoomTypeId })
        ),
      UnprocessableEntityError
    );
    await assert.rejects(
      () =>
        bookingService.createHold(
          tourist1Id,
          'idem-unpub-prop-001',
          validHoldPayload({ propertyId: unpublishedPropertyId })
        ),
      UnprocessableEntityError
    );

    // Unverified business
    businessProfiles.get(businessProfileId.toString()).verificationStatus = VERIFICATION_STATUSES.PENDING;
    await assert.rejects(
      () => bookingService.createHold(tourist1Id, 'idem-unver-biz-001', validHoldPayload()),
      UnprocessableEntityError
    );

    // Suspended business account
    businessProfiles.get(businessProfileId.toString()).verificationStatus = VERIFICATION_STATUSES.VERIFIED;
    accounts.get(businessOwnerId).status = ACCOUNT_STATUSES.SUSPENDED;
    await assert.rejects(
      () => bookingService.createHold(tourist1Id, 'idem-susp-biz-001', validHoldPayload()),
      UnprocessableEntityError
    );
  });

  // =========================================================================
  // SPOOFING & IDEMPOTENCY TESTS
  // =========================================================================

  it('5. Rejects client price spoofing and identity/status spoofing via Zod .strict() and service sanitization', async () => {
    assert.equal(
      CreateBookingHoldSchema.safeParse({
        ...validHoldPayload(),
        touristAccountId: tourist2Id,
        status: BOOKING_STATUSES.CONFIRMED,
        priceSnapshot: { grandTotalPaise: 100 },
      }).success,
      false
    );

    const dirtyInput = {
      ...validHoldPayload(),
      touristAccountId: tourist2Id,
      businessProfileId: new Types.ObjectId().toString(),
      status: BOOKING_STATUSES.CONFIRMED,
      paymentStatus: PAYMENT_STATUSES.PAID,
      grandTotalPaise: 1,
    } as any;

    const { response } = await bookingService.createHold(
      tourist1Id,
      'idem-sanitize-001',
      dirtyInput
    );
    assert.equal(response.booking.touristAccountId, tourist1Id);
    assert.equal(response.booking.status, BOOKING_STATUSES.AWAITING_PAYMENT);
    assert.equal(response.booking.paymentStatus, PAYMENT_STATUSES.UNPAID);
    assert.equal(response.booking.priceSnapshot.grandTotalPaise, 1000000);
  });

  it('6. Idempotency replays identical requests once, rejects payload mismatches with IDEMPOTENCY_KEY_CONFLICT, and prevents concurrent duplicates', async () => {
    const key = 'idem-checkout-retry-001';
    const first = await bookingService.createHold(tourist1Id, key, validHoldPayload());
    assert.equal(first.isReplay, false);
    assert.equal(getInventory(day1).availableUnits, 4);

    // Same key + same payload returns exact original result without double decrement
    const replay = await bookingService.createHold(tourist1Id, key, validHoldPayload());
    assert.equal(replay.isReplay, true);
    assert.equal(replay.response.hold.id, first.response.hold.id);
    assert.equal(replay.response.booking.id, first.response.booking.id);
    assert.equal(getInventory(day1).availableUnits, 4);

    // Same key + different payload fails with 409 IDEMPOTENCY_KEY_CONFLICT
    await assert.rejects(
      () =>
        bookingService.createHold(
          tourist1Id,
          key,
          validHoldPayload({ numberOfRooms: 2, adults: 3 })
        ),
      (err: any) => err instanceof ConflictError && err.code === 'IDEMPOTENCY_KEY_CONFLICT'
    );

    // Concurrent identical requests with a fresh key create only 1 hold
    const concKey = 'idem-concurrent-same-001';
    const outcomes = await Promise.all([
      bookingService.createHold(tourist1Id, concKey, validHoldPayload()),
      bookingService.createHold(tourist1Id, concKey, validHoldPayload()),
    ]);
    assert.equal(outcomes[0].response.hold.id, outcomes[1].response.hold.id);
    assert.equal(getInventory(day1).availableUnits, 3);
  });

  // =========================================================================
  // HOLD OWNERSHIP, IDEMPOTENT RELEASE & EXPIRY WORKER TESTS
  // =========================================================================

  it('7. Tourist can inspect/release own hold idempotently; other tourist receives 404; repeated release never double-restores', async () => {
    const { response } = await bookingService.createHold(
      tourist1Id,
      'idem-release-001',
      validHoldPayload({ numberOfRooms: 2 })
    );
    const holdId = response.hold.id;
    assert.equal(getInventory(day1).availableUnits, 3);

    // Own read succeeds
    const fetched = await bookingService.getOwnHold(tourist1Id, holdId);
    assert.equal(fetched.hold.id, holdId);

    // Cross-tourist read & release concealed with 404 NotFoundError
    await assert.rejects(() => bookingService.getOwnHold(tourist2Id, holdId), NotFoundError);
    await assert.rejects(() => bookingService.releaseOwnHold(tourist2Id, holdId), NotFoundError);

    // First release restores inventory once (3 -> 5)
    const released1 = await bookingService.releaseOwnHold(tourist1Id, holdId);
    assert.equal(released1.hold.status, HOLD_STATUSES.RELEASED);
    assert.equal(released1.booking.status, BOOKING_STATUSES.RELEASED);
    assert.equal(getInventory(day1).availableUnits, 5);
    assert.equal(getInventory(day2).availableUnits, 5);

    // Repeated release is idempotent and NEVER increments inventory above 5
    const released2 = await bookingService.releaseOwnHold(tourist1Id, holdId);
    assert.equal(released2.hold.status, HOLD_STATUSES.RELEASED);
    assert.equal(getInventory(day1).availableUnits, 5);
    assert.equal(auditLogs.filter((l) => l.action === 'BOOKING_HOLD_RELEASED').length, 1);
  });

  it('8. HoldExpiryService expires overdue ACTIVE holds atomically, prevents double restore under concurrency, and blocks expired holds from release', async () => {
    const { response } = await bookingService.createHold(
      tourist1Id,
      'idem-expire-001',
      validHoldPayload({ numberOfRooms: 2 })
    );
    const holdId = response.hold.id;
    assert.equal(getInventory(day1).availableUnits, 3);

    // Fast-forward time past expiresAt
    const futureNow = new Date(Date.now() + 20 * 60 * 1000);

    // Concurrent expiry worker invocations on the same expired hold
    const [batchA, batchB] = await Promise.all([
      expiryService.processExpiredHoldsBatch({ batchSize: 10, now: futureNow }),
      expiryService.processExpiredHoldsBatch({ batchSize: 10, now: futureNow }),
    ]);

    assert.equal(batchA.expiredCount + batchB.expiredCount, 1);
    assert.equal(batchA.failedCount + batchB.failedCount, 0);
    assert.equal(getInventory(day1).availableUnits, 5);
    assert.equal(getInventory(day2).availableUnits, 5);

    const afterHold = holdsStore.get(holdId);
    const afterBooking = bookingsStore.get(response.booking.id);
    assert.equal(afterHold.status, HOLD_STATUSES.EXPIRED);
    assert.equal(afterBooking.status, BOOKING_STATUSES.EXPIRED);

    // Expired hold cannot be treated/released as an active hold
    await assert.rejects(
      () => bookingService.releaseOwnHold(tourist1Id, holdId),
      (err: any) => err instanceof ConflictError && err.code === 'HOLD_ALREADY_EXPIRED'
    );
    assert.equal(HoldIdParamSchema.safeParse({ holdId: 'bad-id' }).success, false);
  });

  it('9. Preserves consistent inventory if Booking/Audit write fails inside transaction and validates Mongoose schemas', async () => {
    const failingAudit = {
      createLog: async () => {
        throw new Error('Simulated audit log write failure');
      },
    } as unknown as AuditLogService;

    const rollbackBookingSvc = new BookingService(bookingRepo, failingAudit, 900);
    await assert.rejects(
      () => rollbackBookingSvc.createHold(tourist1Id, 'idem-rollback-001', validHoldPayload()),
      /Simulated audit log write failure/
    );
    assert.equal(getInventory(day1).availableUnits, 5);
    assert.equal(bookingsStore.size, 0);
    assert.equal(holdsStore.size, 0);

    // Mongoose schema invariant check (checkOut <= checkIn)
    const badBooking = new BookingModel({
      bookingReference: 'KER-20261211-AAAABBBB',
      touristAccountId: new Types.ObjectId(tourist1Id),
      propertyId: new Types.ObjectId(propertyId),
      roomTypeId: new Types.ObjectId(roomTypeId),
      businessProfileId,
      checkInDate: parseUtcDateOnly(day2),
      checkOutDate: parseUtcDateOnly(day1),
      numberOfRooms: 1,
      adults: 1,
      children: 0,
      nights: 1,
      holdId: new Types.ObjectId(),
      priceSnapshot: {
        currency: 'INR',
        basePricePaise: 500000,
        pricingUnit: ROOM_PRICING_UNITS.PER_NIGHT,
        numberOfRooms: 1,
        nights: 1,
        subtotalPaise: 500000,
        taxPaise: 0,
        taxApplied: false,
        grandTotalPaise: 500000,
        quotedAt: new Date(),
      },
      guestDetails: {
        primaryGuestName: 'Guest Name',
        contactEmail: 'guest@example.com',
        contactPhone: '+919847011111',
      },
    });
    const validation = badBooking.validateSync();
    assert.ok(validation?.errors['checkOutDate']);

    // Verify Hold model indexes include partial TTL cleanup (not active TTL deletion)
    const holdIndexes = InventoryHoldModel.schema.indexes();
    const ttlIdx = holdIndexes.find(([, opts]) => opts.name === 'idx_holds_ttl_cleanup');
    assert.ok(ttlIdx);
    assert.ok(ttlIdx[1].partialFilterExpression);
  });

  it('10. Lists and retrieves tourist bookings with scope filtering, pagination, and BOLA concealment', async () => {
    const { response: firstHold } = await bookingService.createHold(
      tourist1Id,
      'idem-list-001',
      validHoldPayload()
    );
    const { response: secondHold } = await bookingService.createHold(
      tourist1Id,
      'idem-list-002',
      validHoldPayload()
    );
    // Release second booking so it appears under 'past' scope
    await bookingService.releaseOwnHold(tourist1Id, secondHold.hold.id);

    const upcoming = await bookingService.listOwnBookings(tourist1Id, {
      page: 1,
      limit: 10,
      scope: 'upcoming',
    });
    assert.equal(upcoming.items.length, 1);
    assert.equal(upcoming.items[0].id, firstHold.booking.id);

    const past = await bookingService.listOwnBookings(tourist1Id, {
      page: 1,
      limit: 10,
      scope: 'past',
    });
    assert.equal(past.items.length, 1);
    assert.equal(past.items[0].id, secondHold.booking.id);

    const detail = await bookingService.getOwnBooking(tourist1Id, firstHold.booking.id);
    assert.equal(detail.id, firstHold.booking.id);
    assert.equal(detail.hold?.id, firstHold.hold.id);

    // Cross-tourist BOLA concealment -> 404
    await assert.rejects(
      () => bookingService.getOwnBooking(tourist2Id, firstHold.booking.id),
      (err: unknown) => err instanceof NotFoundError
    );

    // Non-tourist rejected with ForbiddenError
    await assert.rejects(
      () =>
        bookingService.listOwnBookings(businessOwnerId, {
          page: 1,
          limit: 10,
          scope: 'all',
        }),
      (err: unknown) => err instanceof ForbiddenError
    );

    assert.equal(
      ListTouristBookingsQuerySchema.safeParse({ scope: 'invalid' }).success,
      false
    );
    assert.equal(
      TouristBookingIdParamSchema.safeParse({ bookingId: 'bad' }).success,
      false
    );
  });
});
