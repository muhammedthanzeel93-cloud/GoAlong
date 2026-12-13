import crypto from 'node:crypto';
import { HTTP_STATUS, PAYMENT_PROVIDERS } from '@keram/constants';
import { config } from '../../../config/env.config.js';
import { AppError } from '../../../shared/errors/index.js';
import type {
  CreateProviderOrderInput,
  IPaymentProvider,
  NormalizedProviderOrder,
  NormalizedProviderPayment,
  NormalizedProviderPaymentStatus,
  VerifyPaymentSignatureInput,
} from './payment-provider.interface.js';

export interface RazorpayProviderConfig {
  keyId?: string;
  keySecret?: string;
  webhookSecret?: string;
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

interface RazorpayOrderApiResponse {
  id?: unknown;
  amount?: unknown;
  currency?: unknown;
  status?: unknown;
  receipt?: unknown;
}

interface RazorpayPaymentApiResponse {
  id?: unknown;
  order_id?: unknown;
  amount?: unknown;
  currency?: unknown;
  status?: unknown;
  captured?: unknown;
  error_code?: unknown;
  error_description?: unknown;
}

const HEX_SHA256_REGEX = /^[a-f0-9]{64}$/i;
const SAFE_PROVIDER_PAYMENT_ID_REGEX = /^[A-Za-z0-9_.-]{6,64}$/;

function normalizeProviderPaymentStatus(
  status: unknown
): NormalizedProviderPaymentStatus {
  switch (status) {
    case 'created':
    case 'authorized':
    case 'captured':
    case 'refunded':
    case 'failed':
      return status;
    default:
      throw new AppError(
        'Unexpected payment status received from payment provider',
        HTTP_STATUS.BAD_GATEWAY,
        'PAYMENT_PROVIDER_INVALID_RESPONSE'
      );
  }
}

export class RazorpayPaymentProvider implements IPaymentProvider {
  public readonly provider = PAYMENT_PROVIDERS.RAZORPAY;
  private readonly overrideConfig?: RazorpayProviderConfig;

  constructor(overrideConfig?: RazorpayProviderConfig) {
    this.overrideConfig = overrideConfig;
  }

  private getKeyId(): string | undefined {
    return this.overrideConfig?.keyId ?? config.razorpay.keyId;
  }

  private getKeySecret(): string | undefined {
    return this.overrideConfig?.keySecret ?? config.razorpay.keySecret;
  }

  private getWebhookSecret(): string | undefined {
    return this.overrideConfig?.webhookSecret ?? config.razorpay.webhookSecret;
  }

  private getBaseUrl(): string {
    const raw = this.overrideConfig?.baseUrl ?? config.razorpay.baseUrl;
    return raw.replace(/\/+$/, '');
  }

  private getFetchFn(): typeof fetch {
    return this.overrideConfig?.fetchFn ?? globalThis.fetch;
  }

  private requireCredentials(): { keyId: string; keySecret: string } {
    const keyId = this.getKeyId();
    const keySecret = this.getKeySecret();
    if (!keyId || !keySecret) {
      throw new AppError(
        'Razorpay sandbox credentials are not configured on the server',
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        'PAYMENT_PROVIDER_UNCONFIGURED'
      );
    }
    return { keyId, keySecret };
  }

  private buildBasicAuthHeader(keyId: string, keySecret: string): string {
    const encoded = Buffer.from(`${keyId}:${keySecret}`, 'utf8').toString('base64');
    return `Basic ${encoded}`;
  }

  public getPublicCheckoutKey(): string {
    const keyId = this.getKeyId();
    if (!keyId) {
      throw new AppError(
        'Razorpay checkout key ID is not configured on the server',
        HTTP_STATUS.SERVICE_UNAVAILABLE,
        'PAYMENT_PROVIDER_UNCONFIGURED'
      );
    }
    return keyId;
  }

  public async createOrder(
    input: CreateProviderOrderInput
  ): Promise<NormalizedProviderOrder> {
    const { keyId, keySecret } = this.requireCredentials();
    const fetchFn = this.getFetchFn();
    const url = `${this.getBaseUrl()}/orders`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10_000);

    let response: Response;
    try {
      response = await fetchFn(url, {
        method: 'POST',
        headers: {
          Authorization: this.buildBasicAuthHeader(keyId, keySecret),
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          amount: input.amountPaise,
          currency: input.currency,
          receipt: input.receipt,
          notes: input.notes ?? {},
        }),
        signal: controller.signal,
      });
    } catch {
      throw new AppError(
        'Unable to reach payment provider to create order',
        HTTP_STATUS.BAD_GATEWAY,
        'PAYMENT_PROVIDER_UNAVAILABLE'
      );
    } finally {
      clearTimeout(timeoutId);
    }

    if (!response.ok) {
      throw new AppError(
        `Payment provider order creation failed with status ${response.status}`,
        HTTP_STATUS.BAD_GATEWAY,
        'PAYMENT_PROVIDER_ORDER_FAILED'
      );
    }

    let payload: RazorpayOrderApiResponse;
    try {
      payload = (await response.json()) as RazorpayOrderApiResponse;
    } catch {
      throw new AppError(
        'Invalid JSON received from payment provider',
        HTTP_STATUS.BAD_GATEWAY,
        'PAYMENT_PROVIDER_INVALID_RESPONSE'
      );
    }

    if (
      typeof payload.id !== 'string' ||
      payload.id.trim().length === 0 ||
      payload.amount !== input.amountPaise ||
      payload.currency !== input.currency
    ) {
      throw new AppError(
        'Payment provider returned mismatched or invalid order payload',
        HTTP_STATUS.BAD_GATEWAY,
        'PAYMENT_PROVIDER_INVALID_RESPONSE'
      );
    }

    return {
      provider: PAYMENT_PROVIDERS.RAZORPAY,
      providerOrderId: payload.id,
      amountPaise: payload.amount,
      currency: 'INR',
      status: typeof payload.status === 'string' ? payload.status : 'created',
      receipt: typeof payload.receipt === 'string' ? payload.receipt : null,
    };
  }

  public verifyPaymentSignature(input: VerifyPaymentSignatureInput): boolean {
    const keySecret = this.getKeySecret();
    if (!keySecret) {
      return false;
    }
    if (!input.orderId || !input.paymentId || !HEX_SHA256_REGEX.test(input.signature)) {
      return false;
    }

    const expectedDigest = crypto
      .createHmac('sha256', keySecret)
      .update(`${input.orderId}|${input.paymentId}`, 'utf8')
      .digest();
    const providedDigest = Buffer.from(input.signature.toLowerCase(), 'hex');

    if (expectedDigest.length !== providedDigest.length) {
      return false;
    }
    return crypto.timingSafeEqual(expectedDigest, providedDigest);
  }

  public verifyWebhookSignature(
    rawBody: Buffer | string,
    signature: string
  ): boolean {
    const webhookSecret = this.getWebhookSecret();
    if (!webhookSecret) {
      return false;
    }
    if (!signature || !HEX_SHA256_REGEX.test(signature.trim())) {
      return false;
    }

    const hmac = crypto.createHmac('sha256', webhookSecret);
    if (Buffer.isBuffer(rawBody)) {
      hmac.update(rawBody);
    } else {
      hmac.update(rawBody, 'utf8');
    }
    const expectedDigest = hmac.digest();
    const providedDigest = Buffer.from(signature.trim().toLowerCase(), 'hex');

    if (expectedDigest.length !== providedDigest.length) {
      return false;
    }
    return crypto.timingSafeEqual(expectedDigest, providedDigest);
  }

  public async fetchPayment(
    providerPaymentId: string
  ): Promise<NormalizedProviderPayment> {
    if (!SAFE_PROVIDER_PAYMENT_ID_REGEX.test(providerPaymentId)) {
      throw new AppError(
        'Invalid provider payment identifier format',
        HTTP_STATUS.BAD_REQUEST,
        'INVALID_PROVIDER_PAYMENT_ID'
      );
    }

    const { keyId, keySecret } = this.requireCredentials();
    const fetchFn = this.getFetchFn();
    const url = `${this.getBaseUrl()}/payments/${encodeURIComponent(providerPaymentId)}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10_000);

    let response: Response;
    try {
      response = await fetchFn(url, {
        method: 'GET',
        headers: {
          Authorization: this.buildBasicAuthHeader(keyId, keySecret),
          Accept: 'application/json',
        },
        signal: controller.signal,
      });
    } catch {
      throw new AppError(
        'Unable to reach payment provider to verify payment',
        HTTP_STATUS.BAD_GATEWAY,
        'PAYMENT_PROVIDER_UNAVAILABLE'
      );
    } finally {
      clearTimeout(timeoutId);
    }

    if (!response.ok) {
      throw new AppError(
        `Payment provider lookup failed with status ${response.status}`,
        HTTP_STATUS.BAD_GATEWAY,
        'PAYMENT_PROVIDER_LOOKUP_FAILED'
      );
    }

    let payload: RazorpayPaymentApiResponse;
    try {
      payload = (await response.json()) as RazorpayPaymentApiResponse;
    } catch {
      throw new AppError(
        'Invalid JSON received from payment provider',
        HTTP_STATUS.BAD_GATEWAY,
        'PAYMENT_PROVIDER_INVALID_RESPONSE'
      );
    }

    if (
      typeof payload.id !== 'string' ||
      typeof payload.amount !== 'number' ||
      !Number.isInteger(payload.amount) ||
      typeof payload.currency !== 'string'
    ) {
      throw new AppError(
        'Payment provider returned invalid payment verification payload',
        HTTP_STATUS.BAD_GATEWAY,
        'PAYMENT_PROVIDER_INVALID_RESPONSE'
      );
    }

    return {
      provider: PAYMENT_PROVIDERS.RAZORPAY,
      providerPaymentId: payload.id,
      providerOrderId:
        typeof payload.order_id === 'string' ? payload.order_id : null,
      amountPaise: payload.amount,
      currency: payload.currency,
      status: normalizeProviderPaymentStatus(payload.status),
      captured: payload.captured === true || payload.status === 'captured',
      errorCode:
        typeof payload.error_code === 'string'
          ? payload.error_code.slice(0, 80)
          : null,
      errorDescription:
        typeof payload.error_description === 'string'
          ? payload.error_description.slice(0, 300)
          : null,
    };
  }
}
