import type { Types } from 'mongoose';
import { BOOKING_STATUSES, HOLD_STATUSES } from '@keram/constants';
import {
  AuditLogService,
  auditLogService as defaultAuditService,
} from '../audit/audit-log.service.js';
import { TransactionUnavailableError } from '../../shared/utils/transaction.util.js';
import {
  bookingRepository as defaultBookingRepo,
  BookingRepository,
} from './booking.repository.js';
import type { HoldExpiryBatchResult } from './booking.types.js';

function isTransientMongoError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as {
    code?: number;
    errorLabels?: string[];
    hasErrorLabel?: (label: string) => boolean;
  };
  if (errObj.code === 112) return true; // WriteConflict
  if (typeof errObj.hasErrorLabel === 'function') {
    if (
      errObj.hasErrorLabel('TransientTransactionError') ||
      errObj.hasErrorLabel('UnknownTransactionCommitResult')
    ) {
      return true;
    }
  }
  if (Array.isArray(errObj.errorLabels)) {
    return (
      errObj.errorLabels.includes('TransientTransactionError') ||
      errObj.errorLabels.includes('UnknownTransactionCommitResult')
    );
  }
  return false;
}

async function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class HoldExpiryService {
  constructor(
    private readonly repository: BookingRepository = defaultBookingRepo,
    private readonly auditService: AuditLogService = defaultAuditService
  ) {}

  /**
   * Atomically expires and restores inventory for a single expired ACTIVE hold,
   * retrying safely up to 3 times on transient MongoDB transaction conflicts.
   */
  public async expireSingleHold(
    holdId: Types.ObjectId,
    now: Date = new Date()
  ): Promise<'EXPIRED' | 'SKIPPED'> {
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await this.repository.runTransaction(async (session) => {
          const activeHold = await this.repository.findActiveHoldById(holdId, now, session);
          if (!activeHold) {
            return 'SKIPPED';
          }

          const transitioned = await this.repository.transitionHoldStatusConditional(
            activeHold._id,
            [HOLD_STATUSES.ACTIVE],
            HOLD_STATUSES.EXPIRED,
            now,
            session,
            { expiresAt: { $lte: now } }
          );

          if (!transitioned) {
            return 'SKIPPED';
          }

          await this.repository.restoreStayInventory(
            transitioned.propertyId,
            transitioned.roomTypeId,
            transitioned.stayDates,
            transitioned.numberOfRooms,
            session
          );

          await this.repository.transitionBookingStatusConditional(
            transitioned.bookingId,
            BOOKING_STATUSES.AWAITING_PAYMENT,
            BOOKING_STATUSES.EXPIRED,
            session
          );

          await this.auditService.createLog(
            {
              adminAccountId: transitioned.touristAccountId,
              targetAccountId: transitioned.touristAccountId,
              targetEntity: 'INVENTORY_HOLD',
              targetId: transitioned._id,
              action: 'BOOKING_HOLD_EXPIRED',
              reason: `System expiry worker expired hold ${transitioned._id.toString()} and restored ${transitioned.numberOfRooms} room(s) across ${transitioned.stayDates.length} night(s)`,
              metadata: {
                bookingId: transitioned.bookingId.toString(),
                holdId: transitioned._id.toString(),
                propertyId: transitioned.propertyId.toString(),
                roomTypeId: transitioned.roomTypeId.toString(),
                numberOfRooms: transitioned.numberOfRooms,
                nightsRestored: transitioned.stayDates.length,
              },
            },
            session
          );

          return 'EXPIRED';
        });
      } catch (error: unknown) {
        if (error instanceof TransactionUnavailableError) {
          throw error;
        }
        if (isTransientMongoError(error) && attempt < maxAttempts) {
          await sleepMs(25 * attempt);
          continue;
        }
        throw error;
      }
    }
    return 'SKIPPED';
  }

  /**
   * Scans a bounded batch of expired ACTIVE holds and releases their inventory safely.
   */
  public async processExpiredHoldsBatch(
    options: { batchSize?: number; now?: Date } = {}
  ): Promise<HoldExpiryBatchResult> {
    const batchSize = Math.min(Math.max(options.batchSize ?? 50, 1), 100);
    const now = options.now ?? new Date();

    const candidateHoldIds = await this.repository.findExpiredActiveHoldIds(now, batchSize);
    let expiredCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    for (const holdId of candidateHoldIds) {
      try {
        const outcome = await this.expireSingleHold(holdId, now);
        if (outcome === 'EXPIRED') {
          expiredCount += 1;
        } else {
          skippedCount += 1;
        }
      } catch (error: unknown) {
        failedCount += 1;
        const message = error instanceof Error ? error.message : 'Unknown expiry error';
        console.error(
          `[HoldExpiryWorker] Failed to expire holdId=${holdId.toString()}: ${message}`
        );
      }
    }

    return {
      scannedCount: candidateHoldIds.length,
      expiredCount,
      skippedCount,
      failedCount,
    };
  }
}

export const holdExpiryService = new HoldExpiryService();
