import { Types, type ClientSession } from 'mongoose';
import {
  BOOKING_STATUSES,
  HOLD_STATUSES,
  PAYMENT_PROVIDERS,
  PAYMENT_RECONCILIATION_STATES,
  PAYMENT_STATUSES,
  PAYMENT_TRANSACTION_STATUSES,
  WEBHOOK_EVENT_STATUSES,
  type PaymentProvider,
  type PaymentReconciliationState,
  type PaymentTransactionStatus,
  type WebhookEventStatus,
} from '@keram/constants';
import { runInReplicaSetTransaction } from '../../shared/utils/transaction.util.js';
import { BookingModel } from '../bookings/booking.model.js';
import { InventoryHoldModel } from '../bookings/inventory-hold.model.js';
import type {
  IBookingDocument,
  IInventoryHoldDocument,
} from '../bookings/booking.types.js';
import { AccountModel, type IAccountDocument } from '../auth/account.model.js';
import { PaymentModel } from './payment.model.js';
import { PaymentWebhookEventModel } from './payment-webhook-event.model.js';
import { PaymentIdempotencyModel } from './payment-idempotency.model.js';
import type {
  IPaymentDocument,
  IPaymentIdempotencyDocument,
  IPaymentWebhookEventDocument,
} from './payment.types.js';

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 11000
  );
}

export class PaymentRepository {
  public async runTransaction<T>(
    operation: (session: ClientSession) => Promise<T>
  ): Promise<T> {
    return runInReplicaSetTransaction(operation);
  }

  public async findAccountById(
    accountId: string | Types.ObjectId,
    session?: ClientSession
  ): Promise<IAccountDocument | null> {
    return AccountModel.findById(accountId)
      .select('_id accountType status')
      .session(session ?? null)
      .lean<IAccountDocument>();
  }

  public async findBookingByIdAndTourist(
    bookingId: string | Types.ObjectId,
    touristAccountId: string | Types.ObjectId,
    session?: ClientSession
  ): Promise<IBookingDocument | null> {
    return BookingModel.findOne({
      _id: bookingId,
      touristAccountId,
    })
      .session(session ?? null)
      .lean<IBookingDocument>();
  }

  public async findBookingById(
    bookingId: string | Types.ObjectId,
    session?: ClientSession
  ): Promise<IBookingDocument | null> {
    return BookingModel.findById(bookingId)
      .session(session ?? null)
      .lean<IBookingDocument>();
  }

  public async findHoldById(
    holdId: string | Types.ObjectId,
    session?: ClientSession
  ): Promise<IInventoryHoldDocument | null> {
    return InventoryHoldModel.findById(holdId)
      .session(session ?? null)
      .lean<IInventoryHoldDocument>();
  }

  public async findPaymentById(
    paymentId: string | Types.ObjectId,
    session?: ClientSession
  ): Promise<IPaymentDocument | null> {
    return PaymentModel.findById(paymentId)
      .session(session ?? null)
      .lean<IPaymentDocument>();
  }

  public async findPaymentByIdAndTourist(
    paymentId: string | Types.ObjectId,
    touristAccountId: string | Types.ObjectId,
    session?: ClientSession
  ): Promise<IPaymentDocument | null> {
    return PaymentModel.findOne({
      _id: paymentId,
      touristAccountId,
    })
      .session(session ?? null)
      .lean<IPaymentDocument>();
  }

  public async findLatestPaymentByBookingAndTourist(
    bookingId: string | Types.ObjectId,
    touristAccountId: string | Types.ObjectId,
    session?: ClientSession
  ): Promise<IPaymentDocument | null> {
    return PaymentModel.findOne({
      bookingId,
      touristAccountId,
    })
      .sort({ createdAt: -1 })
      .session(session ?? null)
      .lean<IPaymentDocument>();
  }

  public async findPendingPaymentByBooking(
    bookingId: string | Types.ObjectId,
    session?: ClientSession
  ): Promise<IPaymentDocument | null> {
    return PaymentModel.findOne({
      bookingId,
      status: PAYMENT_TRANSACTION_STATUSES.PENDING,
      providerOrderId: { $ne: null },
    })
      .sort({ createdAt: -1 })
      .session(session ?? null)
      .lean<IPaymentDocument>();
  }

  public async findCapturedPaymentByBooking(
    bookingId: string | Types.ObjectId,
    session?: ClientSession
  ): Promise<IPaymentDocument | null> {
    return PaymentModel.findOne({
      bookingId,
      status: {
        $in: [
          PAYMENT_TRANSACTION_STATUSES.CAPTURED,
          PAYMENT_TRANSACTION_STATUSES.REFUND_PENDING,
          PAYMENT_TRANSACTION_STATUSES.REFUNDED,
        ],
      },
    })
      .session(session ?? null)
      .lean<IPaymentDocument>();
  }

  public async findPaymentByProviderOrderIdAndTourist(
    provider: PaymentProvider,
    providerOrderId: string,
    touristAccountId: string | Types.ObjectId,
    session?: ClientSession
  ): Promise<IPaymentDocument | null> {
    return PaymentModel.findOne({
      provider,
      providerOrderId,
      touristAccountId,
    })
      .session(session ?? null)
      .lean<IPaymentDocument>();
  }

  public async findPaymentByProviderIds(
    provider: PaymentProvider,
    providerOrderId?: string | null,
    providerPaymentId?: string | null,
    session?: ClientSession
  ): Promise<IPaymentDocument | null> {
    if (providerPaymentId) {
      const byPayment = await PaymentModel.findOne({
        provider,
        providerPaymentId,
      })
        .session(session ?? null)
        .lean<IPaymentDocument>();
      if (byPayment) return byPayment;
    }

    if (providerOrderId) {
      return PaymentModel.findOne({
        provider,
        providerOrderId,
      })
        .session(session ?? null)
        .lean<IPaymentDocument>();
    }

    return null;
  }

  public async createPayment(
    input: {
      paymentReference: string;
      bookingId: Types.ObjectId;
      holdId: Types.ObjectId;
      touristAccountId: Types.ObjectId;
      businessProfileId: Types.ObjectId;
      provider: PaymentProvider;
      amountPaise: number;
    },
    session?: ClientSession
  ): Promise<IPaymentDocument> {
    const [created] = await PaymentModel.create(
      [
        {
          paymentReference: input.paymentReference,
          bookingId: input.bookingId,
          holdId: input.holdId,
          touristAccountId: input.touristAccountId,
          businessProfileId: input.businessProfileId,
          provider: input.provider,
          providerOrderId: null,
          providerPaymentId: null,
          amountPaise: input.amountPaise,
          currency: 'INR',
          status: PAYMENT_TRANSACTION_STATUSES.CREATED,
          reconciliationState: PAYMENT_RECONCILIATION_STATES.NONE,
          requiresManualReconciliation: false,
          failureCode: null,
          failureDescription: null,
          paidAt: null,
        },
      ],
      { session }
    );
    return created.toObject();
  }

  public async markPaymentOrderCreated(
    paymentId: Types.ObjectId,
    providerOrderId: string,
    session?: ClientSession
  ): Promise<IPaymentDocument | null> {
    return PaymentModel.findOneAndUpdate(
      {
        _id: paymentId,
        status: PAYMENT_TRANSACTION_STATUSES.CREATED,
      },
      {
        $set: {
          status: PAYMENT_TRANSACTION_STATUSES.PENDING,
          providerOrderId,
        },
      },
      { new: true, session }
    ).lean<IPaymentDocument>();
  }

  public async markPaymentOrderCreationFailed(
    paymentId: Types.ObjectId,
    failureCode: string,
    failureDescription: string,
    session?: ClientSession
  ): Promise<IPaymentDocument | null> {
    return PaymentModel.findOneAndUpdate(
      {
        _id: paymentId,
        status: PAYMENT_TRANSACTION_STATUSES.CREATED,
      },
      {
        $set: {
          status: PAYMENT_TRANSACTION_STATUSES.FAILED,
          failureCode: failureCode.slice(0, 80),
          failureDescription: failureDescription.slice(0, 300),
        },
      },
      { new: true, session }
    ).lean<IPaymentDocument>();
  }

  public async transitionPaymentToAuthorized(
    paymentId: Types.ObjectId,
    providerPaymentId: string,
    session?: ClientSession
  ): Promise<IPaymentDocument | null> {
    return PaymentModel.findOneAndUpdate(
      {
        _id: paymentId,
        status: {
          $in: [
            PAYMENT_TRANSACTION_STATUSES.CREATED,
            PAYMENT_TRANSACTION_STATUSES.PENDING,
            PAYMENT_TRANSACTION_STATUSES.FAILED,
          ],
        },
      },
      {
        $set: {
          status: PAYMENT_TRANSACTION_STATUSES.AUTHORIZED,
          providerPaymentId,
          failureCode: null,
          failureDescription: null,
        },
      },
      { new: true, session }
    ).lean<IPaymentDocument>();
  }

  public async transitionPaymentToFailed(
    paymentId: Types.ObjectId,
    providerPaymentId: string | null,
    failureCode: string | null,
    failureDescription: string | null,
    session?: ClientSession
  ): Promise<IPaymentDocument | null> {
    const updateFields: Record<string, unknown> = {
      status: PAYMENT_TRANSACTION_STATUSES.FAILED,
      failureCode: failureCode ? failureCode.slice(0, 80) : null,
      failureDescription: failureDescription
        ? failureDescription.slice(0, 300)
        : null,
    };
    if (providerPaymentId) {
      updateFields.providerPaymentId = providerPaymentId;
    }

    return PaymentModel.findOneAndUpdate(
      {
        _id: paymentId,
        status: {
          $in: [
            PAYMENT_TRANSACTION_STATUSES.CREATED,
            PAYMENT_TRANSACTION_STATUSES.PENDING,
            PAYMENT_TRANSACTION_STATUSES.AUTHORIZED,
          ],
        },
      },
      { $set: updateFields },
      { new: true, session }
    ).lean<IPaymentDocument>();
  }

  public async transitionPaymentToCaptured(
    paymentId: Types.ObjectId,
    params: {
      providerPaymentId: string;
      paidAt: Date;
      reconciliationState: PaymentReconciliationState;
      requiresManualReconciliation: boolean;
    },
    session: ClientSession
  ): Promise<IPaymentDocument | null> {
    const allowedPreviousStatuses: PaymentTransactionStatus[] = [
      PAYMENT_TRANSACTION_STATUSES.CREATED,
      PAYMENT_TRANSACTION_STATUSES.PENDING,
      PAYMENT_TRANSACTION_STATUSES.AUTHORIZED,
      PAYMENT_TRANSACTION_STATUSES.FAILED,
    ];

    return PaymentModel.findOneAndUpdate(
      {
        _id: paymentId,
        status: { $in: allowedPreviousStatuses },
      },
      {
        $set: {
          status: PAYMENT_TRANSACTION_STATUSES.CAPTURED,
          providerPaymentId: params.providerPaymentId,
          paidAt: params.paidAt,
          reconciliationState: params.reconciliationState,
          requiresManualReconciliation: params.requiresManualReconciliation,
          failureCode: null,
          failureDescription: null,
        },
      },
      { new: true, session }
    ).lean<IPaymentDocument>();
  }

  public async transitionBookingToPaymentPending(
    bookingId: Types.ObjectId,
    session?: ClientSession
  ): Promise<IBookingDocument | null> {
    return BookingModel.findOneAndUpdate(
      {
        _id: bookingId,
        status: BOOKING_STATUSES.AWAITING_PAYMENT,
        paymentStatus: {
          $in: [PAYMENT_STATUSES.UNPAID, PAYMENT_STATUSES.FAILED],
        },
      },
      { $set: { paymentStatus: PAYMENT_STATUSES.PENDING } },
      { new: true, session }
    ).lean<IBookingDocument>();
  }

  public async transitionBookingToPaymentFailed(
    bookingId: Types.ObjectId,
    session?: ClientSession
  ): Promise<IBookingDocument | null> {
    return BookingModel.findOneAndUpdate(
      {
        _id: bookingId,
        status: BOOKING_STATUSES.AWAITING_PAYMENT,
        paymentStatus: {
          $in: [PAYMENT_STATUSES.UNPAID, PAYMENT_STATUSES.PENDING],
        },
      },
      { $set: { paymentStatus: PAYMENT_STATUSES.FAILED } },
      { new: true, session }
    ).lean<IBookingDocument>();
  }

  public async transitionBookingToConfirmed(
    bookingId: Types.ObjectId,
    session: ClientSession
  ): Promise<IBookingDocument | null> {
    return BookingModel.findOneAndUpdate(
      {
        _id: bookingId,
        status: BOOKING_STATUSES.AWAITING_PAYMENT,
      },
      {
        $set: {
          status: BOOKING_STATUSES.CONFIRMED,
          paymentStatus: PAYMENT_STATUSES.PAID,
        },
      },
      { new: true, session }
    ).lean<IBookingDocument>();
  }

  public async transitionBookingToReconciliationRequired(
    bookingId: Types.ObjectId,
    session: ClientSession
  ): Promise<IBookingDocument | null> {
    const existing = await BookingModel.findById(bookingId)
      .session(session)
      .lean<IBookingDocument>();
    if (!existing) return null;

    const nextStatus =
      existing.status === BOOKING_STATUSES.AWAITING_PAYMENT
        ? BOOKING_STATUSES.EXPIRED
        : existing.status;

    return BookingModel.findOneAndUpdate(
      {
        _id: bookingId,
        status: { $ne: BOOKING_STATUSES.CONFIRMED },
      },
      {
        $set: {
          status: nextStatus,
          paymentStatus: PAYMENT_STATUSES.RECONCILIATION_REQUIRED,
        },
      },
      { new: true, session }
    ).lean<IBookingDocument>();
  }

  public async transitionHoldToConsumedIfActiveUnexpired(
    holdId: Types.ObjectId,
    now: Date,
    session: ClientSession
  ): Promise<IInventoryHoldDocument | null> {
    return InventoryHoldModel.findOneAndUpdate(
      {
        _id: holdId,
        status: HOLD_STATUSES.ACTIVE,
        expiresAt: { $gt: now },
      },
      {
        $set: {
          status: HOLD_STATUSES.CONSUMED,
        },
      },
      { new: true, session }
    ).lean<IInventoryHoldDocument>();
  }

  public async claimWebhookEvent(input: {
    provider: PaymentProvider;
    providerEventId: string;
    eventType: string;
    payloadHash: string;
    providerOrderId: string | null;
    providerPaymentId: string | null;
  }): Promise<
    | { claimed: true; event: IPaymentWebhookEventDocument }
    | { claimed: false; event: IPaymentWebhookEventDocument }
  > {
    try {
      const [created] = await PaymentWebhookEventModel.create([
        {
          provider: input.provider,
          providerEventId: input.providerEventId,
          eventType: input.eventType,
          payloadHash: input.payloadHash,
          providerOrderId: input.providerOrderId,
          providerPaymentId: input.providerPaymentId,
          paymentId: null,
          processingStatus: WEBHOOK_EVENT_STATUSES.PROCESSING,
          reasonCode: null,
          receivedAt: new Date(),
          processedAt: null,
          failureCode: null,
        },
      ]);
      return { claimed: true, event: created.toObject() };
    } catch (err) {
      if (!isDuplicateKeyError(err)) {
        throw err;
      }

      const existing = await PaymentWebhookEventModel.findOne({
        provider: input.provider,
        providerEventId: input.providerEventId,
      }).lean<IPaymentWebhookEventDocument>();

      if (!existing) {
        throw err;
      }

      if (existing.processingStatus === WEBHOOK_EVENT_STATUSES.FAILED) {
        const retried = await PaymentWebhookEventModel.findOneAndUpdate(
          {
            _id: existing._id,
            processingStatus: WEBHOOK_EVENT_STATUSES.FAILED,
          },
          {
            $set: {
              processingStatus: WEBHOOK_EVENT_STATUSES.PROCESSING,
              failureCode: null,
              reasonCode: null,
              payloadHash: input.payloadHash,
            },
          },
          { new: true }
        ).lean<IPaymentWebhookEventDocument>();

        if (retried) {
          return { claimed: true, event: retried };
        }
      }

      return { claimed: false, event: existing };
    }
  }

  public async markWebhookEventResult(
    eventId: Types.ObjectId,
    input: {
      processingStatus: WebhookEventStatus;
      paymentId?: Types.ObjectId | null;
      providerOrderId?: string | null;
      providerPaymentId?: string | null;
      reasonCode?: string | null;
      failureCode?: string | null;
    }
  ): Promise<void> {
    await PaymentWebhookEventModel.updateOne(
      { _id: eventId },
      {
        $set: {
          processingStatus: input.processingStatus,
          paymentId: input.paymentId ?? null,
          ...(input.providerOrderId !== undefined
            ? { providerOrderId: input.providerOrderId }
            : {}),
          ...(input.providerPaymentId !== undefined
            ? { providerPaymentId: input.providerPaymentId }
            : {}),
          reasonCode: input.reasonCode ?? null,
          failureCode: input.failureCode ? input.failureCode.slice(0, 80) : null,
          processedAt:
            input.processingStatus === WEBHOOK_EVENT_STATUSES.PROCESSED ||
            input.processingStatus === WEBHOOK_EVENT_STATUSES.IGNORED
              ? new Date()
              : null,
        },
      }
    );
  }

  public async claimOrFindIdempotencyKey(input: {
    touristAccountId: string;
    bookingId: string;
    idempotencyKey: string;
    requestHash: string;
    expiresAt: Date;
  }): Promise<{
    isExisting: boolean;
    record: IPaymentIdempotencyDocument;
  }> {
    const filter = {
      touristAccountId: new Types.ObjectId(input.touristAccountId),
      bookingId: new Types.ObjectId(input.bookingId),
      idempotencyKey: input.idempotencyKey,
    };

    try {
      const [created] = await PaymentIdempotencyModel.create([
        {
          ...filter,
          requestHash: input.requestHash,
          paymentId: null,
          providerOrderId: null,
          responseStatusCode: null,
          responsePayload: null,
          expiresAt: input.expiresAt,
        },
      ]);
      return { isExisting: false, record: created.toObject() };
    } catch (err) {
      if (!isDuplicateKeyError(err)) {
        throw err;
      }
      const existing = await PaymentIdempotencyModel.findOne(filter).lean<
        IPaymentIdempotencyDocument
      >();
      if (!existing) {
        throw err;
      }
      return { isExisting: true, record: existing };
    }
  }

  public async completeIdempotencyRecord(
    idempotencyRecordId: Types.ObjectId,
    input: {
      paymentId: Types.ObjectId;
      providerOrderId: string;
      responseStatusCode: number;
      responsePayload: Record<string, unknown>;
    }
  ): Promise<void> {
    await PaymentIdempotencyModel.updateOne(
      { _id: idempotencyRecordId },
      {
        $set: {
          paymentId: input.paymentId,
          providerOrderId: input.providerOrderId,
          responseStatusCode: input.responseStatusCode,
          responsePayload: input.responsePayload,
        },
      }
    );
  }

  public async deleteIdempotencyRecord(
    idempotencyRecordId: Types.ObjectId
  ): Promise<void> {
    await PaymentIdempotencyModel.deleteOne({ _id: idempotencyRecordId });
  }
}

export const paymentRepository = new PaymentRepository();

export const DEFAULT_WEBHOOK_PROVIDER = PAYMENT_PROVIDERS.RAZORPAY;
