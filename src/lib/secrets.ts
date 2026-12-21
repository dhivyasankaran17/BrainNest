import * as SecureStore from 'expo-secure-store';

// The Anthropic key is kept in the iOS Keychain / Android Keystore, readable
// only by this app, only on this device (it is not copied into backups or to
// other devices), and only while the phone is unlocked.
const KEY = 'anthropic_api_key';
const OPTS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export const getApiKey = () => SecureStore.getItemAsync(KEY, OPTS);
export const setApiKey = (value: string) => SecureStore.setItemAsync(KEY, value.trim(), OPTS);
export const deleteApiKey = () => SecureStore.deleteItemAsync(KEY, OPTS);
