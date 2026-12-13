import type { PaymentProvider } from '@keram/constants';

export interface CreateProviderOrderInput {
  amountPaise: number;
  currency: 'INR';
  receipt: string;
  notes?: Record<string, string>;
}

export interface NormalizedProviderOrder {
  provider: PaymentProvider;
  providerOrderId: string;
  amountPaise: number;
  currency: 'INR';
  status: string;
  receipt: string | null;
}

export interface VerifyPaymentSignatureInput {
  orderId: string;
  paymentId: string;
  signature: string;
}

export type NormalizedProviderPaymentStatus =
  | 'created'
  | 'authorized'
  | 'captured'
  | 'refunded'
  | 'failed';

export interface NormalizedProviderPayment {
  provider: PaymentProvider;
  providerPaymentId: string;
  providerOrderId: string | null;
  amountPaise: number;
  currency: string;
  status: NormalizedProviderPaymentStatus;
  captured: boolean;
  errorCode: string | null;
  errorDescription: string | null;
}

export interface IPaymentProvider {
  readonly provider: PaymentProvider;
  getPublicCheckoutKey(): string;
  createOrder(input: CreateProviderOrderInput): Promise<NormalizedProviderOrder>;
  verifyPaymentSignature(input: VerifyPaymentSignatureInput): boolean;
  verifyWebhookSignature(rawBody: Buffer | string, signature: string): boolean;
  fetchPayment(providerPaymentId: string): Promise<NormalizedProviderPayment>;
}
