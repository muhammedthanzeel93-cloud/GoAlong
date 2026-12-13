import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { HOLD_STATUSES } from '@keram/constants';
import { useAuth } from '../auth/AuthContext';
import { secureStorage } from '../auth/secure-storage';
import { defaultRazorpayCheckoutAdapter } from '../services/razorpay.adapter';
import { BookingFlowController } from '../state/booking-flow.controller';
import { StatusBadge } from '../components/StatusBadge';
import { THEME } from '../theme/theme';
import {
  formatCountdownSeconds,
  formatPaiseToINR,
  formatTimerMmSs,
} from '../utils/mobile-date.util';
import {
  describeBookingStatusBadge,
  describePaymentStatusBadge,
} from './screen-state.helpers';
import type { RootStackParamList } from '../navigation/AppNavigator';

type Props = NativeStackScreenProps<RootStackParamList, 'BookingReview'>;

export const BookingReviewScreen: React.FC<Props> = ({ route, navigation }) => {
  const { property, room, holdResponse: initialHoldResponse } = route.params;
  const { apiClient } = useAuth();

  const [holdData, setHoldData] = useState(initialHoldResponse);
  const [secondsLeft, setSecondsLeft] = useState(() =>
    formatCountdownSeconds(initialHoldResponse.hold.expiresAt)
  );
  const [processingPayment, setProcessingPayment] = useState(false);
  const [releasingHold, setReleasingHold] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    kind: 'error' | 'info' | 'warning';
    text: string;
  } | null>(null);

  const flowController = useMemo(
    () => new BookingFlowController(apiClient, defaultRazorpayCheckoutAdapter, secureStorage),
    [apiClient]
  );

  const syncHoldWithBackend = useCallback(async () => {
    try {
      const updated = await flowController.refreshHoldStatus(holdData.hold.id);
      setHoldData(updated);
      const remaining = formatCountdownSeconds(updated.hold.expiresAt);
      setSecondsLeft(remaining);
      if (updated.hold.status !== HOLD_STATUSES.ACTIVE || remaining === 0) {
        setStatusBanner({
          kind: 'error',
          text: 'Your 15-minute inventory hold expired. Check availability again to start a new booking.',
        });
      }
    } catch {
      // Keep current state safely if temporary offline on resume
    }
  }, [flowController, holdData.hold.id]);

  // Live countdown ticker synced strictly against server expiresAt
  useEffect(() => {
    const interval = setInterval(() => {
      const next = formatCountdownSeconds(holdData.hold.expiresAt);
      setSecondsLeft(next);
      if (next === 0 && holdData.hold.status === HOLD_STATUSES.ACTIVE) {
        setStatusBanner({
          kind: 'error',
          text: 'Your inventory hold time limit has elapsed. Please re-check availability.',
        });
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [holdData.hold.expiresAt, holdData.hold.status]);

  // Refresh authoritative hold status when app returns to foreground
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void syncHoldWithBackend();
      }
    });
    return () => subscription.remove();
  }, [syncHoldWithBackend]);

  const holdActive =
    holdData.hold.status === HOLD_STATUSES.ACTIVE && secondsLeft > 0;

  const handlePayNow = async () => {
    if (!holdActive) {
      setStatusBanner({
        kind: 'error',
        text: 'Hold has expired. Return to room dates to check availability again.',
      });
      return;
    }

    setStatusBanner(null);
    setProcessingPayment(true);
    try {
      const result = await flowController.executeCheckoutAndVerify({
        bookingId: holdData.booking.id,
        holdId: holdData.hold.id,
        holdExpiresAt: holdData.hold.expiresAt,
        guestPrefill: {
          name: holdData.booking.guestDetails.primaryGuestName,
          email: holdData.booking.guestDetails.contactEmail,
          contact: holdData.booking.guestDetails.contactPhone,
        },
      });

      if (
        result.outcome === 'CONFIRMED' ||
        result.outcome === 'RECONCILIATION_REQUIRED'
      ) {
        navigation.replace('BookingDetails', { bookingId: holdData.booking.id });
        return;
      }

      if (result.outcome === 'HOLD_EXPIRED') {
        await syncHoldWithBackend();
        setStatusBanner({ kind: 'error', text: result.message });
        return;
      }

      if (result.outcome === 'CANCELLED') {
        setStatusBanner({ kind: 'warning', text: result.message });
        return;
      }

      setStatusBanner({
        kind: result.outcome === 'AWAITING_CONFIRMATION' ? 'info' : 'error',
        text: result.message,
      });
    } finally {
      setProcessingPayment(false);
    }
  };

  const confirmAndReleaseHold = () => {
    Alert.alert(
      'Release Reservation Hold?',
      'Cancelling will immediately release the reserved rooms back to availability.',
      [
        { text: 'Keep Hold', style: 'cancel' },
        {
          text: 'Release Hold',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setReleasingHold(true);
              try {
                await flowController.releaseHold(holdData.hold.id);
                navigation.goBack();
              } catch (err) {
                setStatusBanner({
                  kind: 'error',
                  text:
                    err instanceof Error
                      ? err.message
                      : 'Unable to release hold right now.',
                });
              } finally {
                setReleasingHold(false);
              }
            })();
          },
        },
      ]
    );
  };

  const { booking } = holdData;
  const { priceSnapshot } = booking;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.timerCard}>
          <Text style={styles.timerLabel}>
            {holdActive ? 'Inventory Hold Expires In' : 'Hold Inactive'}
          </Text>
          <Text style={styles.timerValue}>
            {holdActive ? formatTimerMmSs(secondsLeft) : '00:00'}
          </Text>
        </View>

        {statusBanner ? (
          <View
            accessible
            accessibilityRole="alert"
            style={[
              styles.banner,
              statusBanner.kind === 'error'
                ? styles.errorBanner
                : statusBanner.kind === 'warning'
                  ? styles.warningBanner
                  : styles.infoBanner,
            ]}
          >
            <Text style={styles.bannerText}>{statusBanner.text}</Text>
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.refText}>Booking Ref: {booking.bookingReference}</Text>
          <Text style={styles.title}>{property.name}</Text>
          <Text style={styles.subtitle}>{room.name}</Text>

          <View style={styles.badgesRow}>
            <StatusBadge spec={describeBookingStatusBadge(booking.status)} />
            <StatusBadge
              spec={describePaymentStatusBadge({
                bookingPaymentStatus: booking.paymentStatus,
              })}
            />
          </View>

          <View style={styles.divider} />

          <Row label="Check-in" value={`${booking.checkInDate} (IST)`} />
          <Row label="Check-out" value={`${booking.checkOutDate} (IST)`} />
          <Row label="Nights" value={`${booking.nights}`} />
          <Row label="Rooms" value={`${booking.numberOfRooms}`} />
          <Row
            label="Guests"
            value={`${booking.adults} adult(s), ${booking.children} child(ren)`}
          />
          <Row label="Primary Guest" value={booking.guestDetails.primaryGuestName} />
        </View>

        <View style={styles.card}>
          <Text style={styles.cardHeading}>Server-Calculated Price Breakdown</Text>
          <Row
            label={`Base rate (${formatPaiseToINR(priceSnapshot.basePricePaise)} × ${booking.numberOfRooms} × ${booking.nights})`}
            value={formatPaiseToINR(priceSnapshot.subtotalPaise)}
          />
          <Row
            label={priceSnapshot.taxApplied ? 'Taxes & Fees' : 'Taxes (Included / Exempt)'}
            value={formatPaiseToINR(priceSnapshot.taxPaise)}
          />
          <View style={styles.divider} />
          <Row
            label="Grand Total (INR)"
            value={formatPaiseToINR(priceSnapshot.grandTotalPaise)}
            bold
          />
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Pay ${formatPaiseToINR(priceSnapshot.grandTotalPaise)} with Razorpay`}
          disabled={!holdActive || processingPayment || releasingHold}
          onPress={() => void handlePayNow()}
          style={[
            styles.payButton,
            (!holdActive || processingPayment || releasingHold) && styles.disabled,
          ]}
        >
          {processingPayment ? (
            <ActivityIndicator color={THEME.colors.surface} />
          ) : (
            <Text style={styles.payButtonText}>
              Pay {formatPaiseToINR(priceSnapshot.grandTotalPaise)} with Razorpay
            </Text>
          )}
        </Pressable>

        {booking.status === 'AWAITING_PAYMENT' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Check authoritative payment status"
            disabled={processingPayment}
            onPress={() =>
              navigation.navigate('BookingDetails', { bookingId: booking.id })
            }
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>View Booking / Refresh Status</Text>
          </Pressable>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cancel and release hold"
          disabled={processingPayment || releasingHold}
          onPress={confirmAndReleaseHold}
          style={styles.cancelButton}
        >
          <Text style={styles.cancelButtonText}>
            {releasingHold ? 'Releasing Hold...' : 'Cancel Booking & Release Hold'}
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
};

const Row: React.FC<{ label: string; value: string; bold?: boolean }> = ({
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
  timerCard: {
    backgroundColor: THEME.colors.secondarySoft,
    borderRadius: THEME.radii.md,
    padding: THEME.spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: THEME.colors.secondary,
  },
  timerLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: THEME.colors.primary,
  },
  timerValue: {
    fontSize: 18,
    fontWeight: '700',
    color: THEME.colors.primaryDark,
  },
  banner: {
    padding: THEME.spacing.md,
    borderRadius: THEME.radii.md,
  },
  errorBanner: { backgroundColor: '#FEE2E2' },
  warningBanner: { backgroundColor: '#FEF3C7' },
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
    fontWeight: '600',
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
    marginVertical: THEME.spacing.md,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 12,
  },
  rowLabel: {
    fontSize: 14,
    color: THEME.colors.textSecondary,
    flex: 1,
  },
  rowValue: {
    fontSize: 14,
    color: THEME.colors.textPrimary,
    fontWeight: '500',
  },
  boldText: {
    fontSize: 16,
    fontWeight: '700',
    color: THEME.colors.primary,
  },
  payButton: {
    backgroundColor: THEME.colors.primary,
    borderRadius: THEME.radii.md,
    minHeight: 50,
    justifyContent: 'center',
    alignItems: 'center',
  },
  payButtonText: {
    color: THEME.colors.surface,
    fontSize: 16,
    fontWeight: '700',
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
    fontSize: 14,
    fontWeight: '600',
  },
  cancelButton: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelButtonText: {
    color: THEME.colors.error,
    fontSize: 14,
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.55,
  },
});
