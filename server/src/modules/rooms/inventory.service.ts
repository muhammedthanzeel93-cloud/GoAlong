import { Types } from 'mongoose';
import {
  ELIGIBLE_PROPERTY_BUSINESS_TYPES,
  IST_TIMEZONE,
  VERIFICATION_STATUSES,
} from '@keram/constants';
import {
  AuditLogService,
  auditLogService as defaultAuditService,
} from '../audit/audit-log.service.js';
import type { IBusinessProfileDocument } from '../users/business-profile.model.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/index.js';
import {
  InventoryRepository,
  inventoryRepository as defaultInventoryRepo,
} from './inventory.repository.js';
import {
  expandBoundedDateRange,
  formatUtcDateOnly,
} from './room-date.util.js';
import type {
  BlockDatesDTO,
  BulkUpsertInventoryDTO,
  BusinessRoomInventoryDTO,
  GetBusinessInventoryQuery,
  IRoomInventoryDocument,
  PatchInventoryDTO,
  PublicAvailabilityQuery,
  PublicPropertyAvailabilityResult,
  UnblockDatesDTO,
} from './inventory.types.js';
import type { RoomRequestMeta } from './room.types.js';

function toBusinessInventoryDTO(doc: IRoomInventoryDocument): BusinessRoomInventoryDTO {
  return {
    id: doc._id.toString(),
    propertyId: doc.propertyId.toString(),
    roomTypeId: doc.roomTypeId.toString(),
    businessProfileId: doc.businessProfileId.toString(),
    date: formatUtcDateOnly(doc.date),
    totalUnits: doc.totalUnits,
    availableUnits: doc.availableUnits,
    blockedUnits: doc.blockedUnits,
    maintenanceUnits: doc.maintenanceUnits,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export class InventoryService {
  constructor(
    private readonly repository: InventoryRepository = defaultInventoryRepo,
    private readonly auditService: AuditLogService = defaultAuditService
  ) {}

  private assertEligibleVerifiedBusiness(
    businessProfile: IBusinessProfileDocument | undefined
  ): IBusinessProfileDocument {
    if (!businessProfile) {
      throw new ForbiddenError('Verified accommodation business profile is required');
    }

    if (
      !(ELIGIBLE_PROPERTY_BUSINESS_TYPES as readonly string[]).includes(
        businessProfile.businessType
      )
    ) {
      throw new ForbiddenError(
        `Business type '${businessProfile.businessType}' is not eligible to manage room inventory`
      );
    }

    if (businessProfile.verificationStatus !== VERIFICATION_STATUSES.VERIFIED) {
      throw new ForbiddenError(
        `Verified business profile required. Current verification status: ${businessProfile.verificationStatus}`
      );
    }

    return businessProfile;
  }

  public async getBusinessRoomInventory(
    businessProfileInput: IBusinessProfileDocument,
    roomTypeId: string,
    query: GetBusinessInventoryQuery
  ): Promise<{
    items: BusinessRoomInventoryDTO[];
    timezone: 'Asia/Kolkata';
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
      hasNextPage: boolean;
      hasPrevPage: boolean;
    };
  }> {
    const businessProfile = this.assertEligibleVerifiedBusiness(businessProfileInput);
    const room = await this.repository.findRoomByIdAndBusinessProfile(
      roomTypeId,
      businessProfile._id
    );
    if (!room) {
      throw new NotFoundError('Room type not found');
    }

    const range = expandBoundedDateRange(query.startDate, query.endDate, { allowPast: true });
    const { items, total, page, limit } = await this.repository.findInventoryRange(
      roomTypeId,
      businessProfile._id,
      range.startDate,
      range.endDate,
      query.page,
      query.limit
    );
    const totalPages = Math.ceil(total / limit) || 1;

    return {
      items: items.map(toBusinessInventoryDTO),
      timezone: IST_TIMEZONE,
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

  public async upsertDateRangeInventory(
    accountId: string,
    businessProfileInput: IBusinessProfileDocument,
    roomTypeId: string,
    dto: BulkUpsertInventoryDTO,
    meta: RoomRequestMeta = {}
  ): Promise<{
    createdCount: number;
    updatedCount: number;
    items: BusinessRoomInventoryDTO[];
  }> {
    const businessProfile = this.assertEligibleVerifiedBusiness(businessProfileInput);
    const room = await this.repository.findRoomByIdAndBusinessProfile(
      roomTypeId,
      businessProfile._id
    );
    if (!room) {
      throw new NotFoundError('Room type not found');
    }

    const range = expandBoundedDateRange(dto.startDate, dto.endDate, { allowPast: false });
    const blockedUnits = dto.blockedUnits ?? 0;
    const maintenanceUnits = dto.maintenanceUnits ?? 0;

    if (
      dto.totalUnits < 1 ||
      blockedUnits < 0 ||
      maintenanceUnits < 0 ||
      blockedUnits + maintenanceUnits > dto.totalUnits
    ) {
      throw new ConflictError(
        'Inventory invariant violated: blockedUnits + maintenanceUnits cannot exceed totalUnits'
      );
    }

    const result = await this.repository.runTransaction(async (session) => {
      const res = await this.repository.upsertInventoryRange(
        room.propertyId,
        room._id,
        businessProfile._id,
        range.dates,
        dto.totalUnits,
        blockedUnits,
        maintenanceUnits,
        session
      );

      await this.auditService.createLog(
        {
          adminAccountId: accountId,
          targetAccountId: accountId,
          targetEntity: 'ROOM_INVENTORY',
          targetId: room._id,
          action:
            res.createdCount > 0 && res.updatedCount === 0
              ? 'ROOM_INVENTORY_CREATED'
              : 'ROOM_INVENTORY_ADJUSTED',
          reason: `Configured ${range.dayCount}-day inventory (${dto.startDate} to ${dto.endDate}) for room '${room.name}'`,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            propertyId: room.propertyId.toString(),
            roomTypeId: room._id.toString(),
            startDate: dto.startDate,
            endDate: dto.endDate,
            totalUnits: dto.totalUnits,
            blockedUnits,
            maintenanceUnits,
            createdCount: res.createdCount,
            updatedCount: res.updatedCount,
          },
        },
        session
      );

      return res;
    });

    return {
      createdCount: result.createdCount,
      updatedCount: result.updatedCount,
      items: result.items.map(toBusinessInventoryDTO),
    };
  }

  public async patchSingleDayInventory(
    accountId: string,
    businessProfileInput: IBusinessProfileDocument,
    roomTypeId: string,
    inventoryId: string,
    dto: PatchInventoryDTO,
    meta: RoomRequestMeta = {}
  ): Promise<BusinessRoomInventoryDTO> {
    const businessProfile = this.assertEligibleVerifiedBusiness(businessProfileInput);
    const room = await this.repository.findRoomByIdAndBusinessProfile(
      roomTypeId,
      businessProfile._id
    );
    if (!room) {
      throw new NotFoundError('Room type not found');
    }

    const updated = await this.repository.runTransaction(async (session) => {
      const existing = await this.repository.findInventoryByIdAndRoom(
        inventoryId,
        roomTypeId,
        businessProfile._id,
        session
      );
      if (!existing) {
        throw new NotFoundError('Inventory record not found');
      }

      const nextTotal = dto.totalUnits ?? existing.totalUnits;
      const nextBlocked = dto.blockedUnits ?? existing.blockedUnits;
      const nextMaintenance = dto.maintenanceUnits ?? existing.maintenanceUnits;
      const nextAvailable =
        dto.availableUnits !== undefined
          ? dto.availableUnits
          : nextTotal - nextBlocked - nextMaintenance;

      if (nextTotal < 1 || nextAvailable < 0 || nextBlocked < 0 || nextMaintenance < 0) {
        throw new ConflictError('Inventory units cannot be negative');
      }

      if (nextAvailable + nextBlocked + nextMaintenance > nextTotal) {
        throw new ConflictError(
          `Inventory invariant violated: available (${nextAvailable}) + blocked (${nextBlocked}) + maintenance (${nextMaintenance}) exceeds totalUnits (${nextTotal})`
        );
      }

      const patched = await this.repository.patchInventoryAtomic(
        inventoryId,
        roomTypeId,
        businessProfile._id,
        existing.__v ?? 0,
        {
          totalUnits: nextTotal,
          availableUnits: nextAvailable,
          blockedUnits: nextBlocked,
          maintenanceUnits: nextMaintenance,
        },
        session
      );

      if (!patched) {
        throw new ConflictError(
          'Inventory record was modified concurrently. Please refresh and retry.'
        );
      }

      await this.auditService.createLog(
        {
          adminAccountId: accountId,
          targetAccountId: accountId,
          targetEntity: 'ROOM_INVENTORY',
          targetId: patched._id,
          action: 'ROOM_INVENTORY_ADJUSTED',
          reason: `Adjusted inventory on ${formatUtcDateOnly(patched.date)} for room '${room.name}'`,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            propertyId: room.propertyId.toString(),
            roomTypeId: room._id.toString(),
            date: formatUtcDateOnly(patched.date),
            beforeState: {
              totalUnits: existing.totalUnits,
              availableUnits: existing.availableUnits,
              blockedUnits: existing.blockedUnits,
              maintenanceUnits: existing.maintenanceUnits,
            },
            afterState: {
              totalUnits: patched.totalUnits,
              availableUnits: patched.availableUnits,
              blockedUnits: patched.blockedUnits,
              maintenanceUnits: patched.maintenanceUnits,
            },
          },
        },
        session
      );

      return patched;
    });

    return toBusinessInventoryDTO(updated);
  }

  public async blockDates(
    accountId: string,
    businessProfileInput: IBusinessProfileDocument,
    roomTypeId: string,
    dto: BlockDatesDTO,
    meta: RoomRequestMeta = {}
  ): Promise<{ blockedDays: number; items: BusinessRoomInventoryDTO[] }> {
    const businessProfile = this.assertEligibleVerifiedBusiness(businessProfileInput);
    const room = await this.repository.findRoomByIdAndBusinessProfile(
      roomTypeId,
      businessProfile._id
    );
    if (!room) {
      throw new NotFoundError('Room type not found');
    }

    const range = expandBoundedDateRange(dto.startDate, dto.endDate, { allowPast: false });

    const updatedDocs = await this.repository.runTransaction(async (session) => {
      const res = await this.repository.blockDatesAtomic(
        new Types.ObjectId(roomTypeId),
        businessProfile._id,
        range.dates,
        dto.units,
        dto.blockType,
        session
      );

      await this.auditService.createLog(
        {
          adminAccountId: accountId,
          targetAccountId: accountId,
          targetEntity: 'ROOM_INVENTORY',
          targetId: room._id,
          action: 'ROOM_MAINTENANCE_BLOCKED',
          reason: dto.reason,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            propertyId: room.propertyId.toString(),
            roomTypeId: room._id.toString(),
            blockType: dto.blockType,
            units: dto.units,
            startDate: dto.startDate,
            endDate: dto.endDate,
          },
        },
        session
      );

      return res;
    });

    return {
      blockedDays: updatedDocs.length,
      items: updatedDocs.map(toBusinessInventoryDTO),
    };
  }

  public async unblockDates(
    accountId: string,
    businessProfileInput: IBusinessProfileDocument,
    roomTypeId: string,
    dto: UnblockDatesDTO,
    meta: RoomRequestMeta = {}
  ): Promise<{ unblockedDays: number; items: BusinessRoomInventoryDTO[] }> {
    const businessProfile = this.assertEligibleVerifiedBusiness(businessProfileInput);
    const room = await this.repository.findRoomByIdAndBusinessProfile(
      roomTypeId,
      businessProfile._id
    );
    if (!room) {
      throw new NotFoundError('Room type not found');
    }

    const range = expandBoundedDateRange(dto.startDate, dto.endDate, { allowPast: false });

    const updatedDocs = await this.repository.runTransaction(async (session) => {
      const res = await this.repository.unblockDatesAtomic(
        new Types.ObjectId(roomTypeId),
        businessProfile._id,
        range.dates,
        dto.units,
        dto.blockType,
        session
      );

      await this.auditService.createLog(
        {
          adminAccountId: accountId,
          targetAccountId: accountId,
          targetEntity: 'ROOM_INVENTORY',
          targetId: room._id,
          action: 'ROOM_MAINTENANCE_UNBLOCKED',
          reason:
            dto.reason?.trim() ||
            `Unblocked ${dto.units} unit(s) (${dto.blockType}) from ${dto.startDate} to ${dto.endDate}`,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            propertyId: room.propertyId.toString(),
            roomTypeId: room._id.toString(),
            blockType: dto.blockType,
            units: dto.units,
            startDate: dto.startDate,
            endDate: dto.endDate,
          },
        },
        session
      );

      return res;
    });

    return {
      unblockedDays: updatedDocs.length,
      items: updatedDocs.map(toBusinessInventoryDTO),
    };
  }

  public async getPublicPropertyAvailability(
    propertyId: string,
    query: PublicAvailabilityQuery
  ): Promise<PublicPropertyAvailabilityResult> {
    const range = expandBoundedDateRange(query.startDate, query.endDate, { allowPast: false });
    const result = await this.repository.findPublicPropertyAvailability(
      propertyId,
      range.startDate,
      range.endDate,
      query
    );

    if (!result) {
      throw new NotFoundError('Property not found');
    }

    const inventoryLookup = new Map<string, number>();
    for (const inv of result.inventoryDocs) {
      const key = `${inv.roomTypeId.toString()}:${formatUtcDateOnly(inv.date)}`;
      inventoryLookup.set(key, Math.max(0, inv.availableUnits));
    }

    const rooms = result.rooms.map((room) => ({
      roomTypeId: room._id.toString(),
      name: room.name,
      slug: room.slug,
      roomCategory: room.roomCategory,
      maxAdults: room.maxAdults,
      maxChildren: room.maxChildren,
      maxOccupancy: room.maxOccupancy,
      basePricePaise: room.basePricePaise,
      currency: room.currency,
      pricingUnit: room.pricingUnit,
      dates: range.dateStrings.map((dateStr) => {
        const avail = inventoryLookup.get(`${room._id.toString()}:${dateStr}`) ?? 0;
        return {
          date: dateStr,
          isAvailable: avail > 0,
          availableUnits: avail,
        };
      }),
    }));

    return {
      propertyId,
      timezone: IST_TIMEZONE,
      startDate: range.startDateStr,
      endDate: range.endDateStr,
      rooms,
    };
  }
}

export const inventoryService = new InventoryService();
