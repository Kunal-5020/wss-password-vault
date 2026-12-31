import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

interface QuickNotifyNativeModule {
  showQuickCopy: (title: string, username: string | null, secret: string | null) => Promise<boolean>;
  clearQuickCopy: () => void;
}

const nativeQuickNotify = NativeModules.ZeroKeepQuickNotify as
  | QuickNotifyNativeModule
  | undefined;

export function isQuickCopyNotificationSupported(): boolean {
  return Platform.OS === 'android' && Boolean(nativeQuickNotify?.showQuickCopy);
}

/**
 * Mirrors pinned Quick Copy controls to the Android notification shade with RAM-only secrets
 * (auto-clears after 2 minutes, on Unpin, or immediately on Vault Lock).
 */
export async function showQuickCopyNotification(
  title: string,
  username?: string,
  secret?: string,
): Promise<boolean> {
  if (!isQuickCopyNotificationSupported() || !nativeQuickNotify) return false;
  if (!username && !secret) return false;

  if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
    const res = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    );
    if (res !== PermissionsAndroid.RESULTS.GRANTED) {
      return false;
    }
  }

  return nativeQuickNotify.showQuickCopy(title, username ?? null, secret ?? null);
}

export function clearQuickCopyNotification(): void {
  if (Platform.OS !== 'android') return;
  nativeQuickNotify?.clearQuickCopy();
}
