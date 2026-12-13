import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import { useAuth } from '../auth/AuthContext';
import { secureStorage } from '../auth/secure-storage';
import {
  defaultMobileNotificationAdapter,
  type ForegroundNotificationEvent,
  type PushPermissionStatus,
} from '../services/notifications.adapter';
import {
  MobileNotificationCoordinator,
  type DeepLinkRouteAction,
} from './notification-coordinator';
import type { RootStackParamList } from '../navigation/AppNavigator';

export interface NotificationContextValue {
  unreadCount: number;
  permissionStatus: PushPermissionStatus;
  showRationalePrompt: boolean;
  foregroundAlert: ForegroundNotificationEvent | null;
  dismissRationale: () => Promise<void>;
  enableNotifications: () => Promise<PushPermissionStatus>;
  dismissForegroundAlert: () => void;
  openForegroundAlert: () => void;
  refreshUnreadCount: () => Promise<void>;
  updateUnreadCountLocally: (nextCount: number) => Promise<void>;
  navigateFromNotificationData: (
    data: Record<string, unknown>,
    dedupId?: string
  ) => boolean;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

export const NotificationProvider: React.FC<{
  navigationRef: NavigationContainerRefWithCurrent<RootStackParamList>;
  children: React.ReactNode;
}> = ({ navigationRef, children }) => {
  const { status, apiClient } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const [permissionStatus, setPermissionStatus] =
    useState<PushPermissionStatus>('undetermined');
  const [showRationalePrompt, setShowRationalePrompt] = useState(false);
  const [foregroundAlert, setForegroundAlert] =
    useState<ForegroundNotificationEvent | null>(null);

  const coordinator = useMemo(
    () =>
      new MobileNotificationCoordinator(
        apiClient,
        defaultMobileNotificationAdapter,
        secureStorage
      ),
    [apiClient]
  );

  const pendingActionRef = useRef<DeepLinkRouteAction | null>(null);
  const [hasPendingNavigation, setHasPendingNavigation] = useState(false);

  const dispatchRouteAction = useCallback(
    (action: DeepLinkRouteAction) => {
      if (!navigationRef.isReady()) {
        pendingActionRef.current = action;
        setHasPendingNavigation(true);
        return;
      }

      if (action.screen === 'BookingDetails') {
        navigationRef.navigate('BookingDetails', action.params);
      } else {
        navigationRef.navigate('NotificationCenter', action.params);
      }
    },
    [navigationRef]
  );

  const navigateFromNotificationData = useCallback(
    (data: Record<string, unknown>, dedupId?: string): boolean => {
      const action = coordinator.resolveNavigationTarget(data, dedupId);
      if (!action) return false;
      dispatchRouteAction(action);
      return true;
    },
    [coordinator, dispatchRouteAction]
  );

  const updateUnreadCountLocally = useCallback(
    async (nextCount: number) => {
      const safeCount = Math.max(0, nextCount);
      setUnreadCount(safeCount);
      await coordinator.syncAppBadge(safeCount);
    },
    [coordinator]
  );

  const refreshUnreadCount = useCallback(async () => {
    if (status !== 'authenticated') return;
    try {
      const res = await apiClient.notifications.getUnreadCount();
      await updateUnreadCountLocally(res.data.unreadCount);
    } catch {
      // Retain existing count if transient offline error
    }
  }, [apiClient, status, updateUnreadCountLocally]);

  useEffect(() => {
    defaultMobileNotificationAdapter.configureForegroundHandler();
  }, []);

  useEffect(() => {
    if (status !== 'authenticated') {
      setUnreadCount(0);
      setShowRationalePrompt(false);
      setForegroundAlert(null);
      coordinator.resetNavigationDedup();
      void coordinator.syncAppBadge(0);
      return;
    }

    let mounted = true;

    const bootstrapNotifications = async () => {
      await refreshUnreadCount();
      const { shouldPrompt, status: permStatus } =
        await coordinator.shouldShowPermissionRationale();
      if (!mounted) return;
      setPermissionStatus(permStatus);
      setShowRationalePrompt(shouldPrompt);

      if (permStatus === 'granted' || permStatus === 'provisional') {
        await coordinator.registerCurrentDeviceToken();
      }

      const initialResponse =
        await defaultMobileNotificationAdapter.getLastNotificationResponse();
      if (mounted && initialResponse) {
        navigateFromNotificationData(
          initialResponse.data,
          initialResponse.notificationId
        );
      }
    };

    void bootstrapNotifications();

    const unsubToken = defaultMobileNotificationAdapter.addPushTokenListener(
      (newToken) => {
        void coordinator.registerCurrentDeviceToken(newToken);
      }
    );

    const unsubForeground =
      defaultMobileNotificationAdapter.addNotificationReceivedListener(
        (event) => {
          setForegroundAlert(event);
          void refreshUnreadCount();
        }
      );

    const unsubResponse =
      defaultMobileNotificationAdapter.addNotificationResponseListener(
        (event) => {
          navigateFromNotificationData(event.data, event.notificationId);
          void refreshUnreadCount();
        }
      );

    return () => {
      mounted = false;
      unsubToken();
      unsubForeground();
      unsubResponse();
    };
  }, [status, coordinator, navigateFromNotificationData, refreshUnreadCount]);

  // Flush queued cold-start navigation once NavigationContainer mounts (idle otherwise)
  useEffect(() => {
    if (!hasPendingNavigation) return;
    const timer = setInterval(() => {
      if (pendingActionRef.current && navigationRef.isReady()) {
        const action = pendingActionRef.current;
        pendingActionRef.current = null;
        setHasPendingNavigation(false);
        dispatchRouteAction(action);
      }
    }, 100);
    return () => clearInterval(timer);
  }, [hasPendingNavigation, dispatchRouteAction, navigationRef]);

  const dismissRationale = useCallback(async () => {
    await coordinator.dismissPermissionRationale();
    setShowRationalePrompt(false);
  }, [coordinator]);

  const enableNotifications = useCallback(async () => {
    const { permission } = await coordinator.requestPermissionAndRegister();
    setPermissionStatus(permission);
    setShowRationalePrompt(false);
    return permission;
  }, [coordinator]);

  const dismissForegroundAlert = useCallback(() => {
    setForegroundAlert(null);
  }, []);

  const openForegroundAlert = useCallback(() => {
    if (!foregroundAlert) return;
    const data = foregroundAlert.data;
    setForegroundAlert(null);
    navigateFromNotificationData(data, `fg_${Date.now()}`);
  }, [foregroundAlert, navigateFromNotificationData]);

  const value = useMemo<NotificationContextValue>(
    () => ({
      unreadCount,
      permissionStatus,
      showRationalePrompt,
      foregroundAlert,
      dismissRationale,
      enableNotifications,
      dismissForegroundAlert,
      openForegroundAlert,
      refreshUnreadCount,
      updateUnreadCountLocally,
      navigateFromNotificationData,
    }),
    [
      unreadCount,
      permissionStatus,
      showRationalePrompt,
      foregroundAlert,
      dismissRationale,
      enableNotifications,
      dismissForegroundAlert,
      openForegroundAlert,
      refreshUnreadCount,
      updateUnreadCountLocally,
      navigateFromNotificationData,
    ]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
};

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used inside NotificationProvider');
  }
  return ctx;
}
