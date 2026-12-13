import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { THEME } from '../theme/theme';

export const StateView: React.FC<{
  kind: 'loading' | 'error' | 'empty';
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}> = ({ kind, message, onRetry, retryLabel = 'Retry' }) => {
  return (
    <View style={styles.container} accessible accessibilityLiveRegion="polite">
      {kind === 'loading' ? (
        <ActivityIndicator size="large" color={THEME.colors.primary} />
      ) : null}
      <Text
        style={[
          styles.message,
          kind === 'error' ? styles.errorText : styles.neutralText,
        ]}
      >
        {message}
      </Text>
      {onRetry ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={retryLabel}
          onPress={onRetry}
          style={styles.button}
        >
          <Text style={styles.buttonText}>{retryLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: THEME.spacing.xl,
    backgroundColor: THEME.colors.background,
  },
  message: {
    marginTop: THEME.spacing.md,
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
  },
  errorText: {
    color: THEME.colors.error,
    fontWeight: '500',
  },
  neutralText: {
    color: THEME.colors.textSecondary,
  },
  button: {
    marginTop: THEME.spacing.lg,
    backgroundColor: THEME.colors.primary,
    paddingHorizontal: THEME.spacing.xl,
    paddingVertical: THEME.spacing.md,
    borderRadius: THEME.radii.md,
    minHeight: 44,
    justifyContent: 'center',
  },
  buttonText: {
    color: THEME.colors.surface,
    fontSize: 15,
    fontWeight: '600',
  },
});
