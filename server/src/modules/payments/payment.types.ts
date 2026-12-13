import type { Types } from 'mongoose';
import type {
  BookingStatus,
  HoldStatus,
  PaymentProvider,
  PaymentReconciliationState,
  PaymentStatus,
  PaymentTransactionStatus,
  WebhookEventStatus,
} from '@keram/constants';

export interface IPaymentDocument {
  _id: Types.ObjectId;
  paymentReference: string;
  bookingId: Types.ObjectId;
  holdId: Types.ObjectId;
  touristAccountId: Types.ObjectId;
  businessProfileId: Types.ObjectId;
  provider: PaymentProvider;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  amountPaise: number;
  currency: 'INR';
  status: PaymentTransactionStatus;
  reconciliationState: PaymentReconciliationState;
  requiresManualReconciliation: boolean;
  failureCode: string | null;
  failureDescription: string | null;
  paidAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface IPaymentWebhookEventDocument {
  _id: Types.ObjectId;
  provider: PaymentProvider;
  providerEventId: string;
  eventType: string;
  paymentId: Types.ObjectId | null;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  payloadHash: string;
  processingStatus: WebhookEventStatus;
  reasonCode: string | null;
  receivedAt: Date;
  processedAt: Date | null;
  failureCode: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface IPaymentIdempotencyDocument {
  _id: Types.ObjectId;
  touristAccountId: Types.ObjectId;
  bookingId: Types.ObjectId;
  idempotencyKey: string;
  requestHash: string;
  paymentId: Types.ObjectId | null;
  providerOrderId: string | null;
  responseStatusCode: number | null;
  responsePayload: Record<string, unknown> | null;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaymentDTO {
  id: string;
  paymentReference: string;
  bookingId: string;
  holdId: string;
  provider: PaymentProvider;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  amountPaise: number;
  currency: 'INR';
  status: PaymentTransactionStatus;
  reconciliationState: PaymentReconciliationState;
  requiresManualReconciliation: boolean;
  failureCode: string | null;
  failureDescription: string | null;
  paidAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CheckoutPublicParamsDTO {
  provider: PaymentProvider;
  keyId: string;
  orderId: string;
  amountPaise: number;
  currency: 'INR';
  bookingReference: string;
}

export interface PaymentInitiationDTO {
  payment: PaymentDTO;
  checkout: CheckoutPublicParamsDTO;
  bookingStatus: BookingStatus;
  bookingPaymentStatus: PaymentStatus;
}

export interface PaymentVerificationResultDTO {
  payment: PaymentDTO;
  bookingStatus: BookingStatus;
  bookingPaymentStatus: PaymentStatus;
  holdStatus: HoldStatus;
  confirmed: boolean;
  requiresManualReconciliation: boolean;
}

export interface WebhookProcessingResultDTO {
  processed: boolean;
  duplicate: boolean;
  ignored: boolean;
  status: WebhookEventStatus;
  reasonCode: string | null;
  eventId: string;
  eventType: string;
  paymentId: string | null;
  bookingId: string | null;
}

export interface InitiatePaymentInputDTO {
  notes?: Record<string, string>;
}

export interface VerifyRazorpayPaymentInputDTO {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface PaymentRequestMeta {
  ipAddress?: string;
  userAgent?: string;
  path?: string;
  method?: string;
}
