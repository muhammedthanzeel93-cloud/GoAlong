import {
  BOOKING_STATUSES,
  PAYMENT_RECONCILIATION_STATES,
  PAYMENT_STATUSES,
  PAYMENT_TRANSACTION_STATUSES,
  type BookingStatus,
  type PaymentReconciliationState,
  type PaymentStatus,
  type PaymentTransactionStatus,
} from '@keram/constants';
import { THEME } from '../theme/theme';

export interface BadgeDisplaySpec {
  label: string;
  backgroundColor: string;
  textColor: string;
  accessibilityLabel: string;
}

export type ScreenUiStateKind = 'loading' | 'error' | 'empty' | 'ready';

export interface ScreenUiStateSummary {
  kind: ScreenUiStateKind;
  message: string;
}

export function deriveScreenUiState(input: {
  loading: boolean;
  error: string | null;
  itemCount: number;
  loadingMessage?: string;
  emptyMessage?: string;
}): ScreenUiStateSummary {
  if (input.loading) {
    return {
      kind: 'loading',
      message: input.loadingMessage ?? 'Loading...',
    };
  }
  if (input.error) {
    return {
      kind: 'error',
      message: input.error,
    };
  }
  if (input.itemCount === 0) {
    return {
      kind: 'empty',
      message: input.emptyMessage ?? 'No records found.',
    };
  }
  return {
    kind: 'ready',
    message: '',
  };
}

export function describeBookingStatusBadge(status: BookingStatus | string): BadgeDisplaySpec {
  switch (status) {
    case BOOKING_STATUSES.CONFIRMED:
      return {
        label: 'Confirmed',
        backgroundColor: '#DCFCE7',
        textColor: THEME.colors.success,
        accessibilityLabel: 'Booking status confirmed',
      };
    case BOOKING_STATUSES.AWAITING_PAYMENT:
      return {
        label: 'Awaiting Payment',
        backgroundColor: '#FEF3C7',
        textColor: THEME.colors.warning,
        accessibilityLabel: 'Booking status awaiting payment',
      };
    case BOOKING_STATUSES.EXPIRED:
      return {
        label: 'Expired',
        backgroundColor: '#FEE2E2',
        textColor: THEME.colors.error,
        accessibilityLabel: 'Booking status expired',
      };
    case BOOKING_STATUSES.RELEASED:
    case BOOKING_STATUSES.CANCELLED:
      return {
        label: status === BOOKING_STATUSES.RELEASED ? 'Released' : 'Cancelled',
        backgroundColor: THEME.colors.surfaceMuted,
        textColor: THEME.colors.textSecondary,
        accessibilityLabel: `Booking status ${status.toLowerCase()}`,
      };
    default:
      return {
        label: String(status),
        backgroundColor: THEME.colors.surfaceMuted,
        textColor: THEME.colors.textPrimary,
        accessibilityLabel: `Booking status ${status}`,
      };
  }
}

export function describePaymentStatusBadge(params: {
  bookingPaymentStatus?: PaymentStatus | string | null;
  transactionStatus?: PaymentTransactionStatus | string | null;
  reconciliationState?: PaymentReconciliationState | string | null;
}): BadgeDisplaySpec {
  if (
    params.reconciliationState === PAYMENT_RECONCILIATION_STATES.LATE_PAYMENT_HOLD_EXPIRED ||
    params.bookingPaymentStatus === PAYMENT_STATUSES.RECONCILIATION_REQUIRED
  ) {
    return {
      label: 'Reconciliation Required',
      backgroundColor: '#FFEDD5',
      textColor: THEME.colors.accentText,
      accessibilityLabel: 'Payment captured late and requires manual reconciliation',
    };
  }

  const effective = params.transactionStatus ?? params.bookingPaymentStatus ?? PAYMENT_STATUSES.UNPAID;

  switch (effective) {
    case PAYMENT_TRANSACTION_STATUSES.CAPTURED:
    case PAYMENT_STATUSES.PAID:
      return {
        label: 'Paid',
        backgroundColor: '#DCFCE7',
        textColor: THEME.colors.success,
        accessibilityLabel: 'Payment status paid',
      };
    case PAYMENT_TRANSACTION_STATUSES.AUTHORIZED:
      return {
        label: 'Authorized (Pending Capture)',
        backgroundColor: '#E0F2FE',
        textColor: THEME.colors.info,
        accessibilityLabel: 'Payment authorized pending capture',
      };
    case PAYMENT_STATUSES.PENDING:
    case PAYMENT_TRANSACTION_STATUSES.CREATED:
      return {
        label: 'Payment Pending',
        backgroundColor: '#FEF3C7',
        textColor: THEME.colors.warning,
        accessibilityLabel: 'Payment pending completion',
      };
    case PAYMENT_STATUSES.FAILED:
    case PAYMENT_TRANSACTION_STATUSES.CANCELLED:
      return {
        label: effective === PAYMENT_TRANSACTION_STATUSES.CANCELLED ? 'Cancelled' : 'Payment Failed',
        backgroundColor: '#FEE2E2',
        textColor: THEME.colors.error,
        accessibilityLabel: `Payment status ${effective.toLowerCase()}`,
      };
    case PAYMENT_TRANSACTION_STATUSES.REFUND_PENDING:
    case PAYMENT_STATUSES.REFUNDED:
      return {
        label: effective === PAYMENT_TRANSACTION_STATUSES.REFUND_PENDING ? 'Refund Pending' : 'Refunded',
        backgroundColor: '#E0F2FE',
        textColor: THEME.colors.info,
        accessibilityLabel: `Payment status ${effective.toLowerCase()}`,
      };
    default:
      return {
        label: 'Unpaid',
        backgroundColor: THEME.colors.surfaceMuted,
        textColor: THEME.colors.textSecondary,
        accessibilityLabel: 'Payment status unpaid',
      };
  }
}
