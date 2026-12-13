import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { createNavigationContainerRef } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from './src/auth/AuthContext';
import { NotificationProvider } from './src/notifications/NotificationContext';
import { AppNavigator, type RootStackParamList } from './src/navigation/AppNavigator';

const navigationRef = createNavigationContainerRef<RootStackParamList>();

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <NotificationProvider navigationRef={navigationRef}>
          <StatusBar style="dark" />
          <AppNavigator navigationRef={navigationRef} />
        </NotificationProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
