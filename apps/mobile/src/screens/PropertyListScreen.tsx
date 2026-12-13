import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { PublicPropertyListItemDTO } from '@keram/shared-types';
import { useAuth } from '../auth/AuthContext';
import { useNotifications } from '../notifications/NotificationContext';
import { secureStorage } from '../auth/secure-storage';
import { defaultRazorpayCheckoutAdapter } from '../services/razorpay.adapter';
import { BookingFlowController } from '../state/booking-flow.controller';
import { StateView } from '../components/StateView';
import { THEME } from '../theme/theme';
import { deriveScreenUiState } from './screen-state.helpers';
import type { RootStackParamList } from '../navigation/AppNavigator';

type Props = NativeStackScreenProps<RootStackParamList, 'PropertyList'>;

export const PropertyListScreen: React.FC<Props> = ({ navigation }) => {
  const { apiClient, profileName, logout } = useAuth();
  const {
    unreadCount,
    showRationalePrompt,
    foregroundAlert,
    dismissRationale,
    enableNotifications,
    dismissForegroundAlert,
    openForegroundAlert,
  } = useNotifications();
  const [items, setItems] = useState<PublicPropertyListItemDTO[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingRecoveryBookingId, setPendingRecoveryBookingId] = useState<string | null>(null);

  const flowController = useMemo(
    () => new BookingFlowController(apiClient, defaultRazorpayCheckoutAdapter, secureStorage),
    [apiClient]
  );

  const loadProperties = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.properties.listPublic({
        page: 1,
        limit: 20,
        search: search.trim() || undefined,
      });
      setItems(res.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load properties.');
    } finally {
      setLoading(false);
    }
  }, [apiClient, search]);

  useEffect(() => {
    void loadProperties();
  }, [loadProperties]);

  useEffect(() => {
    const checkRecovery = async () => {
      const pointer = await flowController.getRecoveryPointer();
      if (pointer) {
        setPendingRecoveryBookingId(pointer.bookingId);
      } else {
        setPendingRecoveryBookingId(null);
      }
    };
    const unsub = navigation.addListener('focus', () => {
      void checkRecovery();
    });
    void checkRecovery();
    return unsub;
  }, [flowController, navigation]);

  const uiState = deriveScreenUiState({
    loading,
    error,
    itemCount: items.length,
    loadingMessage: 'Finding verified stays in Kerala...',
    emptyMessage: 'No published stays matched your search.',
  });

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <View style={styles.headerTextGroup}>
          <Text style={styles.greeting}>Welcome, {profileName ?? 'Traveller'}</Text>
          <Text style={styles.headerTitle}>Verified Kerala Stays</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Notifications, ${unreadCount} unread`}
            onPress={() => navigation.navigate('NotificationCenter')}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>
              {unreadCount > 0 ? `Alerts (${unreadCount})` : 'Alerts'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="My Bookings"
            onPress={() => navigation.navigate('BookingHistory')}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>Bookings</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Log out"
            onPress={() => void logout()}
            style={styles.logoutButton}
          >
            <Text style={styles.logoutText}>Sign Out</Text>
          </Pressable>
        </View>
      </View>

      {foregroundAlert ? (
        <View style={styles.foregroundBanner} accessible accessibilityRole="alert">
          <Pressable
            accessibilityRole="button"
            onPress={openForegroundAlert}
            style={styles.foregroundBody}
          >
            <Text style={styles.foregroundTitle}>
              {foregroundAlert.title ?? 'New Notification'}
            </Text>
            {foregroundAlert.body ? (
              <Text style={styles.foregroundText}>{foregroundAlert.body}</Text>
            ) : null}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss notification banner"
            onPress={dismissForegroundAlert}
            style={styles.dismissBtn}
          >
            <Text style={styles.dismissText}>Dismiss</Text>
          </Pressable>
        </View>
      ) : null}

      {showRationalePrompt ? (
        <View style={styles.rationaleCard}>
          <Text style={styles.rationaleTitle}>Stay Updated on Your Trips</Text>
          <Text style={styles.rationaleSubtitle}>
            Enable push notifications for instant booking confirmations, payment alerts, and Kerala travel updates.
          </Text>
          <View style={styles.rationaleActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Not now"
              onPress={() => void dismissRationale()}
              style={styles.rationaleSkipBtn}
            >
              <Text style={styles.rationaleSkipText}>Not Now</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Enable push notifications"
              onPress={() => void enableNotifications()}
              style={styles.rationaleEnableBtn}
            >
              <Text style={styles.rationaleEnableText}>Enable Alerts</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {pendingRecoveryBookingId ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Check interrupted booking payment status"
          onPress={() =>
            navigation.navigate('BookingDetails', { bookingId: pendingRecoveryBookingId })
          }
          style={styles.recoveryBanner}
        >
          <Text style={styles.recoveryTitle}>Active Checkout Detected</Text>
          <Text style={styles.recoverySubtitle}>
            Tap to fetch authoritative booking &amp; payment status before starting a new booking.
          </Text>
        </Pressable>
      ) : null}

      <View style={styles.searchRow}>
        <TextInput
          accessibilityLabel="Search properties"
          placeholder="Search resort, villa, Munnar, Alappuzha..."
          placeholderTextColor={THEME.colors.textMuted}
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={() => void loadProperties()}
          returnKeyType="search"
          style={styles.searchInput}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Search stays"
          onPress={() => void loadProperties()}
          style={styles.searchButton}
        >
          <Text style={styles.searchButtonText}>Go</Text>
        </Pressable>
      </View>

      {uiState.kind !== 'ready' ? (
        <StateView kind={uiState.kind} message={uiState.message} onRetry={() => void loadProperties()} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`View ${item.name} in ${item.district}`}
              onPress={() =>
                navigation.navigate('PropertyDetails', {
                  propertyId: item.id,
                  slug: item.slug,
                  initialName: item.name,
                })
              }
              style={styles.card}
            >
              {item.coverMedia?.url ? (
                <Image source={{ uri: item.coverMedia.url }} style={styles.coverImage} />
              ) : (
                <View style={styles.coverPlaceholder}>
                  <Text style={styles.coverPlaceholderText}>{item.propertyType}</Text>
                </View>
              )}
              <View style={styles.cardBody}>
                <Text style={styles.districtLabel}>
                  {item.city}, {item.district}
                </Text>
                <Text style={styles.propertyName}>{item.name}</Text>
                <Text numberOfLines={2} style={styles.propertyDesc}>
                  {item.shortDescription}
                </Text>
                <Text style={styles.verifiedTag}>Verified Partner • {item.business.businessName}</Text>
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: THEME.spacing.lg,
    paddingTop: THEME.spacing.md,
    paddingBottom: THEME.spacing.sm,
  },
  headerTextGroup: {
    flex: 1,
    paddingRight: THEME.spacing.sm,
  },
  greeting: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: THEME.colors.primary,
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  secondaryButton: {
    backgroundColor: THEME.colors.secondarySoft,
    paddingHorizontal: 12,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: THEME.radii.md,
    borderWidth: 1,
    borderColor: THEME.colors.secondary,
  },
  secondaryButtonText: {
    color: THEME.colors.primary,
    fontWeight: '600',
    fontSize: 13,
  },
  logoutButton: {
    backgroundColor: THEME.colors.surfaceMuted,
    paddingHorizontal: 12,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: THEME.radii.md,
  },
  logoutText: {
    color: THEME.colors.textPrimary,
    fontWeight: '600',
    fontSize: 13,
  },
  recoveryBanner: {
    marginHorizontal: THEME.spacing.lg,
    marginBottom: THEME.spacing.sm,
    backgroundColor: '#FEF3C7',
    borderRadius: THEME.radii.md,
    padding: THEME.spacing.md,
    borderWidth: 1,
    borderColor: THEME.colors.warning,
  },
  recoveryTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.colors.accentText,
  },
  recoverySubtitle: {
    fontSize: 12,
    color: THEME.colors.textPrimary,
    marginTop: 2,
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: THEME.spacing.lg,
    paddingVertical: THEME.spacing.sm,
  },
  searchInput: {
    flex: 1,
    backgroundColor: THEME.colors.surface,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    borderRadius: THEME.radii.md,
    paddingHorizontal: THEME.spacing.md,
    minHeight: 44,
    fontSize: 14,
    color: THEME.colors.textPrimary,
  },
  searchButton: {
    backgroundColor: THEME.colors.primary,
    borderRadius: THEME.radii.md,
    paddingHorizontal: 16,
    minHeight: 44,
    justifyContent: 'center',
  },
  searchButtonText: {
    color: THEME.colors.surface,
    fontWeight: '600',
  },
  listContent: {
    padding: THEME.spacing.lg,
    gap: THEME.spacing.md,
  },
  card: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radii.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  coverImage: {
    width: '100%',
    height: 160,
  },
  coverPlaceholder: {
    width: '100%',
    height: 120,
    backgroundColor: THEME.colors.secondarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  coverPlaceholderText: {
    color: THEME.colors.primary,
    fontWeight: '700',
  },
  cardBody: {
    padding: THEME.spacing.lg,
  },
  districtLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.accentText,
    marginBottom: 4,
  },
  propertyName: {
    fontSize: 18,
    fontWeight: '700',
    color: THEME.colors.textPrimary,
    marginBottom: 4,
  },
  propertyDesc: {
    fontSize: 14,
    color: THEME.colors.textSecondary,
    lineHeight: 20,
  },
  verifiedTag: {
    marginTop: THEME.spacing.sm,
    fontSize: 12,
    color: THEME.colors.primary,
    fontWeight: '600',
  },
  foregroundBanner: {
    marginHorizontal: THEME.spacing.lg,
    marginBottom: THEME.spacing.sm,
    backgroundColor: THEME.colors.secondarySoft,
    borderRadius: THEME.radii.md,
    padding: THEME.spacing.md,
    borderWidth: 1,
    borderColor: THEME.colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  foregroundBody: {
    flex: 1,
  },
  foregroundTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.colors.primary,
  },
  foregroundText: {
    fontSize: 12,
    color: THEME.colors.textPrimary,
    marginTop: 2,
  },
  dismissBtn: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  dismissText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.textSecondary,
  },
  rationaleCard: {
    marginHorizontal: THEME.spacing.lg,
    marginBottom: THEME.spacing.sm,
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radii.md,
    padding: THEME.spacing.md,
    borderWidth: 1,
    borderColor: THEME.colors.secondary,
  },
  rationaleTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.colors.primary,
  },
  rationaleSubtitle: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
    marginTop: 4,
    lineHeight: 18,
  },
  rationaleActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: THEME.spacing.sm,
  },
  rationaleSkipBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  rationaleSkipText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.colors.textSecondary,
  },
  rationaleEnableBtn: {
    backgroundColor: THEME.colors.primary,
    borderRadius: THEME.radii.md,
    minHeight: 40,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  rationaleEnableText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.colors.surface,
  },
});
