import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import type { NotificationPreferencesDTO } from '@keram/shared-types';
import { useAuth } from '../auth/AuthContext';
import { StateView } from '../components/StateView';
import { THEME } from '../theme/theme';

export const NotificationPreferencesScreen: React.FC = () => {
  const { apiClient } = useAuth();
  const [prefs, setPrefs] = useState<NotificationPreferencesDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPrefs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.notifications.getPreferences();
      setPrefs(res.data.preferences);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load notification preferences.'
      );
    } finally {
      setLoading(false);
    }
  }, [apiClient]);

  useEffect(() => {
    void loadPrefs();
  }, [loadPrefs]);

  const togglePreference = async (
    field: 'bookingUpdates' | 'paymentUpdates' | 'socialActivity',
    nextValue: boolean
  ) => {
    if (!prefs || saving) return;
    const previous = prefs;
    setPrefs({ ...prefs, [field]: nextValue });
    setSaving(true);
    setError(null);
    try {
      const res = await apiClient.notifications.updatePreferences({
        [field]: nextValue,
      });
      setPrefs(res.data.preferences);
    } catch (err) {
      setPrefs(previous);
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to save notification preference.'
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <StateView kind="loading" message="Loading notification preferences..." />;
  }

  if (error && !prefs) {
    return (
      <StateView kind="error" message={error} onRetry={() => void loadPrefs()} />
    );
  }

  if (!prefs) {
    return <StateView kind="empty" message="Preferences unavailable." />;
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.content}>
        {error ? (
          <View style={styles.errorBanner} accessible accessibilityRole="alert">
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <View style={styles.card}>
          <PreferenceRow
            label="Booking Updates"
            description="Stay confirmations and reservation updates."
            value={prefs.bookingUpdates}
            disabled={saving}
            onValueChange={(v) => void togglePreference('bookingUpdates', v)}
          />
          <View style={styles.divider} />
          <PreferenceRow
            label="Payment Updates"
            description="Payment capture confirmations and retry alerts."
            value={prefs.paymentUpdates}
            disabled={saving}
            onValueChange={(v) => void togglePreference('paymentUpdates', v)}
          />
          <View style={styles.divider} />
          <PreferenceRow
            label="Social Activity"
            description="New followers, likes, and comments on your stories."
            value={prefs.socialActivity}
            disabled={saving}
            onValueChange={(v) => void togglePreference('socialActivity', v)}
          />
        </View>

        <View style={styles.noteCard}>
          <Text style={styles.noteTitle}>Essential Security &amp; Payment Alerts</Text>
          <Text style={styles.noteBody}>
            Critical account security and late-payment reconciliation notices remain enabled automatically so you never miss urgent action items.
          </Text>
        </View>

        {saving ? (
          <ActivityIndicator
            color={THEME.colors.primary}
            style={styles.savingIndicator}
          />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};

const PreferenceRow: React.FC<{
  label: string;
  description: string;
  value: boolean;
  disabled: boolean;
  onValueChange: (val: boolean) => void;
}> = ({ label, description, value, disabled, onValueChange }) => (
  <View style={styles.prefRow}>
    <View style={styles.prefText}>
      <Text style={styles.prefLabel}>{label}</Text>
      <Text style={styles.prefDesc}>{description}</Text>
    </View>
    <Switch
      accessibilityLabel={label}
      value={value}
      disabled={disabled}
      onValueChange={onValueChange}
      trackColor={{ false: THEME.colors.surfaceMuted, true: THEME.colors.secondary }}
      thumbColor={value ? THEME.colors.primary : '#F4F4F5'}
    />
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
  errorBanner: {
    backgroundColor: '#FEE2E2',
    borderRadius: THEME.radii.md,
    padding: THEME.spacing.md,
  },
  errorText: {
    color: THEME.colors.error,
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
  prefRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  prefText: {
    flex: 1,
  },
  prefLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: THEME.colors.textPrimary,
  },
  prefDesc: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: THEME.colors.border,
    marginVertical: THEME.spacing.md,
  },
  noteCard: {
    backgroundColor: THEME.colors.secondarySoft,
    borderRadius: THEME.radii.md,
    padding: THEME.spacing.md,
    borderWidth: 1,
    borderColor: THEME.colors.secondary,
  },
  noteTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.colors.primary,
    marginBottom: 4,
  },
  noteBody: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    lineHeight: 19,
  },
  savingIndicator: {
    marginTop: THEME.spacing.sm,
  },
});
