import { NativeModules, Platform } from 'react-native';
import type { MobileVaultItem } from './mobile-vault-crypto';

interface AutofillNativeModule {
  isSupported: () => Promise<boolean>;
  isEnabledSystemAutofill: () => Promise<boolean>;
  openAutofillSettings: () => Promise<boolean>;
  syncAutofillEntries: (
    entriesJson: string,
    requireAuth: boolean,
    enabled: boolean,
  ) => Promise<boolean>;
  clearAutofillEntries: () => Promise<boolean>;
  consumePendingAutofillSaves: () => Promise<string>;
}

const nativeAutofill = NativeModules.ZeroKeepAutofill as AutofillNativeModule | undefined;

export function isAndroidAutofillModulePresent(): boolean {
  return Platform.OS === 'android' && Boolean(nativeAutofill?.syncAutofillEntries);
}

export async function isSystemAutofillEnabled(): Promise<boolean> {
  if (!isAndroidAutofillModulePresent() || !nativeAutofill) return false;
  try {
    return await nativeAutofill.isEnabledSystemAutofill();
  } catch {
    return false;
  }
}

export async function openSystemAutofillPicker(): Promise<boolean> {
  if (!isAndroidAutofillModulePresent() || !nativeAutofill) return false;
  return nativeAutofill.openAutofillSettings();
}

export async function syncVaultToAndroidAutofill(
  items: MobileVaultItem[],
  opts: { enabled: boolean; requireAuth: boolean },
): Promise<void> {
  if (!isAndroidAutofillModulePresent() || !nativeAutofill) return;
  if (!opts.enabled) {
    await nativeAutofill.clearAutofillEntries().catch(() => undefined);
    return;
  }

  const projected = items
    .filter((it) => it.type === 'LOGIN' && (Boolean(it.username) || Boolean(it.password)))
    .map((it) => ({
      id: it.id,
      title: it.title,
      domain: (it.websiteUrl || it.issuer || it.title || '').toLowerCase(),
      username: it.username ?? '',
      password: it.password ?? '',
      totpSecret: it.totpSecret ?? '',
    }));

  await nativeAutofill.syncAutofillEntries(
    JSON.stringify(projected),
    opts.requireAuth,
    true,
  );
}

export async function clearAndroidAutofillStore(): Promise<void> {
  if (!isAndroidAutofillModulePresent() || !nativeAutofill) return;
  await nativeAutofill.clearAutofillEntries().catch(() => undefined);
}

/**
 * Reads and clears any logins captured via Android's system "Save password to ZeroKeep" prompt.
 */
export async function consumePendingAutofillSaves(): Promise<MobileVaultItem[]> {
  if (!isAndroidAutofillModulePresent() || !nativeAutofill?.consumePendingAutofillSaves) return [];
  try {
    const raw = await nativeAutofill.consumePendingAutofillSaves();
    const parsed = JSON.parse(raw) as Array<{
      title?: string;
      websiteUrl?: string;
      username?: string;
      password?: string;
    }>;
    if (!Array.isArray(parsed) || parsed.length === 0) return [];
    const now = new Date().toISOString();
    return parsed
      .filter((p) => Boolean(p.username || p.password))
      .map((p, idx) => ({
        id: `af-save-${Date.now()}-${idx}`,
        version: 1,
        type: 'LOGIN' as const,
        title: (p.title || p.websiteUrl || p.username || 'Saved Login').trim(),
        category: 'Autofill',
        websiteUrl: p.websiteUrl?.trim() || undefined,
        username: p.username?.trim() || undefined,
        password: p.password || undefined,
        updatedAt: now,
      }));
  } catch {
    return [];
  }
}
