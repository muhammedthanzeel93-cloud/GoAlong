import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  BOOKING_STATUSES,
  HOLD_STATUSES,
  PAYMENT_RECONCILIATION_STATES,
  PAYMENT_STATUSES,
} from '@keram/constants';
import type { TouristBookingDetailDTO } from '@keram/shared-types';
import { useAuth } from '../auth/AuthContext';
import { secureStorage } from '../auth/secure-storage';
import { defaultRazorpayCheckoutAdapter } from '../services/razorpay.adapter';
import { BookingFlowController } from '../state/booking-flow.controller';
import { StateView } from '../components/StateView';
import { StatusBadge } from '../components/StatusBadge';
import { THEME } from '../theme/theme';
import { formatCountdownSeconds, formatPaiseToINR } from '../utils/mobile-date.util';
import {
  describeBookingStatusBadge,
  describePaymentStatusBadge,
} from './screen-state.helpers';
import type { RootStackParamList } from '../navigation/AppNavigator';

type Props = NativeStackScreenProps<RootStackParamList, 'BookingDetails'>;

export const BookingDetailsScreen: React.FC<Props> = ({ route }) => {
  const { bookingId } = route.params;
  const { apiClient } = useAuth();

  const [booking, setBooking] = useState<TouristBookingDetailDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [resumingPay, setResumingPay] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  const flowController = useMemo(
    () => new BookingFlowController(apiClient, defaultRazorpayCheckoutAdapter, secureStorage),
    [apiClient]
  );

  const loadAuthoritativeBooking = useCallback(
    async (isBackgroundRefresh = false) => {
      if (isBackgroundRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const outcome = await flowController.recoverBookingAndPaymentStatus(bookingId);
        if (outcome.recoveredBooking) {
          setBooking(outcome.recoveredBooking);
        }
        if (outcome.message) {
          setBannerMessage(outcome.message);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to fetch booking details.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [bookingId, flowController]
  );

  useEffect(() => {
    void loadAuthoritativeBooking(false);
  }, [loadAuthoritativeBooking]);

  if (loading) {
    return <StateView kind="loading" message="Fetching authoritative booking & payment status..." />;
  }

  if (error || !booking) {
    return (
      <StateView
        kind="error"
        message={error ?? 'Booking not found.'}
        onRetry={() => void loadAuthoritativeBooking(false)}
      />
    );
  }

  const canResumePayment =
    booking.status === BOOKING_STATUSES.AWAITING_PAYMENT &&
    booking.hold?.status === HOLD_STATUSES.ACTIVE &&
    formatCountdownSeconds(booking.hold.expiresAt) > 0 &&
    booking.paymentStatus !== PAYMENT_STATUSES.PAID &&
    booking.paymentStatus !== PAYMENT_STATUSES.RECONCILIATION_REQUIRED;

  const isReconciliationRequired =
    booking.paymentStatus === PAYMENT_STATUSES.RECONCILIATION_REQUIRED ||
    booking.latestPayment?.reconciliationState ===
      PAYMENT_RECONCILIATION_STATES.LATE_PAYMENT_HOLD_EXPIRED;

  const handleResumeCheckout = async () => {
    if (!booking.hold) return;
    setResumingPay(true);
    setBannerMessage(null);
    try {
      const result = await flowController.executeCheckoutAndVerify({
        bookingId: booking.id,
        holdId: booking.hold.id,
        holdExpiresAt: booking.hold.expiresAt,
        guestPrefill: {
          name: booking.guestDetails.primaryGuestName,
          email: booking.guestDetails.contactEmail,
          contact: booking.guestDetails.contactPhone,
        },
      });
      setBannerMessage(result.message);
      await loadAuthoritativeBooking(true);
    } finally {
      setResumingPay(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        {bannerMessage ? (
          <View
            accessible
            accessibilityRole="alert"
            style={[
              styles.banner,
              isReconciliationRequired
                ? styles.warningBanner
                : booking.status === BOOKING_STATUSES.CONFIRMED
                  ? styles.successBanner
                  : styles.infoBanner,
            ]}
          >
            <Text style={styles.bannerText}>{bannerMessage}</Text>
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.refText}>Ref: {booking.bookingReference}</Text>
          <Text style={styles.title}>{booking.property?.name ?? 'Kerala Stay'}</Text>
          <Text style={styles.subtitle}>
            {booking.roomType?.name ?? 'Room'} • {booking.property?.city},{' '}
            {booking.property?.district}
          </Text>

          <View style={styles.badgesRow}>
            <StatusBadge spec={describeBookingStatusBadge(booking.status)} />
            <StatusBadge
              spec={describePaymentStatusBadge({
                bookingPaymentStatus: booking.paymentStatus,
                transactionStatus: booking.latestPayment?.status,
                reconciliationState: booking.latestPayment?.reconciliationState,
              })}
            />
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardHeading}>Stay &amp; Guest Summary</Text>
          <DetailRow label="Check-in" value={`${booking.checkInDate} (IST)`} />
          <DetailRow label="Check-out" value={`${booking.checkOutDate} (IST)`} />
          <DetailRow label="Stay" value={`${booking.nights} night(s), ${booking.numberOfRooms} room(s)`} />
          <DetailRow label="Guests" value={`${booking.adults} adult(s), ${booking.children} child(ren)`} />
          <DetailRow label="Guest Name" value={booking.guestDetails.primaryGuestName} />
          <DetailRow label="Email" value={booking.guestDetails.contactEmail} />
          <DetailRow label="Phone" value={booking.guestDetails.contactPhone} />
        </View>

        <View style={styles.card}>
          <Text style={styles.cardHeading}>Price Breakdown</Text>
          <DetailRow
            label="Subtotal"
            value={formatPaiseToINR(booking.priceSnapshot.subtotalPaise)}
          />
          <DetailRow
            label={booking.priceSnapshot.taxApplied ? 'Taxes' : 'Taxes (Included)'}
            value={formatPaiseToINR(booking.priceSnapshot.taxPaise)}
          />
          <View style={styles.divider} />
          <DetailRow
            label="Total Paid / Payable"
            value={formatPaiseToINR(booking.priceSnapshot.grandTotalPaise)}
            bold
          />
        </View>

        {booking.latestPayment ? (
          <View style={styles.card}>
            <Text style={styles.cardHeading}>Payment Transaction</Text>
            <DetailRow label="Payment Ref" value={booking.latestPayment.paymentReference} />
            <DetailRow label="Tx Status" value={booking.latestPayment.status} />
            {booking.latestPayment.providerOrderId ? (
              <DetailRow label="Provider Order" value={booking.latestPayment.providerOrderId} />
            ) : null}
          </View>
        ) : null}

        {canResumePayment ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Resume Razorpay payment"
            disabled={resumingPay || refreshing}
            onPress={() => void handleResumeCheckout()}
            style={[styles.primaryButton, (resumingPay || refreshing) && styles.disabled]}
          >
            {resumingPay ? (
              <ActivityIndicator color={THEME.colors.surface} />
            ) : (
              <Text style={styles.primaryButtonText}>
                Complete Payment ({formatPaiseToINR(booking.priceSnapshot.grandTotalPaise)})
              </Text>
            )}
          </Pressable>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refresh authoritative booking and payment status"
          disabled={refreshing || resumingPay}
          onPress={() => void loadAuthoritativeBooking(true)}
          style={styles.secondaryButton}
        >
          {refreshing ? (
            <ActivityIndicator color={THEME.colors.primary} />
          ) : (
            <Text style={styles.secondaryButtonText}>Refresh Authoritative Status</Text>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
};

const DetailRow: React.FC<{ label: string; value: string; bold?: boolean }> = ({
  label,
  value,
  bold = false,
}) => (
  <View style={styles.row}>
    <Text style={[styles.rowLabel, bold && styles.boldText]}>{label}</Text>
    <Text style={[styles.rowValue, bold && styles.boldText]}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: THEME.colors.background,
  },
  content: {
    padding: THEME.spacing.lg,
    gap: THEME.spacing.md,
  },
  banner: {
    padding: THEME.spacing.md,
    borderRadius: THEME.radii.md,
  },
  successBanner: { backgroundColor: '#DCFCE7' },
  warningBanner: { backgroundColor: '#FFEDD5' },
  infoBanner: { backgroundColor: '#E0F2FE' },
  bannerText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.colors.textPrimary,
  },
  card: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.lg,
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  refText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.colors.accentText,
    marginBottom: 4,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: THEME.colors.primary,
  },
  subtitle: {
    fontSize: 14,
    color: THEME.colors.textSecondary,
    marginBottom: THEME.spacing.sm,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  cardHeading: {
    fontSize: 16,
    fontWeight: '700',
    color: THEME.colors.textPrimary,
    marginBottom: THEME.spacing.sm,
  },
  divider: {
    height: 1,
    backgroundColor: THEME.colors.border,
    marginVertical: THEME.spacing.sm,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
    gap: 12,
  },
  rowLabel: {
    fontSize: 14,
    color: THEME.colors.textSecondary,
  },
  rowValue: {
    fontSize: 14,
    fontWeight: '500',
    color: THEME.colors.textPrimary,
    textAlign: 'right',
    flex: 1,
  },
  boldText: {
    fontSize: 16,
    fontWeight: '700',
    color: THEME.colors.primary,
  },
  primaryButton: {
    backgroundColor: THEME.colors.primary,
    borderRadius: THEME.radii.md,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryButtonText: {
    color: THEME.colors.surface,
    fontWeight: '700',
    fontSize: 16,
  },
  secondaryButton: {
    backgroundColor: THEME.colors.secondarySoft,
    borderRadius: THEME.radii.md,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: THEME.colors.secondary,
  },
  secondaryButtonText: {
    color: THEME.colors.primary,
    fontWeight: '600',
    fontSize: 15,
  },
  disabled: { opacity: 0.6 },
});
