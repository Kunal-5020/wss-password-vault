import * as SecureStore from 'expo-secure-store';
import type { VaultColorScheme } from '../theme/wss-theme';

export type AutoLockTimeout = 0 | 60 | 120 | 300 | -1;
export type VaultBackgroundTheme = 'AURORA' | 'CONSTELLATION' | 'PRISM' | 'OBSIDIAN';

export interface VaultSettings {
  autoLockSeconds: AutoLockTimeout;
  clipboardClearEnabled: boolean;
  backgroundTheme: VaultBackgroundTheme;
  colorScheme: VaultColorScheme;
  developerSecretsEnabled: boolean;
  autofillEnabled?: boolean;
  flagSecureEnabled?: boolean;
  lockPolicyV2Migrated?: boolean;
}

const SETTINGS_KEY = 'zerokeep_user_settings_v1';

export const DEFAULT_VAULT_SETTINGS: VaultSettings = {
  autoLockSeconds: 120,
  clipboardClearEnabled: true,
  backgroundTheme: 'AURORA',
  colorScheme: 'DARK',
  developerSecretsEnabled: true,
  autofillEnabled: false,
  flagSecureEnabled: true,
  lockPolicyV2Migrated: true,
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

export async function resetVaultSettings(): Promise<VaultSettings> {
  await SecureStore.deleteItemAsync(SETTINGS_KEY).catch(() => undefined);
  return DEFAULT_VAULT_SETTINGS;
}
