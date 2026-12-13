import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  MAX_BOOKING_ROOMS_PER_HOLD,
  MAX_BOOKING_STAY_NIGHTS,
} from '@keram/constants';
import { useAuth } from '../auth/AuthContext';
import { secureStorage } from '../auth/secure-storage';
import { defaultRazorpayCheckoutAdapter } from '../services/razorpay.adapter';
import {
  BookingFlowController,
  type AvailabilityCheckOutcome,
} from '../state/booking-flow.controller';
import { THEME } from '../theme/theme';
import {
  addDaysToCalendarDate,
  computeStayNights,
  getTodayISTDateString,
  isValidCalendarDate,
} from '../utils/mobile-date.util';
import type { RootStackParamList } from '../navigation/AppNavigator';

type Props = NativeStackScreenProps<RootStackParamList, 'DateGuestSelection'>;

export const DateGuestSelectionScreen: React.FC<Props> = ({ route, navigation }) => {
  const { property, room } = route.params;
  const { apiClient, account, profileName } = useAuth();

  const today = useMemo(() => getTodayISTDateString(), []);
  const [checkInDate, setCheckInDate] = useState(addDaysToCalendarDate(today, 1));
  const [checkOutDate, setCheckOutDate] = useState(addDaysToCalendarDate(today, 3));
  const [numberOfRooms, setNumberOfRooms] = useState(1);
  const [adults, setAdults] = useState(Math.min(2, room.maxAdults));
  const [children, setChildren] = useState(0);

  const [primaryGuestName, setPrimaryGuestName] = useState(profileName ?? '');
  const [contactEmail, setContactEmail] = useState(account?.email ?? '');
  const [contactPhone, setContactPhone] = useState('+919847000000');
  const [specialRequests, setSpecialRequests] = useState('');

  const [checkingAvailability, setCheckingAvailability] = useState(false);
  const [creatingHold, setCreatingHold] = useState(false);
  const [availability, setAvailability] = useState<AvailabilityCheckOutcome | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const flowController = useMemo(
    () => new BookingFlowController(apiClient, defaultRazorpayCheckoutAdapter, secureStorage),
    [apiClient]
  );

  const validateDateAndOccupancyInputs = (): string | null => {
    if (!isValidCalendarDate(checkInDate) || !isValidCalendarDate(checkOutDate)) {
      return 'Enter valid dates in YYYY-MM-DD format.';
    }
    if (checkInDate < today) {
      return `Check-in date cannot be earlier than today (${today} IST).`;
    }
    const nights = computeStayNights(checkInDate, checkOutDate);
    if (nights <= 0) {
      return 'Check-out date must be after check-in date.';
    }
    if (nights > MAX_BOOKING_STAY_NIGHTS) {
      return `Stay cannot exceed ${MAX_BOOKING_STAY_NIGHTS} nights.`;
    }
    if (adults > room.maxAdults * numberOfRooms) {
      return `Selected room allows up to ${room.maxAdults * numberOfRooms} adult(s) across ${numberOfRooms} room(s).`;
    }
    if (adults + children > room.maxOccupancy * numberOfRooms) {
      return `Total guests exceed maximum occupancy (${room.maxOccupancy * numberOfRooms}).`;
    }
    return null;
  };

  const handleCheckAvailability = async () => {
    setErrorMessage(null);
    setAvailability(null);
    const localValidationError = validateDateAndOccupancyInputs();
    if (localValidationError) {
      setErrorMessage(localValidationError);
      return;
    }

    setCheckingAvailability(true);
    try {
      const outcome = await flowController.checkRoomAvailability({
        propertyId: property.id,
        roomTypeId: room.id,
        checkInDate,
        checkOutDate,
        numberOfRooms,
        adults,
        children,
      });
      setAvailability(outcome);
      if (!outcome.available && outcome.reason) {
        setErrorMessage(outcome.reason);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to verify room availability.'
      );
    } finally {
      setCheckingAvailability(false);
    }
  };

  const handleCreateHoldAndReview = async () => {
    setErrorMessage(null);
    const localValidationError = validateDateAndOccupancyInputs();
    if (localValidationError) {
      setErrorMessage(localValidationError);
      return;
    }
    if (primaryGuestName.trim().length < 2) {
      setErrorMessage('Primary guest name must be at least 2 characters.');
      return;
    }
    if (!contactEmail.includes('@')) {
      setErrorMessage('Please enter a valid contact email.');
      return;
    }
    if (!/^\+?[1-9]\d{6,14}$/.test(contactPhone.trim())) {
      setErrorMessage('Enter contact phone in international E.164 format (e.g. +919847011111).');
      return;
    }

    setCreatingHold(true);
    try {
      const { result } = await flowController.createOrRetryHold({
        propertyId: property.id,
        roomTypeId: room.id,
        checkInDate,
        checkOutDate,
        numberOfRooms,
        adults,
        children,
        guestDetails: {
          primaryGuestName: primaryGuestName.trim(),
          contactEmail: contactEmail.trim().toLowerCase(),
          contactPhone: contactPhone.trim(),
          specialRequests: specialRequests.trim() || undefined,
        },
      });

      navigation.navigate('BookingReview', {
        property,
        room,
        holdResponse: result,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not create inventory hold. Please retry.'
      );
    } finally {
      setCreatingHold(false);
    }
  };

  const busy = checkingAvailability || creatingHold;

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.heading}>{property.name}</Text>
          <Text style={styles.subheading}>{room.name}</Text>

          {errorMessage ? (
            <View style={styles.errorBanner} accessible accessibilityRole="alert">
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Stay Dates (IST • YYYY-MM-DD)</Text>
            <Text style={styles.label}>Check-In Date</Text>
            <TextInput
              accessibilityLabel="Check-in date YYYY-MM-DD"
              value={checkInDate}
              onChangeText={(v) => {
                setCheckInDate(v);
                setAvailability(null);
              }}
              placeholder="2026-12-20"
              style={styles.input}
              editable={!busy}
            />

            <Text style={styles.label}>Check-Out Date</Text>
            <TextInput
              accessibilityLabel="Check-out date YYYY-MM-DD"
              value={checkOutDate}
              onChangeText={(v) => {
                setCheckOutDate(v);
                setAvailability(null);
              }}
              placeholder="2026-12-22"
              style={styles.input}
              editable={!busy}
            />

            <StepperRow
              label="Rooms"
              value={numberOfRooms}
              min={1}
              max={MAX_BOOKING_ROOMS_PER_HOLD}
              onChange={(v) => {
                setNumberOfRooms(v);
                setAvailability(null);
              }}
            />
            <StepperRow
              label="Adults"
              value={adults}
              min={1}
              max={room.maxAdults * numberOfRooms}
              onChange={(v) => {
                setAdults(v);
                setAvailability(null);
              }}
            />
            <StepperRow
              label="Children"
              value={children}
              min={0}
              max={room.maxChildren * numberOfRooms}
              onChange={(v) => {
                setChildren(v);
                setAvailability(null);
              }}
            />

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Check availability"
              disabled={busy}
              onPress={handleCheckAvailability}
              style={styles.secondaryButton}
            >
              {checkingAvailability ? (
                <ActivityIndicator color={THEME.colors.primary} />
              ) : (
                <Text style={styles.secondaryButtonText}>Check Availability</Text>
              )}
            </Pressable>

            {availability?.available ? (
              <View style={styles.successBanner}>
                <Text style={styles.successText}>
                  Available for {availability.nights} night(s) • Min {availability.minAvailableUnits} unit(s) left.
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Primary Guest Details</Text>
            <Text style={styles.label}>Full Name</Text>
            <TextInput
              accessibilityLabel="Primary guest full name"
              value={primaryGuestName}
              onChangeText={setPrimaryGuestName}
              placeholder="Full name"
              style={styles.input}
              editable={!busy}
            />

            <Text style={styles.label}>Contact Email</Text>
            <TextInput
              accessibilityLabel="Guest contact email"
              keyboardType="email-address"
              autoCapitalize="none"
              value={contactEmail}
              onChangeText={setContactEmail}
              placeholder="guest@example.com"
              style={styles.input}
              editable={!busy}
            />

            <Text style={styles.label}>Phone (E.164)</Text>
            <TextInput
              accessibilityLabel="Guest contact phone number"
              keyboardType="phone-pad"
              value={contactPhone}
              onChangeText={setContactPhone}
              placeholder="+919847011111"
              style={styles.input}
              editable={!busy}
            />

            <Text style={styles.label}>Special Requests (Optional)</Text>
            <TextInput
              accessibilityLabel="Special requests"
              value={specialRequests}
              onChangeText={setSpecialRequests}
              placeholder="Early check-in, vegetarian breakfast..."
              style={styles.input}
              editable={!busy}
            />
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Hold rooms and continue to booking review"
            disabled={busy}
            onPress={handleCreateHoldAndReview}
            style={[styles.primaryButton, busy && styles.disabled]}
          >
            {creatingHold ? (
              <ActivityIndicator color={THEME.colors.surface} />
            ) : (
              <Text style={styles.primaryButtonText}>Hold Room &amp; Review Quote</Text>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const StepperRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
}> = ({ label, value, min, max, onChange }) => (
  <View style={styles.stepperRow}>
    <Text style={styles.stepperLabel}>{label}</Text>
    <View style={styles.stepperControls}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Decrease ${label}`}
        onPress={() => onChange(Math.max(min, value - 1))}
        style={styles.stepperBtn}
      >
        <Text style={styles.stepperBtnText}>-</Text>
      </Pressable>
      <Text style={styles.stepperValue}>{value}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Increase ${label}`}
        onPress={() => onChange(Math.min(max, value + 1))}
        style={styles.stepperBtn}
      >
        <Text style={styles.stepperBtnText}>+</Text>
      </Pressable>
    </View>
  </View>
);

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: THEME.colors.background,
  },
  flex: { flex: 1 },
  content: {
    padding: THEME.spacing.lg,
    gap: THEME.spacing.md,
  },
  heading: {
    fontSize: 20,
    fontWeight: '700',
    color: THEME.colors.primary,
  },
  subheading: {
    fontSize: 14,
    color: THEME.colors.textSecondary,
    marginBottom: 4,
  },
  errorBanner: {
    backgroundColor: '#FEE2E2',
    padding: THEME.spacing.md,
    borderRadius: THEME.radii.md,
  },
  errorText: {
    color: THEME.colors.error,
    fontSize: 13,
    fontWeight: '600',
  },
  successBanner: {
    marginTop: THEME.spacing.md,
    backgroundColor: '#DCFCE7',
    padding: THEME.spacing.md,
    borderRadius: THEME.radii.md,
  },
  successText: {
    color: THEME.colors.success,
    fontSize: 13,
    fontWeight: '600',
  },
  card: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.lg,
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: THEME.colors.textPrimary,
    marginBottom: THEME.spacing.md,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.colors.textSecondary,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: THEME.colors.border,
    borderRadius: THEME.radii.md,
    paddingHorizontal: 12,
    minHeight: 44,
    fontSize: 15,
    color: THEME.colors.textPrimary,
    backgroundColor: THEME.colors.background,
    marginBottom: THEME.spacing.md,
  },
  stepperRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: THEME.spacing.sm,
  },
  stepperLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: THEME.colors.textPrimary,
  },
  stepperControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepperBtn: {
    width: 44,
    height: 44,
    borderRadius: THEME.radii.md,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: THEME.colors.background,
  },
  stepperBtnText: {
    fontSize: 18,
    fontWeight: '700',
    color: THEME.colors.primary,
  },
  stepperValue: {
    minWidth: 24,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
    color: THEME.colors.textPrimary,
  },
  secondaryButton: {
    marginTop: THEME.spacing.sm,
    backgroundColor: THEME.colors.secondarySoft,
    borderWidth: 1,
    borderColor: THEME.colors.secondary,
    borderRadius: THEME.radii.md,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: THEME.colors.primary,
    fontWeight: '600',
    fontSize: 15,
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
  disabled: {
    opacity: 0.6,
  },
});
