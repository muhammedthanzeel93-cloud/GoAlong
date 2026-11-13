import React from 'react';
import { StyleSheet, Text, View, SafeAreaView } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { DESIGN_TOKENS } from '@keram/constants';

export default function App() {
  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <View style={styles.card}>
        <Text style={styles.title}>Kerala Tourism</Text>
        <Text style={styles.subtitle}>God&apos;s Own Country • Mobile Companion</Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>Kerala Nature + Premium Travel</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DESIGN_TOKENS.COLORS.SURFACE_WARM_CREAM,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    backgroundColor: DESIGN_TOKENS.COLORS.SURFACE_WHITE,
    borderRadius: 16,
    padding: 24,
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    shadowColor: DESIGN_TOKENS.COLORS.PRIMARY_FOREST_GREEN,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: DESIGN_TOKENS.COLORS.PRIMARY_FOREST_GREEN,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    color: DESIGN_TOKENS.COLORS.TEXT_SECONDARY,
    textAlign: 'center',
    marginBottom: 20,
  },
  badge: {
    backgroundColor: DESIGN_TOKENS.COLORS.SECONDARY_LIGHT,
    borderRadius: 9999,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: DESIGN_TOKENS.COLORS.SECONDARY_NATURE_GREEN,
  },
  badgeText: {
    color: DESIGN_TOKENS.COLORS.PRIMARY_FOREST_GREEN,
    fontSize: 12,
    fontWeight: '600',
  },
});
