export interface ISecureStorageAdapter {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export const SECURE_STORAGE_KEYS = {
  REFRESH_TOKEN: 'keram_mobile_refresh_token_v1',
  ACTIVE_CHECKOUT_RECOVERY: 'keram_mobile_checkout_recovery_v1',
  DEVICE_REGISTRATION_ID: 'keram_mobile_device_reg_id_v1',
  NOTIFICATION_PERMISSION_PROMPTED: 'keram_mobile_notif_prompted_v1',
} as const;

let cachedExpoSecureStore: ISecureStorageAdapter | null = null;

function resolveExpoSecureStore(): ISecureStorageAdapter {
  if (cachedExpoSecureStore) {
    return cachedExpoSecureStore;
  }

  try {
    // Dynamic require preserves Node.js unit-test execution without a React Native runtime
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const expoSecureStore = require('expo-secure-store') as {
      getItemAsync?: (key: string) => Promise<string | null>;
      setItemAsync?: (key: string, value: string) => Promise<void>;
      deleteItemAsync?: (key: string) => Promise<void>;
    };

    if (
      typeof expoSecureStore.getItemAsync === 'function' &&
      typeof expoSecureStore.setItemAsync === 'function' &&
      typeof expoSecureStore.deleteItemAsync === 'function'
    ) {
      cachedExpoSecureStore = {
        getItemAsync: (key: string) => expoSecureStore.getItemAsync!(key),
        setItemAsync: (key: string, value: string) => expoSecureStore.setItemAsync!(key, value),
        deleteItemAsync: (key: string) => expoSecureStore.deleteItemAsync!(key),
      };
      return cachedExpoSecureStore;
    }
  } catch {
    // Handled by fail-closed adapter below when native module is absent
  }

  // Fail-closed in-memory fallback (never writes refresh tokens to AsyncStorage or plain files)
  const ephemeralStore = new Map<string, string>();
  cachedExpoSecureStore = {
    getItemAsync: async (key) => ephemeralStore.get(key) ?? null,
    setItemAsync: async (key, value) => {
      ephemeralStore.set(key, value);
    },
    deleteItemAsync: async (key) => {
      ephemeralStore.delete(key);
    },
  };
  return cachedExpoSecureStore;
}

export const secureStorage: ISecureStorageAdapter = {
  getItemAsync: (key) => resolveExpoSecureStore().getItemAsync(key),
  setItemAsync: (key, value) => resolveExpoSecureStore().setItemAsync(key, value),
  deleteItemAsync: (key) => resolveExpoSecureStore().deleteItemAsync(key),
};
