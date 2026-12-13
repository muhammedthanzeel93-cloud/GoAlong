import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { BadgeDisplaySpec } from '../screens/screen-state.helpers';
import { THEME } from '../theme/theme';

export const StatusBadge: React.FC<{ spec: BadgeDisplaySpec }> = ({ spec }) => {
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={spec.accessibilityLabel}
      style={[styles.badge, { backgroundColor: spec.backgroundColor }]}
    >
      <Text style={[styles.text, { color: spec.textColor }]}>{spec.label}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    borderRadius: THEME.radii.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: 12,
    fontWeight: '600',
  },
});
