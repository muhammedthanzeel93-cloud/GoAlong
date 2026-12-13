import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  NOTIFICATION_CATEGORIES,
  type NotificationCategory,
} from '@keram/constants';
import type { NotificationItemDTO } from '@keram/shared-types';
import { useAuth } from '../auth/AuthContext';
import { useNotifications } from '../notifications/NotificationContext';
import { StateView } from '../components/StateView';
import { THEME } from '../theme/theme';
import { deriveScreenUiState } from './screen-state.helpers';
import type { RootStackParamList } from '../navigation/AppNavigator';

type Props = NativeStackScreenProps<RootStackParamList, 'NotificationCenter'>;

function categoryGlyph(category: NotificationCategory): string {
  switch (category) {
    case NOTIFICATION_CATEGORIES.BOOKING:
      return 'RES';
    case NOTIFICATION_CATEGORIES.PAYMENT:
      return 'PAY';
    case NOTIFICATION_CATEGORIES.SOCIAL:
      return 'SOC';
    case NOTIFICATION_CATEGORIES.SECURITY:
    default:
      return 'SEC';
  }
}

export const NotificationCenterScreen: React.FC<Props> = ({ route, navigation }) => {
  const { apiClient } = useAuth();
  const {
    unreadCount,
    updateUnreadCountLocally,
    navigateFromNotificationData,
  } = useNotifications();

  const highlightId = route.params?.highlightResourceId;

  const [items, setItems] = useState<NotificationItemDTO[]>([]);
  const [page, setPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchNotifications = useCallback(
    async (targetPage: number, mode: 'initial' | 'refresh' | 'more') => {
      if (mode === 'initial') setLoading(true);
      if (mode === 'refresh') setRefreshing(true);
      if (mode === 'more') setLoadingMore(true);
      setError(null);

      try {
        const res = await apiClient.notifications.list({
          page: targetPage,
          limit: 20,
          unreadOnly: unreadOnly ? true : undefined,
        });
        setPage(targetPage);
        setHasNextPage(res.data.pagination.hasNextPage);
        await updateUnreadCountLocally(res.data.unreadCount);
        setItems((prev) =>
          targetPage === 1 ? res.data.items : [...prev, ...res.data.items]
        );
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Unable to load notifications.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [apiClient, unreadOnly, updateUnreadCountLocally]
  );

  useEffect(() => {
    void fetchNotifications(1, 'initial');
  }, [fetchNotifications]);

  const handleMarkRead = async (item: NotificationItemDTO) => {
    if (!item.readAt) {
      try {
        const res = await apiClient.notifications.markRead(item.id);
        setItems((prev) =>
          prev.map((row) => (row.id === item.id ? res.data.notification : row))
        );
        await updateUnreadCountLocally(Math.max(0, unreadCount - 1));
      } catch {
        // Keep current state safely
      }
    }

    if (
      item.dataPayload.category !== NOTIFICATION_CATEGORIES.SOCIAL
    ) {
      navigateFromNotificationData(
        item.dataPayload as unknown as Record<string, unknown>,
        `inbox_${item.id}`
      );
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiClient.notifications.markAllRead();
      const nowIso = new Date().toISOString();
      setItems((prev) =>
        unreadOnly
          ? []
          : prev.map((row) => ({ ...row, readAt: row.readAt ?? nowIso }))
      );
      await updateUnreadCountLocally(0);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to mark notifications read.'
      );
    }
  };

  const handleDelete = async (notificationId: string, wasUnread: boolean) => {
    try {
      await apiClient.notifications.delete(notificationId);
      setItems((prev) => prev.filter((row) => row.id !== notificationId));
      if (wasUnread) {
        await updateUnreadCountLocally(Math.max(0, unreadCount - 1));
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to delete notification.'
      );
    }
  };

  const uiState = deriveScreenUiState({
    loading,
    error,
    itemCount: items.length,
    loadingMessage: 'Loading notifications...',
    emptyMessage: unreadOnly
      ? 'No unread notifications right now.'
      : 'Your notification inbox is empty.',
  });

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.toolbar}>
        <View style={styles.filterRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="All notifications"
            onPress={() => setUnreadOnly(false)}
            style={[styles.filterBtn, !unreadOnly && styles.filterBtnActive]}
          >
            <Text
              style={[
                styles.filterText,
                !unreadOnly && styles.filterTextActive,
              ]}
            >
              All
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Unread notifications only"
            onPress={() => setUnreadOnly(true)}
            style={[styles.filterBtn, unreadOnly && styles.filterBtnActive]}
          >
            <Text
              style={[styles.filterText, unreadOnly && styles.filterTextActive]}
            >
              Unread ({unreadCount})
            </Text>
          </Pressable>
        </View>

        <View style={styles.actionsRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Notification preferences"
            onPress={() => navigation.navigate('NotificationPreferences')}
            style={styles.actionChip}
          >
            <Text style={styles.actionChipText}>Settings</Text>
          </Pressable>
          {unreadCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mark all notifications as read"
              onPress={() => void handleMarkAllRead()}
              style={styles.actionChip}
            >
              <Text style={styles.actionChipText}>Mark All Read</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {uiState.kind !== 'ready' ? (
        <StateView
          kind={uiState.kind}
          message={uiState.message}
          onRetry={() => void fetchNotifications(1, 'initial')}
        />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void fetchNotifications(1, 'refresh')}
              tintColor={THEME.colors.primary}
            />
          }
          onEndReached={() => {
            if (hasNextPage && !loadingMore) {
              void fetchNotifications(page + 1, 'more');
            }
          }}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator
                style={styles.loaderMore}
                color={THEME.colors.primary}
              />
            ) : null
          }
          contentContainerStyle={styles.listContent}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={5}
          removeClippedSubviews
          renderItem={({ item }) => {
            const isUnread = item.readAt === null;
            const isHighlighted =
              Boolean(highlightId) && item.relatedResourceId === highlightId;

            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${item.title}. ${item.body}`}
                onPress={() => void handleMarkRead(item)}
                style={[
                  styles.card,
                  isUnread && styles.cardUnread,
                  isHighlighted && styles.cardHighlight,
                ]}
              >
                <View style={styles.cardRow}>
                  <View style={styles.iconPill}>
                    <Text style={styles.iconText}>
                      {categoryGlyph(item.category)}
                    </Text>
                  </View>
                  <View style={styles.cardBody}>
                    <View style={styles.titleRow}>
                      <Text style={styles.title}>{item.title}</Text>
                      {isUnread ? <View style={styles.unreadDot} /> : null}
                    </View>
                    <Text style={styles.body}>{item.body}</Text>
                    <Text style={styles.timestamp}>
                      {new Date(item.createdAt).toLocaleString()}
                    </Text>
                  </View>
                </View>

                <View style={styles.cardActions}>
                  {isUnread ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Mark ${item.title} as read`}
                      onPress={() => void handleMarkRead(item)}
                      style={styles.linkBtn}
                    >
                      <Text style={styles.linkText}>Mark Read</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${item.title}`}
                    onPress={() => void handleDelete(item.id, isUnread)}
                    style={styles.linkBtn}
                  >
                    <Text style={styles.deleteText}>Delete</Text>
                  </Pressable>
                </View>
              </Pressable>
            );
          }}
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
  toolbar: {
    paddingHorizontal: THEME.spacing.lg,
    paddingVertical: THEME.spacing.sm,
    gap: 8,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  filterBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: THEME.radii.md,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: THEME.colors.surfaceMuted,
  },
  filterBtnActive: {
    backgroundColor: THEME.colors.primary,
  },
  filterText: {
    fontWeight: '600',
    fontSize: 13,
    color: THEME.colors.textSecondary,
  },
  filterTextActive: {
    color: THEME.colors.surface,
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  actionChip: {
    backgroundColor: THEME.colors.secondarySoft,
    borderWidth: 1,
    borderColor: THEME.colors.secondary,
    borderRadius: THEME.radii.md,
    paddingHorizontal: 12,
    minHeight: 40,
    justifyContent: 'center',
  },
  actionChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.primary,
  },
  listContent: {
    padding: THEME.spacing.lg,
    gap: THEME.spacing.md,
  },
  card: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radii.lg,
    padding: THEME.spacing.md,
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  cardUnread: {
    borderColor: THEME.colors.primary,
    backgroundColor: '#F3FBF7',
  },
  cardHighlight: {
    borderColor: THEME.colors.accent,
    borderWidth: 2,
  },
  cardRow: {
    flexDirection: 'row',
    gap: 12,
  },
  iconPill: {
    width: 40,
    height: 40,
    borderRadius: THEME.radii.md,
    backgroundColor: THEME.colors.secondarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.colors.primary,
  },
  cardBody: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: THEME.colors.textPrimary,
    flex: 1,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: THEME.colors.primary,
    marginLeft: 8,
  },
  body: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    marginTop: 4,
    lineHeight: 19,
  },
  timestamp: {
    fontSize: 11,
    color: THEME.colors.textMuted,
    marginTop: 6,
  },
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 16,
    marginTop: 8,
  },
  linkBtn: {
    minHeight: 36,
    justifyContent: 'center',
  },
  linkText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.primary,
  },
  deleteText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.error,
  },
  loaderMore: {
    marginVertical: THEME.spacing.md,
  },
});
