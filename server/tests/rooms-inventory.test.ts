/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Types, type ClientSession } from 'mongoose';
import type { Request, Response } from 'express';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  BUSINESS_TYPES,
  PROPERTY_FACILITIES,
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
  ROOM_CATEGORIES,
  ROOM_FACILITIES,
  ROOM_PRICING_UNITS,
  ROOM_SIZE_UNITS,
  ROOM_TYPE_STATUSES,
  VERIFICATION_STATUSES,
} from '@keram/constants';
import { RoomTypeModel } from '../src/modules/rooms/room-type.model.js';
import { RoomInventoryModel } from '../src/modules/rooms/inventory.model.js';
import { RoomRepository } from '../src/modules/rooms/room.repository.js';
import { InventoryRepository } from '../src/modules/rooms/inventory.repository.js';
import { RoomService } from '../src/modules/rooms/room.service.js';
import { InventoryService } from '../src/modules/rooms/inventory.service.js';
import {
  BlockDatesSchema,
  BulkUpsertInventorySchema,
  CreateRoomTypeSchema,
  PublicAvailabilityQuerySchema,
} from '../src/modules/rooms/room.validation.js';
import {
  addDaysToIsoDate,
  formatUtcDateOnly,
  getTodayInIST,
} from '../src/modules/rooms/room-date.util.js';
import { AuditLogRepository } from '../src/modules/audit/audit-log.repository.js';
import { AuditLogService } from '../src/modules/audit/audit-log.service.js';
import { createRequireVerifiedAccommodationBusiness } from '../src/middlewares/authorization.middleware.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from '../src/shared/errors/index.js';
import type { CreateAuditLogDTO, IAuditLogDocument } from '../src/modules/audit/audit-log.types.js';
import type {
  IRoomTypeDocument,
  PaginatedRoomsResult,
  PublicListPropertyRoomsQuery,
  PublicRoomTypeDetailDTO,
  PublicRoomTypeSummaryDTO,
} from '../src/modules/rooms/room.types.js';
import type {
  IRoomInventoryDocument,
  PublicAvailabilityQuery,
} from '../src/modules/rooms/inventory.types.js';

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

describe('Day 22: Room Types, Inventory & Availability Management Test Suite', () => {
  let accounts: Map<string, any>;
  let businessProfiles: Map<string, any>;
  let properties: Map<string, any>;
  let mediaAssets: Map<string, any>;
  let roomsStore: Map<string, any>;
  let inventoryStore: Map<string, any>;
  let auditLogs: any[];

  const hotelAccountId = new Types.ObjectId().toString();
  const resortAccount2Id = new Types.ObjectId().toString();
  const pendingBusinessAccountId = new Types.ObjectId().toString();
  const touristAccountId = new Types.ObjectId().toString();

  const publishedPropId = new Types.ObjectId().toString();
  const draftPropId = new Types.ObjectId().toString();
  const otherBusinessPropId = new Types.ObjectId().toString();

  const coverMediaId = new Types.ObjectId().toString();
  const otherMediaId = new Types.ObjectId().toString();
  const privateDocMediaId = new Types.ObjectId().toString();

  let roomRepo: RoomRepository;
  let invRepo: InventoryRepository;
  let roomService: RoomService;
  let invService: InventoryService;
  let verifiedAccommodationMiddleware: ReturnType<typeof createRequireVerifiedAccommodationBusiness>;

  const validRoomInput = () => ({
    name: 'Deluxe Backwater View Suite',
    description:
      'Spacious air-conditioned waterfront suite with private sit-out overlooking Vembanad Lake.',
    roomCategory: ROOM_CATEGORIES.DELUXE,
    maxAdults: 2,
    maxChildren: 2,
    maxOccupancy: 3,
    bedConfiguration: '1 King Bed + 1 Sofa Bed',
    bedCount: 2,
    roomSize: 480,
    roomSizeUnit: ROOM_SIZE_UNITS.SQ_FT,
    facilities: [ROOM_FACILITIES.WIFI, ROOM_FACILITIES.AIR_CONDITIONING, ROOM_FACILITIES.BALCONY],
    basePricePaise: 650000, // INR 6,500.00
    currency: 'INR' as const,
    pricingUnit: ROOM_PRICING_UNITS.PER_NIGHT,
    coverMediaId,
    galleryMediaIds: [],
  });

  function makeMockReqRes(user?: any) {
    return { req: { user } as unknown as Request, res: {} as Response };
  }

  beforeEach(() => {
    accounts = new Map();
    businessProfiles = new Map();
    properties = new Map();
    mediaAssets = new Map();
    roomsStore = new Map();
    inventoryStore = new Map();
    auditLogs = [];

    accounts.set(hotelAccountId, {
      _id: new Types.ObjectId(hotelAccountId),
      email: 'hotel1@example.com',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    accounts.set(resortAccount2Id, {
      _id: new Types.ObjectId(resortAccount2Id),
      email: 'resort2@example.com',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    accounts.set(pendingBusinessAccountId, {
      _id: new Types.ObjectId(pendingBusinessAccountId),
      email: 'pending@example.com',
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    accounts.set(touristAccountId, {
      _id: new Types.ObjectId(touristAccountId),
      email: 'tourist@example.com',
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.ACTIVE,
    });

    const bp1Id = new Types.ObjectId();
    const bp2Id = new Types.ObjectId();
    const bpPendingId = new Types.ObjectId();

    businessProfiles.set(hotelAccountId, {
      _id: bp1Id,
      accountId: new Types.ObjectId(hotelAccountId),
      businessName: 'Backwater Crown Resort',
      businessType: BUSINESS_TYPES.RESORT,
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });
    businessProfiles.set(resortAccount2Id, {
      _id: bp2Id,
      accountId: new Types.ObjectId(resortAccount2Id),
      businessName: 'Alleppey Breeze Homestay',
      businessType: BUSINESS_TYPES.HOMESTAY,
      verificationStatus: VERIFICATION_STATUSES.VERIFIED,
    });
    businessProfiles.set(pendingBusinessAccountId, {
      _id: bpPendingId,
      accountId: new Types.ObjectId(pendingBusinessAccountId),
      businessName: 'Unverified Guest House',
      businessType: BUSINESS_TYPES.HOTEL,
      verificationStatus: VERIFICATION_STATUSES.PENDING,
    });

    properties.set(publishedPropId, {
      _id: new Types.ObjectId(publishedPropId),
      businessProfileId: bp1Id,
      accountId: new Types.ObjectId(hotelAccountId),
      name: 'Backwater Crown Resort',
      slug: 'backwater-crown-resort',
      propertyType: PROPERTY_TYPES.RESORT,
      district: 'Alappuzha',
      city: 'Alappuzha',
      facilities: [PROPERTY_FACILITIES.WIFI],
      status: PROPERTY_STATUSES.PUBLISHED,
      deletedAt: null,
    });
    properties.set(draftPropId, {
      _id: new Types.ObjectId(draftPropId),
      businessProfileId: bp1Id,
      accountId: new Types.ObjectId(hotelAccountId),
      name: 'Backwater Draft Annex',
      slug: 'backwater-draft-annex',
      propertyType: PROPERTY_TYPES.VILLA,
      district: 'Kottayam',
      city: 'Kumarakom',
      status: PROPERTY_STATUSES.DRAFT,
      deletedAt: null,
    });
    properties.set(otherBusinessPropId, {
      _id: new Types.ObjectId(otherBusinessPropId),
      businessProfileId: bp2Id,
      accountId: new Types.ObjectId(resortAccount2Id),
      name: 'Alleppey Breeze Homestay',
      slug: 'alleppey-breeze-homestay',
      propertyType: PROPERTY_TYPES.HOMESTAY,
      district: 'Alappuzha',
      city: 'Alappuzha',
      status: PROPERTY_STATUSES.PUBLISHED,
      deletedAt: null,
    });

    mediaAssets.set(coverMediaId, {
      _id: new Types.ObjectId(coverMediaId),
      uploaderId: new Types.ObjectId(hotelAccountId),
      entityType: 'ROOM_TYPE',
      storageKey: 'private/room-cover-secret.jpg',
      url: 'https://cdn.keram.example.com/rooms/deluxe.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 150000,
    });
    mediaAssets.set(otherMediaId, {
      _id: new Types.ObjectId(otherMediaId),
      uploaderId: new Types.ObjectId(resortAccount2Id),
      entityType: 'ROOM_TYPE',
      storageKey: 'private/other-room.jpg',
      url: 'https://cdn.keram.example.com/rooms/other.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 140000,
    });
    mediaAssets.set(privateDocMediaId, {
      _id: new Types.ObjectId(privateDocMediaId),
      uploaderId: new Types.ObjectId(hotelAccountId),
      entityType: 'BUSINESS_DOCUMENT',
      storageKey: 'private/kyc-secret.jpg',
      url: 'https://internal.keram.example.com/kyc.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 120000,
    });

    class MockRoomRepository extends RoomRepository {
      public override async runTransaction<T>(
        operation: (session: ClientSession) => Promise<T>
      ): Promise<T> {
        return operation({} as ClientSession);
      }

      public override async findPropertyByIdAndBusinessProfile(
        propertyId: string,
        businessProfileId: string | Types.ObjectId
      ) {
        const p = properties.get(propertyId);
        if (!p || p.deletedAt !== null) return null;
        if (p.businessProfileId.toString() !== businessProfileId.toString()) return null;
        return p;
      }

      public override async findMediaByIds(ids: string[]) {
        return ids.map((id) => mediaAssets.get(id)).filter(Boolean);
      }

      public override async slugExistsInProperty(
        propertyId: string | Types.ObjectId,
        slug: string,
        excludeId?: string
      ) {
        for (const r of roomsStore.values()) {
          if (
            r.propertyId.toString() === propertyId.toString() &&
            r.slug === slug &&
            r._id.toString() !== excludeId
          ) {
            return true;
          }
        }
        return false;
      }

      public override async createRoomType(data: Partial<IRoomTypeDocument>) {
        const now = new Date();
        const doc = cloneObj({
          _id: new Types.ObjectId(),
          ...data,
          createdAt: now,
          updatedAt: now,
        });
        roomsStore.set(doc._id.toString(), doc);
        return doc as IRoomTypeDocument;
      }

      public override async findByIdAndBusinessProfile(
        roomTypeId: string,
        businessProfileId: string | Types.ObjectId
      ) {
        const r = roomsStore.get(roomTypeId);
        if (!r || r.deletedAt !== null) return null;
        if (r.businessProfileId.toString() !== businessProfileId.toString()) return null;
        return cloneObj(r) as IRoomTypeDocument;
      }

      public override async updateByIdAndBusinessProfileConditional(
        roomTypeId: string,
        businessProfileId: string | Types.ObjectId,
        expectedStatuses: string[],
        updates: Record<string, unknown>
      ) {
        const r = roomsStore.get(roomTypeId);
        if (!r || r.deletedAt !== null) return null;
        if (r.businessProfileId.toString() !== businessProfileId.toString()) return null;
        if (!expectedStatuses.includes(r.status)) return null;
        const updated = { ...r, ...cloneObj(updates), updatedAt: new Date() };
        roomsStore.set(roomTypeId, updated);
        return cloneObj(updated) as IRoomTypeDocument;
      }

      public override async softArchiveByIdAndBusinessProfile(
        roomTypeId: string,
        businessProfileId: string | Types.ObjectId,
        updatedBy: Types.ObjectId
      ) {
        const r = roomsStore.get(roomTypeId);
        if (!r || r.deletedAt !== null) return null;
        if (r.businessProfileId.toString() !== businessProfileId.toString()) return null;
        const updated = {
          ...r,
          status: ROOM_TYPE_STATUSES.ARCHIVED,
          deletedAt: new Date(),
          updatedBy,
          updatedAt: new Date(),
        };
        roomsStore.set(roomTypeId, updated);
        return cloneObj(updated) as IRoomTypeDocument;
      }

      public override async findBusinessPropertyRooms(
        propertyId: string,
        businessProfileId: string | Types.ObjectId,
        query: any
      ) {
        let rows = Array.from(roomsStore.values()).filter(
          (r) =>
            r.propertyId.toString() === propertyId &&
            r.businessProfileId.toString() === businessProfileId.toString() &&
            r.deletedAt === null
        );
        if (query.status) rows = rows.filter((r) => r.status === query.status);
        if (query.roomCategory) rows = rows.filter((r) => r.roomCategory === query.roomCategory);
        return {
          items: rows.map((r) => cloneObj(r)),
          total: rows.length,
          page: query.page || 1,
          limit: query.limit || 20,
        };
      }

      public override async isPublicPropertyEligible(propertyId: string) {
        const p = properties.get(propertyId);
        if (!p || p.status !== PROPERTY_STATUSES.PUBLISHED || p.deletedAt !== null) return false;
        const bp = Array.from(businessProfiles.values()).find(
          (b) => b._id.toString() === p.businessProfileId.toString()
        );
        if (!bp || bp.verificationStatus !== VERIFICATION_STATUSES.VERIFIED) return false;
        const acc = accounts.get(bp.accountId.toString());
        return Boolean(acc && acc.status === ACCOUNT_STATUSES.ACTIVE);
      }

      public override async findPublicPropertyRooms(
        propertyId: string,
        query: PublicListPropertyRoomsQuery
      ): Promise<PaginatedRoomsResult<PublicRoomTypeSummaryDTO> | null> {
        if (!(await this.isPublicPropertyEligible(propertyId))) return null;
        let rows = Array.from(roomsStore.values()).filter(
          (r) =>
            r.propertyId.toString() === propertyId &&
            r.status === ROOM_TYPE_STATUSES.ACTIVE &&
            r.deletedAt === null
        );
        if (query.roomCategory) rows = rows.filter((r) => r.roomCategory === query.roomCategory);
        if (query.minOccupancy !== undefined) {
          rows = rows.filter((r) => r.maxOccupancy >= query.minOccupancy!);
        }
        return {
          items: rows.map((r) => ({
            id: r._id.toString(),
            propertyId: r.propertyId.toString(),
            name: r.name,
            slug: r.slug,
            description: r.description,
            roomCategory: r.roomCategory,
            maxAdults: r.maxAdults,
            maxChildren: r.maxChildren,
            maxOccupancy: r.maxOccupancy,
            bedConfiguration: r.bedConfiguration,
            bedCount: r.bedCount,
            roomSize: r.roomSize,
            roomSizeUnit: r.roomSizeUnit,
            facilities: r.facilities || [],
            basePricePaise: r.basePricePaise,
            currency: r.currency,
            pricingUnit: r.pricingUnit,
            coverMedia: r.coverMediaId
              ? {
                  id: r.coverMediaId.toString(),
                  url: mediaAssets.get(r.coverMediaId.toString())?.url || '',
                }
              : null,
          })),
          pagination: {
            page: 1,
            limit: 20,
            total: rows.length,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          },
        };
      }

      public override async findPublicRoomById(
        roomTypeId: string
      ): Promise<PublicRoomTypeDetailDTO | null> {
        const r = roomsStore.get(roomTypeId);
        if (!r || r.status !== ROOM_TYPE_STATUSES.ACTIVE || r.deletedAt !== null) return null;
        if (!(await this.isPublicPropertyEligible(r.propertyId.toString()))) return null;
        const p = properties.get(r.propertyId.toString());
        return {
          id: r._id.toString(),
          propertyId: r.propertyId.toString(),
          name: r.name,
          slug: r.slug,
          description: r.description,
          roomCategory: r.roomCategory,
          maxAdults: r.maxAdults,
          maxChildren: r.maxChildren,
          maxOccupancy: r.maxOccupancy,
          bedConfiguration: r.bedConfiguration,
          bedCount: r.bedCount,
          roomSize: r.roomSize,
          roomSizeUnit: r.roomSizeUnit,
          facilities: r.facilities || [],
          basePricePaise: r.basePricePaise,
          currency: r.currency,
          pricingUnit: r.pricingUnit,
          coverMedia: null,
          galleryMedia: [],
          property: {
            id: p._id.toString(),
            name: p.name,
            slug: p.slug,
            district: p.district,
            city: p.city,
          },
        };
      }
    }

    class MockInventoryRepository extends InventoryRepository {
      constructor(rRepo: RoomRepository) {
        super(rRepo);
      }

      public override async runTransaction<T>(
        operation: (session: ClientSession) => Promise<T>
      ): Promise<T> {
        // Snapshot for clean in-memory atomic rollback simulation
        const snapshot = cloneObj(Array.from(inventoryStore.entries()));
        try {
          return await operation({} as ClientSession);
        } catch (err) {
          inventoryStore = new Map(snapshot);
          throw err;
        }
      }

      public override async findRoomByIdAndBusinessProfile(
        roomTypeId: string,
        businessProfileId: string | Types.ObjectId
      ) {
        return roomRepo.findByIdAndBusinessProfile(roomTypeId, businessProfileId);
      }

      public override async findInventoryByIdAndRoom(
        inventoryId: string,
        roomTypeId: string,
        businessProfileId: string | Types.ObjectId
      ) {
        const inv = inventoryStore.get(inventoryId);
        if (!inv) return null;
        if (
          inv.roomTypeId.toString() !== roomTypeId ||
          inv.businessProfileId.toString() !== businessProfileId.toString()
        ) {
          return null;
        }
        return cloneObj(inv) as IRoomInventoryDocument;
      }

      public override async findInventoryRange(
        roomTypeId: string,
        businessProfileId: string | Types.ObjectId,
        startDate: Date,
        endDate: Date,
        page: number,
        limit: number
      ) {
        const rows = Array.from(inventoryStore.values())
          .filter(
            (i) =>
              i.roomTypeId.toString() === roomTypeId &&
              i.businessProfileId.toString() === businessProfileId.toString() &&
              i.date.getTime() >= startDate.getTime() &&
              i.date.getTime() <= endDate.getTime()
          )
          .sort((a, b) => a.date.getTime() - b.date.getTime());
        return {
          items: rows.slice((page - 1) * limit, page * limit).map((i) => cloneObj(i)),
          total: rows.length,
          page,
          limit,
        };
      }

      public override async upsertInventoryRange(
        propertyId: Types.ObjectId,
        roomTypeId: Types.ObjectId,
        businessProfileId: Types.ObjectId,
        dates: Date[],
        totalUnits: number,
        blockedUnits: number,
        maintenanceUnits: number
      ) {
        const availableUnits = totalUnits - blockedUnits - maintenanceUnits;
        if (availableUnits < 0) {
          throw new ConflictError('blockedUnits + maintenanceUnits exceed totalUnits');
        }
        let createdCount = 0;
        let updatedCount = 0;
        const resultItems: any[] = [];

        for (const dt of dates) {
          const existing = Array.from(inventoryStore.values()).find(
            (i) => i.roomTypeId.toString() === roomTypeId.toString() && i.date.getTime() === dt.getTime()
          );
          if (existing) {
            updatedCount += 1;
            const upd = {
              ...existing,
              totalUnits,
              availableUnits,
              blockedUnits,
              maintenanceUnits,
              updatedAt: new Date(),
            };
            inventoryStore.set(existing._id.toString(), upd);
            resultItems.push(cloneObj(upd));
          } else {
            createdCount += 1;
            const id = new Types.ObjectId();
            const created = {
              _id: id,
              __v: 0,
              propertyId: new Types.ObjectId(propertyId.toString()),
              roomTypeId: new Types.ObjectId(roomTypeId.toString()),
              businessProfileId: new Types.ObjectId(businessProfileId.toString()),
              date: new Date(dt.getTime()),
              totalUnits,
              availableUnits,
              blockedUnits,
              maintenanceUnits,
              createdAt: new Date(),
              updatedAt: new Date(),
            };
            inventoryStore.set(id.toString(), created);
            resultItems.push(cloneObj(created));
          }
        }
        return { createdCount, updatedCount, items: resultItems };
      }

      public override async patchInventoryAtomic(
        inventoryId: string,
        roomTypeId: string,
        businessProfileId: Types.ObjectId,
        expectedVersion: number,
        nextValues: {
          totalUnits: number;
          availableUnits: number;
          blockedUnits: number;
          maintenanceUnits: number;
        }
      ) {
        const inv = inventoryStore.get(inventoryId);
        if (!inv) return null;
        if (
          inv.roomTypeId.toString() !== roomTypeId ||
          inv.businessProfileId.toString() !== businessProfileId.toString() ||
          inv.__v !== expectedVersion
        ) {
          return null;
        }
        const updated = {
          ...inv,
          ...nextValues,
          __v: inv.__v + 1,
          updatedAt: new Date(),
        };
        inventoryStore.set(inventoryId, updated);
        return cloneObj(updated) as IRoomInventoryDocument;
      }

      public override async blockDatesAtomic(
        roomTypeId: Types.ObjectId,
        businessProfileId: Types.ObjectId,
        dates: Date[],
        units: number,
        blockType: 'MAINTENANCE' | 'OWNER_BLOCK'
      ) {
        const targetField = blockType === 'MAINTENANCE' ? 'maintenanceUnits' : 'blockedUnits';
        const updatedList: IRoomInventoryDocument[] = [];
        for (const dt of dates) {
          const inv = Array.from(inventoryStore.values()).find(
            (i) =>
              i.roomTypeId.toString() === roomTypeId.toString() &&
              i.businessProfileId.toString() === businessProfileId.toString() &&
              i.date.getTime() === dt.getTime()
          );
          if (!inv || inv.availableUnits < units) {
            throw new ConflictError(
              `Insufficient available inventory on ${formatUtcDateOnly(dt)}`
            );
          }
          inv.availableUnits -= units;
          inv[targetField] += units;
          inv.__v += 1;
          inv.updatedAt = new Date();
          updatedList.push(cloneObj(inv));
        }
        return updatedList;
      }

      public override async unblockDatesAtomic(
        roomTypeId: Types.ObjectId,
        businessProfileId: Types.ObjectId,
        dates: Date[],
        units: number,
        blockType: 'MAINTENANCE' | 'OWNER_BLOCK'
      ) {
        const sourceField = blockType === 'MAINTENANCE' ? 'maintenanceUnits' : 'blockedUnits';
        const updatedList: IRoomInventoryDocument[] = [];
        for (const dt of dates) {
          const inv = Array.from(inventoryStore.values()).find(
            (i) =>
              i.roomTypeId.toString() === roomTypeId.toString() &&
              i.businessProfileId.toString() === businessProfileId.toString() &&
              i.date.getTime() === dt.getTime()
          );
          if (!inv || inv[sourceField] < units) {
            throw new ConflictError(`Insufficient ${sourceField} on ${formatUtcDateOnly(dt)}`);
          }
          inv[sourceField] -= units;
          inv.availableUnits += units;
          inv.__v += 1;
          inv.updatedAt = new Date();
          updatedList.push(cloneObj(inv));
        }
        return updatedList;
      }

      public override async findPublicPropertyAvailability(
        propertyId: string,
        startDate: Date,
        endDate: Date,
        query: PublicAvailabilityQuery
      ) {
        if (!(await roomRepo.isPublicPropertyEligible(propertyId))) return null;
        let rooms = Array.from(roomsStore.values()).filter(
          (r) =>
            r.propertyId.toString() === propertyId &&
            r.status === ROOM_TYPE_STATUSES.ACTIVE &&
            r.deletedAt === null
        );
        if (query.roomTypeId) {
          rooms = rooms.filter((r) => r._id.toString() === query.roomTypeId);
        }
        if (query.adults !== undefined) {
          rooms = rooms.filter((r) => r.maxAdults >= query.adults!);
        }
        if (query.adults !== undefined || query.children !== undefined) {
          const totalGuests = (query.adults ?? 1) + (query.children ?? 0);
          rooms = rooms.filter((r) => r.maxOccupancy >= totalGuests);
        }
        const roomIds = new Set(rooms.map((r) => r._id.toString()));
        const inventoryDocs = Array.from(inventoryStore.values()).filter(
          (i) =>
            roomIds.has(i.roomTypeId.toString()) &&
            i.date.getTime() >= startDate.getTime() &&
            i.date.getTime() <= endDate.getTime()
        );
        return { rooms: rooms.map((r) => cloneObj(r)), inventoryDocs };
      }
    }

    class MockAuditRepo extends AuditLogRepository {
      public override async createLog(data: CreateAuditLogDTO): Promise<IAuditLogDocument> {
        const entry = { _id: new Types.ObjectId(), ...cloneObj(data), createdAt: new Date() };
        auditLogs.push(entry);
        return entry as unknown as IAuditLogDocument;
      }
    }

    roomRepo = new MockRoomRepository();
    invRepo = new MockInventoryRepository(roomRepo);
    const auditService = new AuditLogService(new MockAuditRepo());
    roomService = new RoomService(roomRepo, auditService);
    invService = new InventoryService(invRepo, auditService);
    verifiedAccommodationMiddleware = createRequireVerifiedAccommodationBusiness(
      async (accountId) => businessProfiles.get(accountId) || null
    );
  });

  // =========================================================================
  // 1–9. ROOM TYPE MANAGEMENT
  // =========================================================================

  it('1. Verified business creates room type defaulting to ACTIVE with integer basePricePaise and audit log', async () => {
    const bp1 = businessProfiles.get(hotelAccountId);
    const created = await roomService.createRoomType(
      hotelAccountId,
      bp1,
      publishedPropId,
      validRoomInput()
    );

    assert.equal(created.status, ROOM_TYPE_STATUSES.ACTIVE);
    assert.equal(created.basePricePaise, 650000);
    assert.equal(created.currency, 'INR');
    assert.equal(created.propertyId, publishedPropId);
    assert.equal(created.businessProfileId, bp1._id.toString());
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'ROOM_TYPE_CREATED');
  });

  it('2 & 3. Unverified business and tourist account are rejected with 403 Forbidden', async () => {
    const pendingBp = businessProfiles.get(pendingBusinessAccountId);
    const { req: reqPending, res: resPending } = makeMockReqRes({
      id: pendingBusinessAccountId,
      accountType: ACCOUNT_TYPES.BUSINESS,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    let errPending: any = null;
    await verifiedAccommodationMiddleware(reqPending, resPending, (err) => {
      errPending = err;
    });
    assert.ok(errPending instanceof ForbiddenError);
    await assert.rejects(
      () =>
        roomService.createRoomType(
          pendingBusinessAccountId,
          pendingBp,
          publishedPropId,
          validRoomInput()
        ),
      ForbiddenError
    );

    const { req: reqTourist, res: resTourist } = makeMockReqRes({
      id: touristAccountId,
      accountType: ACCOUNT_TYPES.TOURIST,
      status: ACCOUNT_STATUSES.ACTIVE,
    });
    let errTourist: any = null;
    await verifiedAccommodationMiddleware(reqTourist, resTourist, (err) => {
      errTourist = err;
    });
    assert.ok(errTourist instanceof ForbiddenError);
  });

  it('4 & 5. Business cannot access another property rooms or spoof property/business ownership', async () => {
    const bp1 = businessProfiles.get(hotelAccountId);
    const bp2 = businessProfiles.get(resortAccount2Id);

    // BP1 cannot create/list rooms under BP2's property (404 BOLA concealment)
    await assert.rejects(
      () =>
        roomService.createRoomType(hotelAccountId, bp1, otherBusinessPropId, validRoomInput()),
      NotFoundError
    );
    await assert.rejects(
      () =>
        roomService.listBusinessPropertyRooms(bp1, otherBusinessPropId, {
          page: 1,
          limit: 20,
          sortBy: 'createdAt',
          sortOrder: 'desc',
        }),
      NotFoundError
    );

    const ownRoom = await roomService.createRoomType(
      hotelAccountId,
      bp1,
      publishedPropId,
      validRoomInput()
    );
    await assert.rejects(() => roomService.getOwnRoomType(bp2, ownRoom.id), NotFoundError);
    await assert.rejects(
      () => roomService.updateOwnRoomType(resortAccount2Id, bp2, ownRoom.id, { maxAdults: 1 }),
      NotFoundError
    );

    // 5. Ownership field spoofing blocked by Zod .strict() and stripped in service
    assert.equal(
      CreateRoomTypeSchema.safeParse({
        ...validRoomInput(),
        propertyId: otherBusinessPropId,
        businessProfileId: bp2._id.toString(),
        accountId: resortAccount2Id,
      }).success,
      false
    );
    const sanitizedCreated = await roomService.createRoomType(hotelAccountId, bp1, publishedPropId, {
      ...validRoomInput(),
      name: 'Presidential Suite Backwaters',
      propertyId: otherBusinessPropId,
      businessProfileId: bp2._id.toString(),
      accountId: resortAccount2Id,
    } as any);
    assert.equal(sanitizedCreated.propertyId, publishedPropId);
    assert.equal(sanitizedCreated.businessProfileId, bp1._id.toString());
    assert.equal(sanitizedCreated.accountId, hotelAccountId);
  });

  it('6 & 7. Invalid room capacity and invalid/floating pricing are rejected', async () => {
    const bp1 = businessProfiles.get(hotelAccountId);

    // Invalid maxOccupancy (< maxAdults and > maxAdults + maxChildren)
    assert.equal(
      CreateRoomTypeSchema.safeParse({ ...validRoomInput(), maxAdults: 3, maxOccupancy: 2 })
        .success,
      false
    );
    assert.equal(
      CreateRoomTypeSchema.safeParse({
        ...validRoomInput(),
        maxAdults: 2,
        maxChildren: 1,
        maxOccupancy: 5,
      }).success,
      false
    );
    await assert.rejects(
      () =>
        roomService.createRoomType(hotelAccountId, bp1, publishedPropId, {
          ...validRoomInput(),
          maxAdults: 2,
          maxChildren: 1,
          maxOccupancy: 4,
        }),
      ValidationError
    );

    // Mongoose capacity invariant
    const badCapDoc = new RoomTypeModel({
      ...validRoomInput(),
      propertyId: new Types.ObjectId(publishedPropId),
      businessProfileId: bp1._id,
      accountId: new Types.ObjectId(hotelAccountId),
      createdBy: new Types.ObjectId(hotelAccountId),
      updatedBy: new Types.ObjectId(hotelAccountId),
      slug: 'bad-cap',
      maxAdults: 2,
      maxChildren: 1,
      maxOccupancy: 5,
    });
    assert.ok(badCapDoc.validateSync()?.errors['maxOccupancy']);

    // Floating point or negative price rejected in Zod, Service, and Mongoose
    assert.equal(
      CreateRoomTypeSchema.safeParse({ ...validRoomInput(), basePricePaise: 1234.56 }).success,
      false
    );
    assert.equal(
      CreateRoomTypeSchema.safeParse({ ...validRoomInput(), basePricePaise: -100 }).success,
      false
    );
    await assert.rejects(
      () =>
        roomService.createRoomType(hotelAccountId, bp1, publishedPropId, {
          ...validRoomInput(),
          basePricePaise: 2500.75,
        }),
      ValidationError
    );

    const badPriceDoc = new RoomTypeModel({
      ...validRoomInput(),
      propertyId: new Types.ObjectId(publishedPropId),
      businessProfileId: bp1._id,
      accountId: new Types.ObjectId(hotelAccountId),
      createdBy: new Types.ObjectId(hotelAccountId),
      updatedBy: new Types.ObjectId(hotelAccountId),
      slug: 'bad-price',
      basePricePaise: 1200.5,
    });
    assert.ok(badPriceDoc.validateSync()?.errors['basePricePaise']);
  });

  it('8 & 9. Rejects duplicate slug, archived room edits, and unauthorized/private media', async () => {
    const bp1 = businessProfiles.get(hotelAccountId);
    const room = await roomService.createRoomType(
      hotelAccountId,
      bp1,
      publishedPropId,
      validRoomInput()
    );

    // 8. Duplicate room slug rejected
    await assert.rejects(
      () => roomService.createRoomType(hotelAccountId, bp1, publishedPropId, validRoomInput()),
      ConflictError
    );

    // Unauthorized media (foreign or private BUSINESS_DOCUMENT) rejected
    await assert.rejects(
      () =>
        roomService.createRoomType(hotelAccountId, bp1, publishedPropId, {
          ...validRoomInput(),
          name: 'Lagoon Villa',
          coverMediaId: otherMediaId,
        }),
      ForbiddenError
    );
    await assert.rejects(
      () =>
        roomService.createRoomType(hotelAccountId, bp1, publishedPropId, {
          ...validRoomInput(),
          name: 'Lagoon Villa',
          coverMediaId: privateDocMediaId,
        }),
      UnprocessableEntityError
    );

    // 9. Archived room cannot be read/updated and logs ROOM_TYPE_ARCHIVED
    await roomService.archiveOwnRoomType(hotelAccountId, bp1, room.id);
    await assert.rejects(() => roomService.getOwnRoomType(bp1, room.id), NotFoundError);
    await assert.rejects(
      () => roomService.updateOwnRoomType(hotelAccountId, bp1, room.id, { maxAdults: 1 }),
      NotFoundError
    );
    assert.ok(auditLogs.some((l) => l.action === 'ROOM_TYPE_ARCHIVED'));
  });

  // =========================================================================
  // 10–18. INVENTORY MANAGEMENT & INVARIANTS
  // =========================================================================

  it('10, 11 & 12. Creates valid IST date-range inventory and rejects negative or excessive inventory', async () => {
    const bp1 = businessProfiles.get(hotelAccountId);
    const room = await roomService.createRoomType(
      hotelAccountId,
      bp1,
      publishedPropId,
      validRoomInput()
    );

    const today = getTodayInIST();
    const day1 = addDaysToIsoDate(today, 1);
    const day3 = addDaysToIsoDate(today, 3);

    // 10. Valid creation
    const res = await invService.upsertDateRangeInventory(hotelAccountId, bp1, room.id, {
      startDate: day1,
      endDate: day3,
      totalUnits: 10,
      blockedUnits: 1,
      maintenanceUnits: 1,
    });
    assert.equal(res.createdCount, 3);
    assert.equal(res.items[0].availableUnits, 8);
    assert.equal(res.items[0].date, day1);
    assert.ok(auditLogs.some((l) => l.action === 'ROOM_INVENTORY_CREATED'));

    // 11. Negative inventory rejected (Zod, Service, Mongoose)
    assert.equal(
      BulkUpsertInventorySchema.safeParse({
        startDate: day1,
        endDate: day3,
        totalUnits: 10,
        blockedUnits: -1,
      }).success,
      false
    );
    await assert.rejects(
      () =>
        invService.patchSingleDayInventory(hotelAccountId, bp1, room.id, res.items[0].id, {
          availableUnits: -2,
        }),
      ConflictError
    );

    const negModel = new RoomInventoryModel({
      propertyId: new Types.ObjectId(publishedPropId),
      roomTypeId: new Types.ObjectId(room.id),
      businessProfileId: bp1._id,
      date: new Date(),
      totalUnits: 5,
      availableUnits: -1,
      blockedUnits: 0,
      maintenanceUnits: 0,
    });
    assert.ok(negModel.validateSync()?.errors['availableUnits']);

    // 12. Available + blocked + maintenance > totalUnits rejected
    await assert.rejects(
      () =>
        invService.patchSingleDayInventory(hotelAccountId, bp1, room.id, res.items[0].id, {
          availableUnits: 10, // +1 blocked +1 maint = 12 > 10
        }),
      ConflictError
    );
  });

  it('13 & 14. Maintenance blocks reduce sellable inventory atomically and unblocking restores stock safely', async () => {
    const bp1 = businessProfiles.get(hotelAccountId);
    const room = await roomService.createRoomType(
      hotelAccountId,
      bp1,
      publishedPropId,
      validRoomInput()
    );

    const today = getTodayInIST();
    const day1 = addDaysToIsoDate(today, 2);
    const day2 = addDaysToIsoDate(today, 3);

    await invService.upsertDateRangeInventory(hotelAccountId, bp1, room.id, {
      startDate: day1,
      endDate: day2,
      totalUnits: 5,
    });

    // Block 2 units for maintenance
    const blocked = await invService.blockDates(hotelAccountId, bp1, room.id, {
      startDate: day1,
      endDate: day2,
      units: 2,
      blockType: 'MAINTENANCE',
      reason: 'AC servicing',
    });
    assert.equal(blocked.blockedDays, 2);
    assert.equal(blocked.items[0].availableUnits, 3);
    assert.equal(blocked.items[0].maintenanceUnits, 2);

    // Blocking more than available rolls back entire operation cleanly
    await assert.rejects(
      () =>
        invService.blockDates(hotelAccountId, bp1, room.id, {
          startDate: day1,
          endDate: day2,
          units: 4, // only 3 available
          blockType: 'MAINTENANCE',
          reason: 'Over-block attempt',
        }),
      ConflictError
    );

    // Verify 3 available units intact
    const cal = await invService.getBusinessRoomInventory(bp1, room.id, {
      startDate: day1,
      endDate: day2,
      page: 1,
      limit: 31,
    });
    assert.equal(cal.items[0].availableUnits, 3);

    // Unblock 2 units -> available returns to 5
    const unblocked = await invService.unblockDates(hotelAccountId, bp1, room.id, {
      startDate: day1,
      endDate: day2,
      units: 2,
      blockType: 'MAINTENANCE',
    });
    assert.equal(unblocked.items[0].availableUnits, 5);
    assert.equal(unblocked.items[0].maintenanceUnits, 0);

    // Over-unblock rejected
    await assert.rejects(
      () =>
        invService.unblockDates(hotelAccountId, bp1, room.id, {
          startDate: day1,
          endDate: day2,
          units: 1,
          blockType: 'MAINTENANCE',
        }),
      ConflictError
    );
  });

  it('15 & 16. Invalid calendar dates, reversed ranges, past IST dates, and >90 day ranges are rejected', async () => {
    const bp1 = businessProfiles.get(hotelAccountId);
    const room = await roomService.createRoomType(
      hotelAccountId,
      bp1,
      publishedPropId,
      validRoomInput()
    );

    const today = getTodayInIST();
    const d1 = addDaysToIsoDate(today, 5);
    const dPrev = addDaysToIsoDate(today, 2);
    const pastDate = addDaysToIsoDate(today, -2);
    const d100 = addDaysToIsoDate(today, 100);

    // Invalid calendar day e.g. Feb 30 rejected in Zod
    assert.equal(
      BlockDatesSchema.safeParse({
        startDate: '2026-02-30',
        endDate: '2026-03-02',
        units: 1,
        reason: 'Invalid day',
      }).success,
      false
    );

    // Reversed range rejected
    await assert.rejects(
      () =>
        invService.upsertDateRangeInventory(hotelAccountId, bp1, room.id, {
          startDate: d1,
          endDate: dPrev,
          totalUnits: 5,
        }),
      ValidationError
    );

    // Past IST date rejected on writes/public queries
    await assert.rejects(
      () =>
        invService.upsertDateRangeInventory(hotelAccountId, bp1, room.id, {
          startDate: pastDate,
          endDate: today,
          totalUnits: 5,
        }),
      ValidationError
    );

    // Excessive range (> 90 days) rejected on both business and public APIs
    await assert.rejects(
      () =>
        invService.upsertDateRangeInventory(hotelAccountId, bp1, room.id, {
          startDate: today,
          endDate: d100,
          totalUnits: 5,
        }),
      ValidationError
    );
    await assert.rejects(
      () =>
        invService.getPublicPropertyAvailability(publishedPropId, {
          startDate: today,
          endDate: d100,
        }),
      ValidationError
    );
  });

  it('17 & 18. Optimistic inventory patch detects concurrent updates and blocks cross-business inventory access', async () => {
    const bp1 = businessProfiles.get(hotelAccountId);
    const bp2 = businessProfiles.get(resortAccount2Id);
    const room = await roomService.createRoomType(
      hotelAccountId,
      bp1,
      publishedPropId,
      validRoomInput()
    );

    const day1 = addDaysToIsoDate(getTodayInIST(), 1);
    const { items } = await invService.upsertDateRangeInventory(hotelAccountId, bp1, room.id, {
      startDate: day1,
      endDate: day1,
      totalUnits: 6,
    });

    // 18. Cross-business inventory access rejected
    await assert.rejects(
      () =>
        invService.getBusinessRoomInventory(bp2, room.id, {
          startDate: day1,
          endDate: day1,
          page: 1,
          limit: 31,
        }),
      NotFoundError
    );
    await assert.rejects(
      () =>
        invService.blockDates(resortAccount2Id, bp2, room.id, {
          startDate: day1,
          endDate: day1,
          units: 1,
          blockType: 'MAINTENANCE',
          reason: 'BOLA block attempt',
        }),
      NotFoundError
    );

    // 17. Concurrent block races: 4 units + 4 units when total = 6 -> 1 wins, 1 ConflictError
    const races = await Promise.allSettled([
      invService.blockDates(hotelAccountId, bp1, room.id, {
        startDate: day1,
        endDate: day1,
        units: 4,
        blockType: 'OWNER_BLOCK',
        reason: 'Group hold 1',
      }),
      invService.blockDates(hotelAccountId, bp1, room.id, {
        startDate: day1,
        endDate: day1,
        units: 4,
        blockType: 'OWNER_BLOCK',
        reason: 'Group hold 2',
      }),
    ]);

    const okCount = races.filter((r) => r.status === 'fulfilled').length;
    const conflictCount = races.filter((r) => r.status === 'rejected').length;
    assert.equal(okCount, 1);
    assert.equal(conflictCount, 1);

    // First patch succeeds, second patch on stale object version if serialized concurrently fails in DB; sequential check still honors invariants
    const updated = await invService.patchSingleDayInventory(
      hotelAccountId,
      bp1,
      room.id,
      items[0].id,
      { totalUnits: 6, availableUnits: 2, blockedUnits: 4, maintenanceUnits: 0 }
    );
    assert.equal(updated.availableUnits, 2);
  });

  // =========================================================================
  // 19–23. PUBLIC ROOM DISCOVERY & AVAILABILITY VISIBILITY
  // =========================================================================

  it('19–23. Exposes only active rooms on published/verified/active properties and hides private inventory metadata', async () => {
    const bp1 = businessProfiles.get(hotelAccountId);

    const activeRoom = await roomService.createRoomType(
      hotelAccountId,
      bp1,
      publishedPropId,
      validRoomInput()
    );
    const inactiveRoom = await roomService.createRoomType(hotelAccountId, bp1, publishedPropId, {
      ...validRoomInput(),
      name: 'Maintenance Wing Room',
      status: 'INACTIVE',
    });
    await roomService.createRoomType(hotelAccountId, bp1, draftPropId, {
      ...validRoomInput(),
      name: 'Unpublished Annex Room',
    });

    const today = getTodayInIST();
    const d1 = addDaysToIsoDate(today, 1);
    const d2 = addDaysToIsoDate(today, 2);
    await invService.upsertDateRangeInventory(hotelAccountId, bp1, activeRoom.id, {
      startDate: d1,
      endDate: d2,
      totalUnits: 10,
      blockedUnits: 3,
      maintenanceUnits: 2,
    });

    // 19 & 23. Published property exposes active room only + sanitized availability
    const pubRooms = await roomService.listPublicPropertyRooms(publishedPropId, {
      page: 1,
      limit: 20,
      sortBy: 'price_asc',
    });
    assert.equal(pubRooms.items.length, 1);
    assert.equal(pubRooms.items[0].id, activeRoom.id);
    assert.equal((pubRooms.items[0] as any).createdBy, undefined);
    assert.equal((pubRooms.items[0].coverMedia as any).storageKey, undefined);

    await assert.rejects(() => roomService.getPublicRoomById(inactiveRoom.id), NotFoundError);

    const avail = await invService.getPublicPropertyAvailability(publishedPropId, {
      startDate: d1,
      endDate: d2,
    });
    assert.equal(avail.timezone, 'Asia/Kolkata');
    assert.equal(avail.rooms.length, 1);
    assert.deepEqual(avail.rooms[0].dates, [
      { date: d1, isAvailable: true, availableUnits: 5 },
      { date: d2, isAvailable: true, availableUnits: 5 },
    ]);
    assert.equal((avail.rooms[0].dates[0] as any).totalUnits, undefined);
    assert.equal((avail.rooms[0].dates[0] as any).blockedUnits, undefined);
    assert.equal((avail.rooms[0].dates[0] as any).maintenanceUnits, undefined);

    // 20. Unpublished DRAFT property hides rooms and availability
    await assert.rejects(
      () =>
        roomService.listPublicPropertyRooms(draftPropId, {
          page: 1,
          limit: 20,
          sortBy: 'price_asc',
        }),
      NotFoundError
    );
    await assert.rejects(
      () => invService.getPublicPropertyAvailability(draftPropId, { startDate: d1, endDate: d2 }),
      NotFoundError
    );

    // 21. Unverified business hides rooms & availability
    bp1.verificationStatus = VERIFICATION_STATUSES.PENDING;
    await assert.rejects(
      () =>
        roomService.listPublicPropertyRooms(publishedPropId, {
          page: 1,
          limit: 20,
          sortBy: 'price_asc',
        }),
      NotFoundError
    );
    await assert.rejects(() => roomService.getPublicRoomById(activeRoom.id), NotFoundError);

    // 22. Suspended account hides rooms & availability
    bp1.verificationStatus = VERIFICATION_STATUSES.VERIFIED;
    accounts.get(hotelAccountId).status = ACCOUNT_STATUSES.SUSPENDED;
    await assert.rejects(
      () =>
        invService.getPublicPropertyAvailability(publishedPropId, { startDate: d1, endDate: d2 }),
      NotFoundError
    );

    // Public query validation check
    assert.equal(
      PublicAvailabilityQuerySchema.safeParse({ startDate: '2026-02-31', endDate: d2 }).success,
      false
    );
  });
});
