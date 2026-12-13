import React from 'react';
import {
  NavigationContainer,
  type NavigationContainerRefWithCurrent,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { NotificationResourceType } from '@keram/constants';
import type {
  HoldBookingResponseDTO,
  PublicPropertyDetailResponseDTO,
  PublicRoomTypeItemDTO,
} from '@keram/shared-types';
import { useAuth } from '../auth/AuthContext';
import { StateView } from '../components/StateView';
import { LoginScreen } from '../screens/LoginScreen';
import { PropertyListScreen } from '../screens/PropertyListScreen';
import { PropertyDetailsScreen } from '../screens/PropertyDetailsScreen';
import { DateGuestSelectionScreen } from '../screens/DateGuestSelectionScreen';
import { BookingReviewScreen } from '../screens/BookingReviewScreen';
import { BookingHistoryScreen } from '../screens/BookingHistoryScreen';
import { BookingDetailsScreen } from '../screens/BookingDetailsScreen';
import { NotificationCenterScreen } from '../screens/NotificationCenterScreen';
import { NotificationPreferencesScreen } from '../screens/NotificationPreferencesScreen';
import { THEME } from '../theme/theme';

export type RootStackParamList = {
  PropertyList: undefined;
  PropertyDetails: {
    propertyId: string;
    slug: string;
    initialName?: string;
  };
  DateGuestSelection: {
    property: PublicPropertyDetailResponseDTO;
    room: PublicRoomTypeItemDTO;
  };
  BookingReview: {
    property: PublicPropertyDetailResponseDTO;
    room: PublicRoomTypeItemDTO;
    holdResponse: HoldBookingResponseDTO;
  };
  BookingHistory: undefined;
  BookingDetails: {
    bookingId: string;
  };
  NotificationCenter:
    | {
        highlightResourceType?: NotificationResourceType;
        highlightResourceId?: string;
      }
    | undefined;
  NotificationPreferences: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();

export const AppNavigator: React.FC<{
  navigationRef: NavigationContainerRefWithCurrent<RootStackParamList>;
}> = ({ navigationRef }) => {
  const { status } = useAuth();

  if (status === 'loading') {
    return <StateView kind="loading" message="Restoring secure tourist session..." />;
  }

  if (status === 'unauthenticated') {
    return <LoginScreen />;
  }

  return (
    <NavigationContainer ref={navigationRef}>
      <Stack.Navigator
        initialRouteName="PropertyList"
        screenOptions={{
          headerStyle: { backgroundColor: THEME.colors.primary },
          headerTintColor: THEME.colors.surface,
          headerTitleStyle: { fontWeight: '700' },
          contentStyle: { backgroundColor: THEME.colors.background },
        }}
      >
        <Stack.Screen
          name="PropertyList"
          component={PropertyListScreen}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="PropertyDetails"
          component={PropertyDetailsScreen}
          options={({ route }) => ({
            title: route.params.initialName ?? 'Property Details',
          })}
        />
        <Stack.Screen
          name="DateGuestSelection"
          component={DateGuestSelectionScreen}
          options={{ title: 'Dates & Guests' }}
        />
        <Stack.Screen
          name="BookingReview"
          component={BookingReviewScreen}
          options={{ title: 'Review & Pay' }}
        />
        <Stack.Screen
          name="BookingHistory"
          component={BookingHistoryScreen}
          options={{ title: 'My Bookings' }}
        />
        <Stack.Screen
          name="BookingDetails"
          component={BookingDetailsScreen}
          options={{ title: 'Booking Details' }}
        />
        <Stack.Screen
          name="NotificationCenter"
          component={NotificationCenterScreen}
          options={{ title: 'Notifications' }}
        />
        <Stack.Screen
          name="NotificationPreferences"
          component={NotificationPreferencesScreen}
          options={{ title: 'Notification Settings' }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
};
