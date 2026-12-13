import crypto from 'node:crypto';
import { Types } from 'mongoose';
import {
  ACCOUNT_STATUSES,
  ACCOUNT_TYPES,
  BOOKING_STATUSES,
  HOLD_STATUSES,
  IDEMPOTENCY_KEY_TTL_HOURS,
  MAX_BOOKING_ROOMS_PER_HOLD,
  PAYMENT_STATUSES,
  PROPERTY_STATUSES,
  ROOM_PRICING_UNITS,
  ROOM_TYPE_STATUSES,
  VERIFICATION_STATUSES,
  type RoomPricingUnit,
} from '@keram/constants';
import { config } from '../../config/env.config.js';
import {
  AuditLogService,
  auditLogService as defaultAuditService,
} from '../audit/audit-log.service.js';
import { OwnershipService } from '../../shared/utils/ownership.util.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from '../../shared/errors/index.js';
import {
  expandStayNightsRange,
  formatUtcDateOnly,
  getTodayInIST,
  parseUtcDateOnly,
} from '../rooms/room-date.util.js';
import {
  bookingRepository as defaultBookingRepo,
  BookingRepository,
  type BookingEligibilityContext,
} from './booking.repository.js';
import type {
  BookingSummaryDTO,
  CreateHoldInputDTO,
  HoldDetailDTO,
  HoldRequestMeta,
  HoldResponseDTO,
  IBookingDocument,
  IInventoryHoldDocument,
  IPriceSnapshot,
  ListTouristBookingsQueryDTO,
  PaginatedTouristBookingsDTO,
  TouristBookingDetailDTO,
  TouristBookingListItemDTO,
} from './booking.types.js';

const PROTECTED_HOLD_FIELDS = [
  'bookingId',
  'holdId',
  'bookingReference',
  'touristAccountId',
  'accountId',
  'businessProfileId',
  'status',
  'paymentStatus',
  'priceSnapshot',
  'basePricePaise',
  'subtotalPaise',
  'taxPaise',
  'grandTotalPaise',
  'expiresAt',
  'releasedAt',
  'nights',
];

function stableHashPayload(input: CreateHoldInputDTO): string {
  const canonical = JSON.stringify({
    propertyId: input.propertyId,
    roomTypeId: input.roomTypeId,
    checkInDate: input.checkInDate,
    checkOutDate: input.checkOutDate,
    numberOfRooms: input.numberOfRooms,
    adults: input.adults,
    children: input.children ?? 0,
    guestDetails: {
      primaryGuestName: input.guestDetails.primaryGuestName.trim(),
      contactEmail: input.guestDetails.contactEmail.trim().toLowerCase(),
      contactPhone: input.guestDetails.contactPhone.trim(),
      specialRequests: input.guestDetails.specialRequests?.trim() ?? null,
    },
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function generateBookingReference(): string {
  const datePart = getTodayInIST().replace(/-/g, '');
  const randomHex = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `KER-${datePart}-${randomHex}`;
}

/**
 * Pure modular integer-paise pricing calculation.
 * No authoritative tax/commission rule exists yet in Day 23 -> taxPaise = 0, taxApplied = false.
 */
export function calculatePriceSnapshot(params: {
  basePricePaise: number;
  pricingUnit: RoomPricingUnit;
  numberOfRooms: number;
  nights: number;
  totalGuests: number;
  quotedAt?: Date;
}): IPriceSnapshot {
  const {
    basePricePaise,
    pricingUnit,
    numberOfRooms,
    nights,
    totalGuests,
    quotedAt = new Date(),
  } = params;

  if (!Number.isInteger(basePricePaise) || basePricePaise < 0) {
    throw new UnprocessableEntityError('Room type pricing must be a non-negative integer paise value');
  }

  const unitMultiplier =
    pricingUnit === ROOM_PRICING_UNITS.PER_PERSON ? totalGuests : numberOfRooms;
  const subtotalPaise = basePricePaise * unitMultiplier * nights;

  if (!Number.isSafeInteger(subtotalPaise)) {
    throw new UnprocessableEntityError('Computed booking quote exceeds safe integer bounds');
  }

  return {
    currency: 'INR',
    basePricePaise,
    pricingUnit,
    numberOfRooms,
    nights,
    subtotalPaise,
    taxPaise: 0,
    taxApplied: false,
    grandTotalPaise: subtotalPaise,
    quotedAt,
  };
}

function toBookingSummaryDTO(doc: IBookingDocument): BookingSummaryDTO {
  return {
    id: doc._id.toString(),
    bookingReference: doc.bookingReference,
    touristAccountId: doc.touristAccountId.toString(),
    propertyId: doc.propertyId.toString(),
    roomTypeId: doc.roomTypeId.toString(),
    holdId: doc.holdId.toString(),
    checkInDate: formatUtcDateOnly(doc.checkInDate),
    checkOutDate: formatUtcDateOnly(doc.checkOutDate),
    numberOfRooms: doc.numberOfRooms,
    adults: doc.adults,
    children: doc.children,
    nights: doc.nights,
    status: doc.status,
    paymentStatus: doc.paymentStatus,
    priceSnapshot: {
      currency: doc.priceSnapshot.currency,
      basePricePaise: doc.priceSnapshot.basePricePaise,
      pricingUnit: doc.priceSnapshot.pricingUnit,
      numberOfRooms: doc.priceSnapshot.numberOfRooms,
      nights: doc.priceSnapshot.nights,
      subtotalPaise: doc.priceSnapshot.subtotalPaise,
      taxPaise: doc.priceSnapshot.taxPaise,
      taxApplied: doc.priceSnapshot.taxApplied,
      grandTotalPaise: doc.priceSnapshot.grandTotalPaise,
      quotedAt: doc.priceSnapshot.quotedAt,
    },
    guestDetails: {
      primaryGuestName: doc.guestDetails.primaryGuestName,
      contactEmail: doc.guestDetails.contactEmail,
      contactPhone: doc.guestDetails.contactPhone,
      specialRequests: doc.guestDetails.specialRequests ?? null,
    },
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function toHoldDetailDTO(doc: IInventoryHoldDocument): HoldDetailDTO {
  return {
    id: doc._id.toString(),
    bookingId: doc.bookingId.toString(),
    touristAccountId: doc.touristAccountId.toString(),
    propertyId: doc.propertyId.toString(),
    roomTypeId: doc.roomTypeId.toString(),
    checkInDate: formatUtcDateOnly(doc.checkInDate),
    checkOutDate: formatUtcDateOnly(doc.checkOutDate),
    numberOfRooms: doc.numberOfRooms,
    status: doc.status,
    expiresAt: doc.expiresAt,
    releasedAt: doc.releasedAt ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

async function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class BookingService {
  constructor(
    private readonly repository: BookingRepository = defaultBookingRepo,
    private readonly auditService: AuditLogService = defaultAuditService,
    private readonly holdTtlSeconds: number = config.bookingHoldTtlSeconds
  ) {}

  private assertEligibility(
    ctx: BookingEligibilityContext,
    dto: CreateHoldInputDTO
  ): asserts ctx is {
    touristAccount: NonNullable<BookingEligibilityContext['touristAccount']>;
    property: NonNullable<BookingEligibilityContext['property']>;
    businessProfile: NonNullable<BookingEligibilityContext['businessProfile']>;
    businessOwnerAccount: NonNullable<BookingEligibilityContext['businessOwnerAccount']>;
    roomType: NonNullable<BookingEligibilityContext['roomType']>;
  } {
    if (!ctx.touristAccount) {
      throw new ForbiddenError('Authenticated tourist account not found');
    }
    if (ctx.touristAccount.accountType !== ACCOUNT_TYPES.TOURIST) {
      throw new ForbiddenError('Booking holds are restricted to TOURIST accounts');
    }
    if (ctx.touristAccount.status !== ACCOUNT_STATUSES.ACTIVE) {
      throw new ForbiddenError(`Account is ${ctx.touristAccount.status.toLowerCase()}`);
    }

    if (!ctx.property || ctx.property.deletedAt !== null) {
      throw new NotFoundError('Property not found');
    }
    if (ctx.property.status !== PROPERTY_STATUSES.PUBLISHED) {
      throw new UnprocessableEntityError('Bookings are allowed only for published properties');
    }

    if (
      !ctx.businessProfile ||
      ctx.businessProfile.verificationStatus !== VERIFICATION_STATUSES.VERIFIED
    ) {
      throw new UnprocessableEntityError('Property business is not verified to accept bookings');
    }

    if (
      !ctx.businessOwnerAccount ||
      ctx.businessOwnerAccount.status !== ACCOUNT_STATUSES.ACTIVE
    ) {
      throw new UnprocessableEntityError('Property owner account is inactive or suspended');
    }

    if (!ctx.roomType || ctx.roomType.deletedAt !== null) {
      throw new NotFoundError('Room type not found');
    }
    if (ctx.roomType.propertyId.toString() !== ctx.property._id.toString()) {
      throw new UnprocessableEntityError('Requested room type does not belong to the specified property');
    }
    if (ctx.roomType.status !== ROOM_TYPE_STATUSES.ACTIVE) {
      throw new UnprocessableEntityError('Requested room type is not currently active');
    }

    if (
      !Number.isInteger(dto.numberOfRooms) ||
      dto.numberOfRooms < 1 ||
      dto.numberOfRooms > MAX_BOOKING_ROOMS_PER_HOLD
    ) {
      throw new ValidationError(
        `numberOfRooms must be an integer between 1 and ${MAX_BOOKING_ROOMS_PER_HOLD}`,
        [{ field: 'numberOfRooms', message: 'Invalid numberOfRooms' }]
      );
    }

    if (!Number.isInteger(dto.adults) || dto.adults < 1 || !Number.isInteger(dto.children) || dto.children < 0) {
      throw new ValidationError('Invalid guest count specified', [
        { field: 'adults', message: 'Adults must be >= 1 and children >= 0' },
      ]);
    }

    const maxAdultsAllowed = ctx.roomType.maxAdults * dto.numberOfRooms;
    const maxChildrenAllowed = ctx.roomType.maxChildren * dto.numberOfRooms;
    const maxTotalAllowed = ctx.roomType.maxOccupancy * dto.numberOfRooms;

    if (dto.adults > maxAdultsAllowed) {
      throw new UnprocessableEntityError(
        `Requested ${dto.adults} adults exceeds room capacity (${ctx.roomType.maxAdults} per room × ${dto.numberOfRooms} rooms = ${maxAdultsAllowed})`
      );
    }
    if (dto.children > maxChildrenAllowed) {
      throw new UnprocessableEntityError(
        `Requested ${dto.children} children exceeds room capacity (${ctx.roomType.maxChildren} per room × ${dto.numberOfRooms} rooms = ${maxChildrenAllowed})`
      );
    }
    if (dto.adults + dto.children > maxTotalAllowed) {
      throw new UnprocessableEntityError(
        `Total party size (${dto.adults + dto.children}) exceeds maximum occupancy (${ctx.roomType.maxOccupancy} per room × ${dto.numberOfRooms} rooms = ${maxTotalAllowed})`
      );
    }
  }

  public async createHold(
    touristAccountId: string,
    idempotencyKey: string,
    rawDto: CreateHoldInputDTO,
    meta: HoldRequestMeta = {}
  ): Promise<{ response: HoldResponseDTO; isReplay: boolean }> {
    const trimmedKey = idempotencyKey.trim();
    if (trimmedKey.length < 8 || trimmedKey.length > 128) {
      throw new ValidationError('Idempotency-Key header must be between 8 and 128 characters', [
        { field: 'Idempotency-Key', message: 'Invalid idempotency key' },
      ]);
    }

    const dto = OwnershipService.sanitizeOwnershipFields(
      rawDto as unknown as Record<string, unknown>,
      PROTECTED_HOLD_FIELDS
    ) as unknown as CreateHoldInputDTO;

    // Step 1: Validate date range first (pure, side-effect free)
    const stay = expandStayNightsRange(dto.checkInDate, dto.checkOutDate);
    const requestHash = stableHashPayload(dto);
    const idemExpiresAt = new Date(Date.now() + IDEMPOTENCY_KEY_TTL_HOURS * 60 * 60 * 1000);

    // Step 2: Acquire idempotency lock persisted in MongoDB
    const lock = await this.repository.tryAcquireIdempotencyLock(
      touristAccountId,
      trimmedKey,
      requestHash,
      idemExpiresAt
    );

    if (!lock.acquired) {
      // Existing record for (touristAccountId, idempotencyKey): check hash & completion (up to ~1.5s under heavy tx contention)
      for (let attempt = 0; attempt < 25; attempt++) {
        const existing = await this.repository.findIdempotencyRecord(touristAccountId, trimmedKey);
        if (!existing) {
          // Concurrent in-flight request rolled back and released its lock cleanly
          break;
        }
        if (existing.requestHash !== requestHash) {
          throw new ConflictError(
            'Idempotency-Key has already been used with a different booking payload',
            'IDEMPOTENCY_KEY_CONFLICT'
          );
        }
        if (existing.status === 'COMPLETED' && existing.responseSnapshot) {
          return { response: existing.responseSnapshot, isReplay: true };
        }
        await sleepMs(60);
      }

      const finalCheck = await this.repository.findIdempotencyRecord(touristAccountId, trimmedKey);
      if (finalCheck) {
        if (finalCheck.requestHash !== requestHash) {
          throw new ConflictError(
            'Idempotency-Key has already been used with a different booking payload',
            'IDEMPOTENCY_KEY_CONFLICT'
          );
        }
        if (finalCheck.status === 'COMPLETED' && finalCheck.responseSnapshot) {
          return { response: finalCheck.responseSnapshot, isReplay: true };
        }
        throw new ConflictError(
          'A booking hold request with this Idempotency-Key is currently in progress',
          'IDEMPOTENCY_REQUEST_IN_PROGRESS'
        );
      }

      // Re-acquire lock after concurrent failed request freed it
      const retryLock = await this.repository.tryAcquireIdempotencyLock(
        touristAccountId,
        trimmedKey,
        requestHash,
        idemExpiresAt
      );
      if (!retryLock.acquired) {
        throw new ConflictError(
          'Concurrent booking hold request is in progress for this Idempotency-Key',
          'IDEMPOTENCY_REQUEST_IN_PROGRESS'
        );
      }
    }

    try {
      const response = await this.repository.runTransaction(async (session) => {
        // Revalidate eligibility inside replica-set transaction
        const ctx = await this.repository.loadBookingContext(
          touristAccountId,
          dto.propertyId,
          dto.roomTypeId,
          session
        );
        this.assertEligibility(ctx, dto);

        const now = new Date();
        const priceSnapshot = calculatePriceSnapshot({
          basePricePaise: ctx.roomType.basePricePaise,
          pricingUnit: ctx.roomType.pricingUnit,
          numberOfRooms: dto.numberOfRooms,
          nights: stay.nights,
          totalGuests: dto.adults + dto.children,
          quotedAt: now,
        });

        // Atomically decrement availableUnits across all nights in stay
        await this.repository.decrementStayInventory(
          ctx.property._id,
          ctx.roomType._id,
          stay.nightDates,
          dto.numberOfRooms,
          session
        );

        const bookingId = new Types.ObjectId();
        const holdId = new Types.ObjectId();
        const expiresAt = new Date(now.getTime() + this.holdTtlSeconds * 1000);

        const booking = await this.repository.createBooking(
          {
            _id: bookingId,
            bookingReference: generateBookingReference(),
            touristAccountId: ctx.touristAccount._id,
            propertyId: ctx.property._id,
            roomTypeId: ctx.roomType._id,
            businessProfileId: ctx.businessProfile._id,
            checkInDate: stay.checkInDate,
            checkOutDate: stay.checkOutDate,
            numberOfRooms: dto.numberOfRooms,
            adults: dto.adults,
            children: dto.children,
            nights: stay.nights,
            status: BOOKING_STATUSES.AWAITING_PAYMENT,
            paymentStatus: PAYMENT_STATUSES.UNPAID,
            holdId,
            priceSnapshot,
            guestDetails: {
              primaryGuestName: dto.guestDetails.primaryGuestName.trim(),
              contactEmail: dto.guestDetails.contactEmail.trim().toLowerCase(),
              contactPhone: dto.guestDetails.contactPhone.trim(),
              specialRequests: dto.guestDetails.specialRequests?.trim() ?? null,
            },
          },
          session
        );

        const hold = await this.repository.createHold(
          {
            _id: holdId,
            bookingId: booking._id,
            touristAccountId: ctx.touristAccount._id,
            propertyId: ctx.property._id,
            roomTypeId: ctx.roomType._id,
            businessProfileId: ctx.businessProfile._id,
            checkInDate: stay.checkInDate,
            checkOutDate: stay.checkOutDate,
            stayDates: stay.nightDates,
            numberOfRooms: dto.numberOfRooms,
            status: HOLD_STATUSES.ACTIVE,
            expiresAt,
            releasedAt: null,
          },
          session
        );

        await this.auditService.createLog(
          {
            adminAccountId: touristAccountId,
            targetAccountId: ctx.businessOwnerAccount._id,
            targetEntity: 'INVENTORY_HOLD',
            targetId: hold._id,
            action: 'BOOKING_HOLD_CREATED',
            reason: `Created ${stay.nights}-night inventory hold (${booking.bookingReference}) for ${dto.numberOfRooms} room(s)`,
            metadata: {
              ipAddress: meta.ipAddress,
              userAgent: meta.userAgent,
              bookingId: booking._id.toString(),
              holdId: hold._id.toString(),
              propertyId: ctx.property._id.toString(),
              roomTypeId: ctx.roomType._id.toString(),
              nights: stay.nights,
              numberOfRooms: dto.numberOfRooms,
              grandTotalPaise: priceSnapshot.grandTotalPaise,
            },
          },
          session
        );

        const dtoResult: HoldResponseDTO = {
          hold: toHoldDetailDTO(hold),
          booking: toBookingSummaryDTO(booking),
        };

        await this.repository.completeIdempotencyRecord(
          touristAccountId,
          trimmedKey,
          booking._id,
          hold._id,
          201,
          dtoResult,
          session
        );

        return dtoResult;
      });

      return { response, isReplay: false };
    } catch (error) {
      await this.repository.releaseFailedIdempotencyLock(
        touristAccountId,
        trimmedKey,
        requestHash
      );
      throw error;
    }
  }

  public async getOwnHold(
    touristAccountId: string,
    holdId: string
  ): Promise<HoldResponseDTO> {
    const hold = await this.repository.findHoldByIdAndTourist(holdId, touristAccountId);
    if (!hold) {
      throw new NotFoundError('Inventory hold not found');
    }

    const booking = await this.repository.findBookingById(hold.bookingId);
    if (!booking) {
      throw new NotFoundError('Associated booking not found');
    }

    return {
      hold: toHoldDetailDTO(hold),
      booking: toBookingSummaryDTO(booking),
    };
  }

  public async releaseOwnHold(
    touristAccountId: string,
    holdId: string,
    meta: HoldRequestMeta = {}
  ): Promise<HoldResponseDTO> {
    const existing = await this.repository.findHoldByIdAndTourist(holdId, touristAccountId);
    if (!existing) {
      throw new NotFoundError('Inventory hold not found');
    }

    if (existing.status === HOLD_STATUSES.RELEASED) {
      const booking = await this.repository.findBookingById(existing.bookingId);
      if (!booking) throw new NotFoundError('Associated booking not found');
      return {
        hold: toHoldDetailDTO(existing),
        booking: toBookingSummaryDTO(booking),
      };
    }

    if (existing.status === HOLD_STATUSES.EXPIRED) {
      throw new ConflictError('Inventory hold has already expired', 'HOLD_ALREADY_EXPIRED');
    }

    if (existing.status === HOLD_STATUSES.CONSUMED) {
      throw new ConflictError('Consumed inventory hold cannot be released', 'HOLD_ALREADY_CONSUMED');
    }

    return this.repository.runTransaction(async (session) => {
      const now = new Date();
      const transitionedHold = await this.repository.transitionHoldStatusConditional(
        existing._id,
        [HOLD_STATUSES.ACTIVE],
        HOLD_STATUSES.RELEASED,
        now,
        session,
        { touristAccountId: new Types.ObjectId(touristAccountId) }
      );

      if (!transitionedHold) {
        // Concurrent release or expiry occurred; inspect current state cleanly
        const currentHold = await this.repository.findHoldByIdAndTourist(
          holdId,
          touristAccountId,
          session
        );
        if (!currentHold) {
          throw new NotFoundError('Inventory hold not found');
        }
        if (currentHold.status === HOLD_STATUSES.RELEASED) {
          const booking = await this.repository.findBookingById(currentHold.bookingId, session);
          if (!booking) throw new NotFoundError('Associated booking not found');
          return {
            hold: toHoldDetailDTO(currentHold),
            booking: toBookingSummaryDTO(booking),
          };
        }
        throw new ConflictError(
          `Hold cannot be released from status '${currentHold.status}'`,
          'HOLD_NOT_ACTIVE'
        );
      }

      await this.repository.restoreStayInventory(
        transitionedHold.propertyId,
        transitionedHold.roomTypeId,
        transitionedHold.stayDates,
        transitionedHold.numberOfRooms,
        session
      );

      const updatedBooking = await this.repository.transitionBookingStatusConditional(
        transitionedHold.bookingId,
        BOOKING_STATUSES.AWAITING_PAYMENT,
        BOOKING_STATUSES.RELEASED,
        session
      );

      const finalBooking =
        updatedBooking || (await this.repository.findBookingById(transitionedHold.bookingId, session));
      if (!finalBooking) {
        throw new NotFoundError('Associated booking not found');
      }

      await this.auditService.createLog(
        {
          adminAccountId: touristAccountId,
          targetAccountId: touristAccountId,
          targetEntity: 'INVENTORY_HOLD',
          targetId: transitionedHold._id,
          action: 'BOOKING_HOLD_RELEASED',
          reason: `Tourist released inventory hold (${finalBooking.bookingReference})`,
          metadata: {
            ipAddress: meta.ipAddress,
            userAgent: meta.userAgent,
            bookingId: finalBooking._id.toString(),
            holdId: transitionedHold._id.toString(),
            numberOfRooms: transitionedHold.numberOfRooms,
            nightsRestored: transitionedHold.stayDates.length,
          },
        },
        session
      );

      return {
        hold: toHoldDetailDTO(transitionedHold),
        booking: toBookingSummaryDTO(finalBooking),
      };
    });
  }

  public async listOwnBookings(
    touristAccountId: string,
    query: ListTouristBookingsQueryDTO
  ): Promise<PaginatedTouristBookingsDTO> {
    const account = await this.repository.findTouristAccountById(touristAccountId);
    if (!account) {
      throw new ForbiddenError('Authenticated tourist account not found');
    }
    if (account.accountType !== ACCOUNT_TYPES.TOURIST) {
      throw new ForbiddenError('Only TOURIST accounts can view booking history');
    }
    if (account.status !== ACCOUNT_STATUSES.ACTIVE) {
      throw new ForbiddenError(`Account is ${account.status.toLowerCase()}`);
    }

    const todayIstUtc = parseUtcDateOnly(getTodayInIST());
    const { bookings, total, propertiesById, roomTypesById } =
      await this.repository.findBookingsByTouristPaginated(
        touristAccountId,
        query,
        todayIstUtc
      );

    const items: TouristBookingListItemDTO[] = bookings.map((b) => {
      const prop = propertiesById.get(b.propertyId.toString());
      const room = roomTypesById.get(b.roomTypeId.toString());
      return {
        ...toBookingSummaryDTO(b),
        holdId: b.holdId.toString(),
        property: prop
          ? {
              id: prop._id.toString(),
              name: prop.name,
              slug: prop.slug,
              district: prop.district,
              city: prop.city,
            }
          : null,
        roomType: room
          ? {
              id: room._id.toString(),
              name: room.name,
              slug: room.slug,
              roomCategory: room.roomCategory,
            }
          : null,
      };
    });

    const totalPages = Math.max(1, Math.ceil(total / query.limit));
    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
        hasNextPage: query.page < totalPages,
        hasPrevPage: query.page > 1,
      },
    };
  }

  public async getOwnBooking(
    touristAccountId: string,
    bookingId: string
  ): Promise<TouristBookingDetailDTO> {
    const account = await this.repository.findTouristAccountById(touristAccountId);
    if (!account) {
      throw new ForbiddenError('Authenticated tourist account not found');
    }
    if (account.accountType !== ACCOUNT_TYPES.TOURIST) {
      throw new ForbiddenError('Only TOURIST accounts can view booking details');
    }
    if (account.status !== ACCOUNT_STATUSES.ACTIVE) {
      throw new ForbiddenError(`Account is ${account.status.toLowerCase()}`);
    }

    const detail = await this.repository.findBookingDetailForTourist(
      bookingId,
      touristAccountId
    );
    if (!detail) {
      throw new NotFoundError('Booking not found');
    }

    return {
      ...toBookingSummaryDTO(detail.booking),
      holdId: detail.booking.holdId.toString(),
      property: detail.property
        ? {
            id: detail.property._id.toString(),
            name: detail.property.name,
            slug: detail.property.slug,
            district: detail.property.district,
            city: detail.property.city,
          }
        : null,
      roomType: detail.roomType
        ? {
            id: detail.roomType._id.toString(),
            name: detail.roomType.name,
            slug: detail.roomType.slug,
            roomCategory: detail.roomType.roomCategory,
          }
        : null,
      hold: detail.hold
        ? {
            id: detail.hold._id.toString(),
            status: detail.hold.status,
            expiresAt: detail.hold.expiresAt,
            releasedAt: detail.hold.releasedAt ?? null,
          }
        : null,
      latestPayment: detail.latestPayment
        ? {
            id: detail.latestPayment._id.toString(),
            paymentReference: detail.latestPayment.paymentReference,
            status: detail.latestPayment.status,
            providerOrderId: detail.latestPayment.providerOrderId ?? null,
            providerPaymentId: detail.latestPayment.providerPaymentId ?? null,
            reconciliationState: detail.latestPayment.reconciliationState,
            requiresManualReconciliation:
              detail.latestPayment.requiresManualReconciliation,
            paidAt: detail.latestPayment.paidAt ?? null,
          }
        : null,
    };
  }
}

export const bookingService = new BookingService();
