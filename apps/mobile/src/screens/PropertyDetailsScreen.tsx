import React, { useCallback, useEffect, useState } from 'react';
import {
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type {
  PublicPropertyDetailResponseDTO,
  PublicRoomTypeItemDTO,
} from '@keram/shared-types';
import { useAuth } from '../auth/AuthContext';
import { StateView } from '../components/StateView';
import { THEME } from '../theme/theme';
import { formatPaiseToINR } from '../utils/mobile-date.util';
import type { RootStackParamList } from '../navigation/AppNavigator';

type Props = NativeStackScreenProps<RootStackParamList, 'PropertyDetails'>;

export const PropertyDetailsScreen: React.FC<Props> = ({ route, navigation }) => {
  const { propertyId, slug } = route.params;
  const { apiClient } = useAuth();

  const [property, setProperty] = useState<PublicPropertyDetailResponseDTO | null>(null);
  const [rooms, setRooms] = useState<PublicRoomTypeItemDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDetails = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [propRes, roomsRes] = await Promise.all([
        apiClient.properties.getBySlug(slug),
        apiClient.properties.listRooms(propertyId, { page: 1, limit: 20 }),
      ]);
      setProperty(propRes.data);
      setRooms(roomsRes.data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load property details.');
    } finally {
      setLoading(false);
    }
  }, [apiClient, propertyId, slug]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  if (loading) {
    return <StateView kind="loading" message="Loading property & rooms..." />;
  }

  if (error || !property) {
    return (
      <StateView
        kind="error"
        message={error ?? 'Property not found.'}
        onRetry={() => void loadDetails()}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        {property.coverMedia?.url ? (
          <Image source={{ uri: property.coverMedia.url }} style={styles.heroImage} />
        ) : null}

        {property.galleryMedia.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.galleryStrip}>
            {property.galleryMedia.map((media) => (
              <Image key={media.id} source={{ uri: media.url }} style={styles.galleryThumb} />
            ))}
          </ScrollView>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.locationText}>
            {property.address}, {property.city}, {property.district}
          </Text>
          <Text style={styles.title}>{property.name}</Text>
          <Text style={styles.description}>{property.description}</Text>

          {property.facilities.length > 0 ? (
            <View style={styles.chipsWrap}>
              {property.facilities.map((facility) => (
                <View key={facility} style={styles.chip}>
                  <Text style={styles.chipText}>{facility.replace(/_/g, ' ')}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionHeading}>Available Room Types</Text>
          {rooms.length === 0 ? (
            <Text style={styles.emptyRooms}>
              No active room types are currently available at this property.
            </Text>
          ) : (
            rooms.map((room) => (
              <View key={room.id} style={styles.roomCard}>
                <Text style={styles.roomName}>{room.name}</Text>
                <Text style={styles.roomMeta}>
                  {room.roomCategory.replace(/_/g, ' ')} • Up to {room.maxOccupancy} guests (
                  {room.maxAdults} adults, {room.maxChildren} children) • {room.bedConfiguration}
                </Text>
                <Text style={styles.roomDesc}>{room.description}</Text>

                <View style={styles.roomFooter}>
                  <View>
                    <Text style={styles.rateText}>{formatPaiseToINR(room.basePricePaise)}</Text>
                    <Text style={styles.rateUnit}>
                      {room.pricingUnit.replace(/_/g, ' ').toLowerCase()}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Book ${room.name}`}
                    onPress={() =>
                      navigation.navigate('DateGuestSelection', {
                        property,
                        room,
                      })
                    }
                    style={styles.bookButton}
                  >
                    <Text style={styles.bookButtonText}>Book Room</Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: THEME.colors.background,
  },
  content: {
    paddingBottom: THEME.spacing.xl,
  },
  heroImage: {
    width: '100%',
    height: 220,
  },
  galleryStrip: {
    paddingHorizontal: THEME.spacing.lg,
    paddingTop: THEME.spacing.sm,
  },
  galleryThumb: {
    width: 110,
    height: 75,
    borderRadius: THEME.radii.sm,
    marginRight: 8,
  },
  section: {
    paddingHorizontal: THEME.spacing.lg,
    paddingTop: THEME.spacing.lg,
  },
  locationText: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.colors.accentText,
    marginBottom: 4,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: THEME.colors.primary,
    marginBottom: 8,
  },
  description: {
    fontSize: 15,
    color: THEME.colors.textSecondary,
    lineHeight: 22,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: THEME.spacing.md,
  },
  chip: {
    backgroundColor: THEME.colors.secondarySoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: THEME.radii.full,
  },
  chipText: {
    fontSize: 12,
    color: THEME.colors.primary,
    fontWeight: '600',
  },
  sectionHeading: {
    fontSize: 18,
    fontWeight: '700',
    color: THEME.colors.textPrimary,
    marginBottom: THEME.spacing.md,
  },
  emptyRooms: {
    fontSize: 14,
    color: THEME.colors.textSecondary,
  },
  roomCard: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.lg,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    marginBottom: THEME.spacing.md,
  },
  roomName: {
    fontSize: 17,
    fontWeight: '700',
    color: THEME.colors.textPrimary,
  },
  roomMeta: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
    marginTop: 4,
    marginBottom: 6,
  },
  roomDesc: {
    fontSize: 14,
    color: THEME.colors.textSecondary,
    lineHeight: 20,
    marginBottom: THEME.spacing.md,
  },
  roomFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rateText: {
    fontSize: 18,
    fontWeight: '700',
    color: THEME.colors.primary,
  },
  rateUnit: {
    fontSize: 12,
    color: THEME.colors.textMuted,
  },
  bookButton: {
    backgroundColor: THEME.colors.primary,
    borderRadius: THEME.radii.md,
    paddingHorizontal: 18,
    minHeight: 44,
    justifyContent: 'center',
  },
  bookButtonText: {
    color: THEME.colors.surface,
    fontWeight: '600',
    fontSize: 15,
  },
});
