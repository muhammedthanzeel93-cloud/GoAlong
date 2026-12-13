import type { CheckoutPublicParamsDTO, VerifyPaymentRequestDTO } from '@keram/shared-types';

export interface RazorpayOpenOptions {
  description: string;
  currency: 'INR';
  key: string;
  amount: number;
  name: string;
  order_id: string;
  prefill?: {
    email?: string;
    contact?: string;
    name?: string;
  };
  theme?: {
    color?: string;
  };
}

export type RazorpayCheckoutErrorKind = 'NATIVE_UNAVAILABLE' | 'CANCELLED' | 'FAILED';

export class RazorpayCheckoutError extends Error {
  public readonly kind: RazorpayCheckoutErrorKind;
  public readonly providerCode?: number | string;

  constructor(message: string, kind: RazorpayCheckoutErrorKind, providerCode?: number | string) {
    super(message);
    this.name = 'RazorpayCheckoutError';
    this.kind = kind;
    this.providerCode = providerCode;
  }
}

export interface IRazorpayCheckoutAdapter {
  isNativeAvailable(): boolean;
  openCheckout(
    checkout: CheckoutPublicParamsDTO,
    guestPrefill?: { name?: string; email?: string; contact?: string }
  ): Promise<VerifyPaymentRequestDTO>;
}

interface NativeRazorpayModule {
  open: (options: RazorpayOpenOptions) => Promise<{
    razorpay_payment_id?: string;
    razorpay_order_id?: string;
    razorpay_signature?: string;
  }>;
}

function resolveNativeRazorpayModule(): NativeRazorpayModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const reactNative = require('react-native') as {
      NativeModules?: Record<string, unknown>;
    };
    const nativeBridge = reactNative?.NativeModules?.RNRazorpayCheckout;
    if (!nativeBridge) {
      return null;
    }

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const razorpayPkg = require('react-native-razorpay') as {
      default?: NativeRazorpayModule;
    };
    const sdk = razorpayPkg?.default;
    return sdk && typeof sdk.open === 'function' ? sdk : null;
  } catch {
    return null;
  }
}

export class NativeRazorpayCheckoutAdapter implements IRazorpayCheckoutAdapter {
  public isNativeAvailable(): boolean {
    return resolveNativeRazorpayModule() !== null;
  }

  public async openCheckout(
    checkout: CheckoutPublicParamsDTO,
    guestPrefill?: { name?: string; email?: string; contact?: string }
  ): Promise<VerifyPaymentRequestDTO> {
    const sdk = resolveNativeRazorpayModule();
    if (!sdk) {
      throw new RazorpayCheckoutError(
        'Razorpay native checkout requires an Expo Development Build (expo-dev-client / prebuild) and is not available in Expo Go or Web.',
        'NATIVE_UNAVAILABLE'
      );
    }

    const options: RazorpayOpenOptions = {
      description: `Booking ${checkout.bookingReference}`,
      currency: checkout.currency,
      key: checkout.keyId,
      amount: checkout.amountPaise,
      name: 'Kerala Tourism (Keram)',
      order_id: checkout.orderId,
      prefill: guestPrefill,
      theme: { color: '#145C43' },
    };

    try {
      const result = await sdk.open(options);
      if (
        !result?.razorpay_order_id ||
        !result?.razorpay_payment_id ||
        !result?.razorpay_signature
      ) {
        throw new RazorpayCheckoutError(
          'Incomplete checkout response received from payment SDK.',
          'FAILED'
        );
      }

      // Return raw SDK fields as untrusted input strictly for server-side HMAC & API verification
      return {
        razorpay_order_id: result.razorpay_order_id,
        razorpay_payment_id: result.razorpay_payment_id,
        razorpay_signature: result.razorpay_signature,
      };
    } catch (err) {
      if (err instanceof RazorpayCheckoutError) {
        throw err;
      }

      const rawErr = err as { code?: number | string; description?: string; message?: string };
      const desc = rawErr?.description || rawErr?.message || 'Payment checkout did not complete.';
      const isCancelled =
        rawErr?.code === 0 ||
        rawErr?.code === 2 ||
        /cancel/i.test(String(desc)) ||
        /dismiss/i.test(String(desc));

      throw new RazorpayCheckoutError(
        isCancelled ? 'Payment checkout was cancelled.' : desc,
        isCancelled ? 'CANCELLED' : 'FAILED',
        rawErr?.code
      );
    }
  }
}

export const defaultRazorpayCheckoutAdapter = new NativeRazorpayCheckoutAdapter();
