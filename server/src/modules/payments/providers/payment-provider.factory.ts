import { PAYMENT_PROVIDERS, type PaymentProvider } from '@keram/constants';
import { AppError } from '../../../shared/errors/index.js';
import { HTTP_STATUS } from '@keram/constants';
import type { IPaymentProvider } from './payment-provider.interface.js';
import { RazorpayPaymentProvider } from './razorpay.provider.js';

export class PaymentProviderFactory {
  private readonly providers = new Map<PaymentProvider, IPaymentProvider>();

  constructor(initialProviders?: Partial<Record<PaymentProvider, IPaymentProvider>>) {
    this.providers.set(
      PAYMENT_PROVIDERS.RAZORPAY,
      initialProviders?.[PAYMENT_PROVIDERS.RAZORPAY] ?? new RazorpayPaymentProvider()
    );
  }

  public getProvider(provider: PaymentProvider = PAYMENT_PROVIDERS.RAZORPAY): IPaymentProvider {
    const resolved = this.providers.get(provider);
    if (!resolved) {
      throw new AppError(
        `Unsupported payment provider: ${provider}`,
        HTTP_STATUS.BAD_REQUEST,
        'UNSUPPORTED_PAYMENT_PROVIDER'
      );
    }
    return resolved;
  }
}

export const defaultPaymentProviderFactory = new PaymentProviderFactory();
