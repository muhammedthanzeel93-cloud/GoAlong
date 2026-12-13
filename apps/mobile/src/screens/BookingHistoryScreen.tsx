import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { TouristBookingListItemDTO } from '@keram/shared-types';
import { useAuth } from '../auth/AuthContext';
import { StateView } from '../components/StateView';
import { StatusBadge } from '../components/StatusBadge';
import { THEME } from '../theme/theme';
import { formatPaiseToINR } from '../utils/mobile-date.util';
import {
  deriveScreenUiState,
  describeBookingStatusBadge,
  describePaymentStatusBadge,
} from './screen-state.helpers';
import type { RootStackParamList } from '../navigation/AppNavigator';

type Props = NativeStackScreenProps<RootStackParamList, 'BookingHistory'>;

export const BookingHistoryScreen: React.FC<Props> = ({ navigation }) => {
  const { apiClient } = useAuth();
  const [scope, setScope] = useState<'upcoming' | 'past'>('upcoming');
  const [items, setItems] = useState<TouristBookingListItemDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.bookings.listBookings({
        page: 1,
        limit: 25,
        scope,
      });
      setItems(res.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch booking history.');
    } finally {
      setLoading(false);
    }
  }, [apiClient, scope]);

  useEffect(() => {
    const unsub = navigation.addListener('focus', () => {
      void loadBookings();
    });
    void loadBookings();
    return unsub;
  }, [loadBookings, navigation]);

  const uiState = deriveScreenUiState({
    loading,
    error,
    itemCount: items.length,
    loadingMessage: 'Loading your bookings...',
    emptyMessage:
      scope === 'upcoming'
        ? 'You have no upcoming stays yet.'
        : 'You have no past stays recorded.',
  });

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.tabs}>
        {(['upcoming', 'past'] as const).map((tab) => {
          const active = scope === tab;
          return (
            <Pressable
              key={tab}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setScope(tab)}
              style={[styles.tabButton, active && styles.tabButtonActive]}
            >
              <Text style={[styles.tabText, active && styles.tabTextActive]}>
                {tab === 'upcoming' ? 'Upcoming' : 'Past & Cancelled'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {uiState.kind !== 'ready' ? (
        <StateView kind={uiState.kind} message={uiState.message} onRetry={() => void loadBookings()} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Booking ${item.bookingReference}`}
              onPress={() =>
                navigation.navigate('BookingDetails', { bookingId: item.id })
              }
              style={styles.card}
            >
              <View style={styles.cardTop}>
                <Text style={styles.refText}>{item.bookingReference}</Text>
                <Text style={styles.totalText}>
                  {formatPaiseToINR(item.priceSnapshot.grandTotalPaise)}
                </Text>
              </View>
              <Text style={styles.propertyName}>
                {item.property?.name ?? 'Kerala Accommodation'}
              </Text>
              <Text style={styles.roomName}>
                {item.roomType?.name ?? 'Room'} • {item.checkInDate} → {item.checkOutDate}
              </Text>
              <View style={styles.badgesRow}>
                <StatusBadge spec={describeBookingStatusBadge(item.status)} />
                <StatusBadge
                  spec={describePaymentStatusBadge({
                    bookingPaymentStatus: item.paymentStatus,
                  })}
                />
              </View>
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: THEME.colors.background,
  },
  tabs: {
    flexDirection: 'row',
    padding: THEME.spacing.lg,
    gap: 8,
  },
  tabButton: {
    flex: 1,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.surfaceMuted,
  },
  tabButtonActive: {
    backgroundColor: THEME.colors.primary,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: THEME.colors.textSecondary,
  },
  tabTextActive: {
    color: THEME.colors.surface,
  },
  listContent: {
    paddingHorizontal: THEME.spacing.lg,
    paddingBottom: THEME.spacing.xl,
    gap: THEME.spacing.md,
  },
  card: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.lg,
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  refText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.colors.accentText,
  },
  totalText: {
    fontSize: 16,
    fontWeight: '700',
    color: THEME.colors.primary,
  },
  propertyName: {
    fontSize: 17,
    fontWeight: '700',
    color: THEME.colors.textPrimary,
  },
  roomName: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    marginTop: 2,
    marginBottom: THEME.spacing.sm,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
});
