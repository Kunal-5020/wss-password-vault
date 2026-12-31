import { NativeModules, Platform } from 'react-native';

interface PrivacyNativeModule {
  setFlagSecure: (enabled: boolean) => void;
}

const nativePrivacy = NativeModules.ZeroKeepPrivacy as PrivacyNativeModule | undefined;

export function isFlagSecureSupported(): boolean {
  return Platform.OS === 'android' && Boolean(nativePrivacy?.setFlagSecure);
}

/**
 * Enables or clears Android FLAG_SECURE (blocking screenshots and screen recordings) safely.
 */
export function applyAndroidFlagSecure(enabled: boolean): void {
  if (!isFlagSecureSupported() || !nativePrivacy) return;
  try {
    nativePrivacy.setFlagSecure(enabled);
  } catch {
    // Ignore when activity window is not yet attached
  }
}
