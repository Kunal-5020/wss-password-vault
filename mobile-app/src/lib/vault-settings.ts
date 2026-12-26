import * as SecureStore from 'expo-secure-store';
import type { VaultColorScheme } from '../theme/wss-theme';

export type AutoLockTimeout = 0 | 60 | 300 | -1;
export type VaultBackgroundTheme = 'AURORA' | 'CONSTELLATION' | 'PRISM' | 'OBSIDIAN';

export interface VaultSettings {
  biometricsEnabled: boolean;
  biometricsPrompted: boolean;
  autoLockSeconds: AutoLockTimeout;
  clipboardClearEnabled: boolean;
  analyticsEnabled: boolean;
  lastSyncedAt: string | null;
  backgroundTheme: VaultBackgroundTheme;
  colorScheme: VaultColorScheme;
}

const SETTINGS_KEY = 'wss_vault_user_settings_v1';

export const DEFAULT_VAULT_SETTINGS: VaultSettings = {
  biometricsEnabled: false,
  biometricsPrompted: false,
  autoLockSeconds: 60,
  clipboardClearEnabled: true,
  analyticsEnabled: true,
  lastSyncedAt: null,
  backgroundTheme: 'AURORA',
  colorScheme: 'DARK',
};

export async function loadVaultSettings(): Promise<VaultSettings> {
  try {
    const raw = await SecureStore.getItemAsync(SETTINGS_KEY);
    if (!raw) return DEFAULT_VAULT_SETTINGS;
    return { ...DEFAULT_VAULT_SETTINGS, ...(JSON.parse(raw) as Partial<VaultSettings>) };
  } catch {
    return DEFAULT_VAULT_SETTINGS;
  }
}

export async function saveVaultSettings(next: VaultSettings): Promise<VaultSettings> {
  await SecureStore.setItemAsync(SETTINGS_KEY, JSON.stringify(next)).catch(() => undefined);
  return next;
}
