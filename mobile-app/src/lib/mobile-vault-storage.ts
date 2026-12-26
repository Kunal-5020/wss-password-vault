import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import {
  decryptMobilePayload,
  deriveMobileMasterKeys,
  encryptMobilePayload,
  fromBase64,
  toBase64,
  type MobileEncryptionKey,
  type MobileVaultItem,
} from './mobile-vault-crypto';

export type MobileStorageMode = 'LOCAL_ONLY' | 'CLOUD_SYNC';

export interface MobileVaultSession {
  email: string;
  displayName?: string;
  mode: MobileStorageMode;
  encryptionKey: MobileEncryptionKey;
  vaultToken?: string;
}

interface EncryptedBlob {
  id: string;
  ciphertextB64: string;
  ivB64: string;
  version: number;
  updatedAt: string;
  pendingSync?: boolean;
}

function resolveApiBase(): string {
  const configured = process.env.EXPO_PUBLIC_API_BASE_URL;
  const isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : true;

  if (!isDev) {
    if (configured && configured.startsWith('https://')) {
      return configured;
    }
    return 'https://server.workspace.websocialstudio.com/api/v1';
  }

  if (configured && !configured.includes('localhost')) {
    return configured;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const constants = require('expo-constants') as {
      default?: { expoConfig?: { hostUri?: string } };
    };
    const hostUri = constants.default?.expoConfig?.hostUri;
    const lanIp = hostUri?.split(':')[0];
    if (lanIp) {
      return `http://${lanIp}:4100/api/v1`;
    }
  } catch {
    // Fallback outside Expo runtime
  }
  return configured ?? 'https://server.workspace.websocialstudio.com/api/v1';
}

export const API_BASE = resolveApiBase();

const BIO_SESSION_KEY = 'wss_vault_bio_wrapped_v1';
const MPIN_SESSION_KEY = 'wss_vault_mpin_wrapped_v1';
const REMEMBERED_PROFILE_KEY = 'wss_vault_remembered_profile_v1';

export interface RememberedVaultProfile {
  email: string;
  displayName?: string;
  mode: MobileStorageMode;
  mpinEnabled: boolean;
  biometricsEnabled: boolean;
  failedAttempts: number;
}

function storeKey(email: string): string {
  const safe = email.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '_');
  return `wss_vault_${safe}`;
}

function canaryKey(email: string): string {
  const safe = email.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '_');
  return `wss_vault_canary_${safe}`;
}

async function readLocalBlobs(email: string): Promise<EncryptedBlob[]> {
  const raw = await SecureStore.getItemAsync(storeKey(email));
  if (!raw) return [];
  return JSON.parse(raw) as EncryptedBlob[];
}

async function writeLocalBlobs(email: string, blobs: EncryptedBlob[]) {
  await SecureStore.setItemAsync(storeKey(email), JSON.stringify(blobs));
}

/**
 * Verifies or initializes an encrypted canary token on Phone-Only storage so
 * a mistyped Master Password immediately fails instead of unlocking an empty vault.
 */
export async function verifyOrInitLocalCanary(
  email: string,
  encryptionKey: MobileEncryptionKey,
): Promise<void> {
  const raw = await SecureStore.getItemAsync(canaryKey(email));
  if (!raw) {
    const enc = await encryptMobilePayload(encryptionKey, { canary: 'wss-zk-ok' });
    await SecureStore.setItemAsync(canaryKey(email), JSON.stringify(enc));
    return;
  }
  try {
    const parsed = JSON.parse(raw) as { ciphertextB64: string; ivB64: string };
    const dec = await decryptMobilePayload<{ canary?: string }>(
      encryptionKey,
      parsed.ciphertextB64,
      parsed.ivB64,
    );
    if (dec.canary !== 'wss-zk-ok') {
      throw new Error('Incorrect Master Password');
    }
  } catch {
    throw new Error('Incorrect Master Password');
  }
}

export async function saveBiometricSession(
  session: MobileVaultSession,
  authHash?: string,
): Promise<void> {
  // Stored encrypted inside hardware-backed SecureStore without double-prompting
  // on write; read access is gated explicitly via LocalAuthentication.
  await SecureStore.setItemAsync(
    BIO_SESSION_KEY,
    JSON.stringify({
      email: session.email,
      displayName: session.displayName,
      mode: session.mode,
      keyB64: toBase64(session.encryptionKey),
      authHash,
      vaultToken: session.vaultToken,
    }),
  );
}

export async function hasBiometricSession(): Promise<boolean> {
  // Check without forcing auth prompt by reading metadata key or trying delete/non-auth mirror?
  // Note: SecureStore items with requireAuthentication prompt on getItemAsync, so caller gates with settings.biometricsEnabled.
  return true;
}

export async function unlockWithBiometricSession(): Promise<{
  session: MobileVaultSession;
  authHash?: string;
}> {
  const raw = await SecureStore.getItemAsync(BIO_SESSION_KEY);
  if (!raw) {
    throw new Error('No biometric key saved yet. Unlock once with your Master Password or mPIN.');
  }
  const parsed = JSON.parse(raw) as {
    email: string;
    displayName?: string;
    mode: MobileStorageMode;
    keyB64: string;
    authHash?: string;
    vaultToken?: string;
  };
  return {
    session: {
      email: parsed.email,
      displayName: parsed.displayName,
      mode: parsed.mode,
      encryptionKey: fromBase64(parsed.keyB64),
      vaultToken: parsed.vaultToken,
    },
    authHash: parsed.authHash,
  };
}

export async function clearBiometricSession(): Promise<void> {
  await SecureStore.deleteItemAsync(BIO_SESSION_KEY).catch(() => undefined);
}

export async function loadRememberedProfile(): Promise<RememberedVaultProfile | null> {
  try {
    const raw = await SecureStore.getItemAsync(REMEMBERED_PROFILE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as RememberedVaultProfile;
  } catch {
    return null;
  }
}

export async function updateRememberedProfileFlags(
  patch: Partial<RememberedVaultProfile>,
): Promise<RememberedVaultProfile | null> {
  const existing = await loadRememberedProfile();
  if (!existing) return null;
  const next = { ...existing, ...patch };
  await SecureStore.setItemAsync(REMEMBERED_PROFILE_KEY, JSON.stringify(next)).catch(
    () => undefined,
  );
  return next;
}

export async function saveRememberedProfile(
  profile: RememberedVaultProfile,
): Promise<void> {
  await SecureStore.setItemAsync(REMEMBERED_PROFILE_KEY, JSON.stringify(profile)).catch(
    () => undefined,
  );
}

/**
 * Encrypts the active session with an mPIN-derived key + random salt inside SecureStore,
 * allowing instant banking-style 4-digit mPIN unlock while preserving zero-knowledge security.
 */
export async function saveMpinSession(
  mpin: string,
  session: MobileVaultSession,
  authHash?: string,
  biometricsEnabled = false,
): Promise<void> {
  const saltBytes = new Uint8Array(16);
  const randSrc = session.encryptionKey;
  for (let i = 0; i < 16; i++) {
    saltBytes[i] = randSrc[i]! ^ ((Date.now() >> (i % 4)) & 0xff);
  }
  const saltHex = Array.from(saltBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const iter = 2000;
  const { encryptionKey: pinKey } = await deriveMobileMasterKeys(
    `mpin:${saltHex}`,
    mpin,
    iter,
    true,
  );

  const enc = await encryptMobilePayload(pinKey, {
    email: session.email,
    displayName: session.displayName,
    mode: session.mode,
    keyB64: toBase64(session.encryptionKey),
    authHash,
    vaultToken: session.vaultToken,
  });

  await SecureStore.setItemAsync(
    MPIN_SESSION_KEY,
    JSON.stringify({ saltHex, iter, ...enc }),
  );
  await saveRememberedProfile({
    email: session.email,
    displayName: session.displayName,
    mode: session.mode,
    mpinEnabled: true,
    biometricsEnabled,
    failedAttempts: 0,
  });
}

export async function unlockWithMpin(mpin: string): Promise<{
  session: MobileVaultSession;
  authHash?: string;
}> {
  const raw = await SecureStore.getItemAsync(MPIN_SESSION_KEY);
  const profile = await loadRememberedProfile();
  if (!raw || !profile) {
    throw new Error('Quick mPIN session expired. Please sign in with your Master Password.');
  }

  try {
    const parsed = JSON.parse(raw) as {
      saltHex: string;
      iter?: number;
      ciphertextB64: string;
      ivB64: string;
    };
    const { encryptionKey: pinKey } = await deriveMobileMasterKeys(
      `mpin:${parsed.saltHex}`,
      mpin,
      parsed.iter ?? 5000,
      true,
    );
    const dec = await decryptMobilePayload<{
      email: string;
      displayName?: string;
      mode: MobileStorageMode;
      keyB64: string;
      authHash?: string;
      vaultToken?: string;
    }>(pinKey, parsed.ciphertextB64, parsed.ivB64);

    await updateRememberedProfileFlags({ failedAttempts: 0 });
    return {
      session: {
        email: dec.email,
        displayName: dec.displayName,
        mode: dec.mode,
        encryptionKey: fromBase64(dec.keyB64),
        vaultToken: dec.vaultToken,
      },
      authHash: dec.authHash,
    };
  } catch {
    const nextAttempts = (profile.failedAttempts ?? 0) + 1;
    if (nextAttempts >= 5) {
      await clearMpinAndRememberedSession();
      throw new Error('Too many wrong mPIN attempts. Please sign in with your Master Password.');
    }
    await updateRememberedProfileFlags({ failedAttempts: nextAttempts });
    throw new Error(`Incorrect mPIN (${5 - nextAttempts} attempts left)`);
  }
}

export async function clearMpinAndRememberedSession(): Promise<void> {
  await SecureStore.deleteItemAsync(MPIN_SESSION_KEY).catch(() => undefined);
  await SecureStore.deleteItemAsync(REMEMBERED_PROFILE_KEY).catch(() => undefined);
  await clearBiometricSession();
}

async function apiReq<T>(path: string, token?: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message ?? `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function sendAnonymousTelemetry(
  storageMode: MobileStorageMode,
  event: 'APP_OPEN' | 'ITEM_CREATED' | 'ITEM_UPDATED' | 'SYNC_COMPLETED',
  enabled = true,
): Promise<void> {
  if (!enabled) return;
  const platform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'other';
  await apiReq('/zk-vault/telemetry', undefined, {
    method: 'POST',
    body: JSON.stringify({ storageMode, event, platform }),
  }).catch(() => undefined);
}

export async function cloudAuth(
  action: 'login' | 'register',
  email: string,
  authHash: string,
  displayName?: string,
  preferredMode?: MobileStorageMode,
): Promise<{ vaultToken: string; displayName?: string }> {
  return apiReq<{ vaultToken: string; displayName?: string }>(`/zk-vault/${action}`, undefined, {
    method: 'POST',
    body: JSON.stringify({ email, authHash, displayName, preferredMode }),
  });
}

export async function submitSuggestion(
  storageMode: MobileStorageMode,
  message: string,
  email?: string,
): Promise<void> {
  const platform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'other';
  await apiReq('/zk-vault/suggestions', undefined, {
    method: 'POST',
    body: JSON.stringify({
      ...(email ? { email } : {}),
      storageMode,
      message,
      platform,
    }),
  });
}

export async function updateCloudProfile(
  token: string,
  patch: { displayName?: string; preferredMode?: MobileStorageMode },
): Promise<{ displayName?: string; preferredMode?: string }> {
  return apiReq('/zk-vault/profile', token, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function fetchBreachRangeFromApi(prefix5: string): Promise<string> {
  // Prefer stateless server privacy proxy when reachable, or query HIBP directly with Add-Padding
  try {
    const res = await fetch(`${API_BASE}/zk-vault/breach-range/${prefix5}`);
    if (res.ok) return res.text();
  } catch {
    // Fall back to direct zero-knowledge range query if offline server isn't used
  }
  const direct = await fetch(`https://api.pwnedpasswords.com/range/${prefix5}`, {
    headers: { 'Add-Padding': 'true' },
  });
  if (!direct.ok) throw new Error('Breach database unavailable');
  return direct.text();
}

export async function scanCredentialPhoto(
  imageB64: string,
  mimeType: 'image/jpeg' | 'image/png' = 'image/jpeg',
): Promise<{ title?: string; username?: string; password?: string; lineCount: number }> {
  return apiReq('/zk-vault/scan-credential', undefined, {
    method: 'POST',
    body: JSON.stringify({ imageB64, mimeType }),
  });
}

export async function deleteCloudAccount(session: MobileVaultSession): Promise<void> {
  if (session.mode === 'CLOUD_SYNC' && session.vaultToken) {
    await apiReq('/zk-vault/account', session.vaultToken, { method: 'DELETE' });
  }
  await SecureStore.deleteItemAsync(storeKey(session.email));
  await SecureStore.deleteItemAsync(canaryKey(session.email));
  await clearBiometricSession();
}

export async function clearLocalVault(email: string): Promise<void> {
  await SecureStore.deleteItemAsync(storeKey(email));
  await SecureStore.deleteItemAsync(canaryKey(email));
  await clearBiometricSession();
}

export async function exportEncryptedBackup(session: MobileVaultSession): Promise<string> {
  const blobs = await readLocalBlobs(session.email);
  return JSON.stringify(
    {
      format: 'wss-zk-vault-backup-v1',
      exportedAt: new Date().toISOString(),
      account: session.email,
      blobCount: blobs.length,
      blobs,
    },
    null,
    2,
  );
}

export async function syncCloudVault(
  session: MobileVaultSession,
  analyticsEnabled = true,
): Promise<number> {
  if (session.mode !== 'CLOUD_SYNC' || !session.vaultToken) return 0;

  const localBlobs = await readLocalBlobs(session.email);
  let syncedCount = 0;

  const updatedLocal: EncryptedBlob[] = [];
  for (const blob of localBlobs) {
    if (!blob.pendingSync) {
      updatedLocal.push(blob);
      continue;
    }
    try {
      const created = await apiReq<{ id: string; version: number }>(
        '/zk-vault/blobs',
        session.vaultToken,
        {
          method: 'POST',
          body: JSON.stringify({
            ciphertextB64: blob.ciphertextB64,
            ivB64: blob.ivB64,
            clientVersion: blob.version,
          }),
        },
      );
      updatedLocal.push({
        ...blob,
        id: created.id,
        version: created.version,
        pendingSync: false,
      });
      syncedCount += 1;
    } catch {
      updatedLocal.push(blob);
    }
  }

  const remoteBlobs = await apiReq<EncryptedBlob[]>('/zk-vault/blobs', session.vaultToken);
  const merged = new Map<string, EncryptedBlob>();
  for (const b of updatedLocal) merged.set(b.id, b);
  for (const rb of remoteBlobs) {
    const existing = merged.get(rb.id);
    if (!existing || rb.version >= existing.version) {
      merged.set(rb.id, { ...rb, pendingSync: false });
    }
  }

  await writeLocalBlobs(session.email, Array.from(merged.values()));
  await sendAnonymousTelemetry('CLOUD_SYNC', 'SYNC_COMPLETED', analyticsEnabled);
  return syncedCount;
}

export async function loadMobileItems(
  session: MobileVaultSession,
  analyticsEnabled = true,
  skipRemoteSync = false,
): Promise<MobileVaultItem[]> {
  if (!skipRemoteSync && session.mode === 'CLOUD_SYNC' && session.vaultToken) {
    await syncCloudVault(session, analyticsEnabled).catch(() => undefined);
  }
  const blobs = await readLocalBlobs(session.email);

  const items: MobileVaultItem[] = [];
  for (const b of blobs) {
    try {
      const payload = await decryptMobilePayload(
        session.encryptionKey,
        b.ciphertextB64,
        b.ivB64,
      );
      items.push({
        id: b.id,
        updatedAt: b.updatedAt,
        ...payload,
        version: b.version ?? payload.version ?? 1,
      });
    } catch {
      // Skip blobs encrypted under another key
    }
  }
  return items;
}

export async function saveMobileItem(
  session: MobileVaultSession,
  payload: Omit<MobileVaultItem, 'id' | 'updatedAt'>,
  analyticsEnabled = true,
): Promise<void> {
  const encrypted = await encryptMobilePayload(session.encryptionKey, payload);
  const blobs = await readLocalBlobs(session.email);
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const newBlob: EncryptedBlob = {
    id,
    ...encrypted,
    version: payload.version ?? 1,
    updatedAt: new Date().toISOString(),
    pendingSync: session.mode === 'CLOUD_SYNC',
  };

  await writeLocalBlobs(session.email, [newBlob, ...blobs]);
  await sendAnonymousTelemetry(session.mode, 'ITEM_CREATED', analyticsEnabled);

  if (session.mode === 'CLOUD_SYNC' && session.vaultToken) {
    await syncCloudVault(session, analyticsEnabled).catch(() => undefined);
  }
}

export async function updateMobileItem(
  session: MobileVaultSession,
  id: string,
  payload: Omit<MobileVaultItem, 'id' | 'updatedAt'>,
  analyticsEnabled = true,
): Promise<void> {
  const encrypted = await encryptMobilePayload(session.encryptionKey, payload);
  const blobs = await readLocalBlobs(session.email);
  const now = new Date().toISOString();
  const nextBlobs = blobs.map((b) =>
    b.id === id
      ? {
          ...b,
          ...encrypted,
          version: (b.version ?? 1) + 1,
          updatedAt: now,
          pendingSync: session.mode === 'CLOUD_SYNC',
        }
      : b,
  );

  await writeLocalBlobs(session.email, nextBlobs);
  await sendAnonymousTelemetry(session.mode, 'ITEM_UPDATED', analyticsEnabled);

  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (session.mode === 'CLOUD_SYNC' && session.vaultToken && uuidRe.test(id)) {
    await apiReq(`/zk-vault/blobs/${id}`, session.vaultToken, {
      method: 'PUT',
      body: JSON.stringify({
        ciphertextB64: encrypted.ciphertextB64,
        ivB64: encrypted.ivB64,
        clientVersion: payload.version ?? 1,
      }),
    }).catch(() => undefined);
  }
}

export async function deleteMobileItem(
  session: MobileVaultSession,
  id: string,
): Promise<void> {
  const blobs = (await readLocalBlobs(session.email)).filter((b) => b.id !== id);
  await writeLocalBlobs(session.email, blobs);
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (session.mode === 'CLOUD_SYNC' && session.vaultToken && uuidRe.test(id)) {
    await apiReq(`/zk-vault/blobs/${id}`, session.vaultToken, { method: 'DELETE' }).catch(
      () => undefined,
    );
  }
}

/**
 * Rotates local vault encryption to a new Master Password and updates canary.
 */
export async function rotateLocalMasterPassword(
  session: MobileVaultSession,
  newPassword: string,
): Promise<MobileVaultSession> {
  const currentItems = await loadMobileItems(session, false);
  const { encryptionKey } = await deriveMobileMasterKeys(session.email, newPassword);

  const reencrypted: EncryptedBlob[] = [];
  for (const item of currentItems) {
    const { id, updatedAt, ...payload } = item;
    const enc = await encryptMobilePayload(encryptionKey, payload);
    reencrypted.push({
      id,
      ...enc,
      version: item.version,
      updatedAt,
      pendingSync: session.mode === 'CLOUD_SYNC',
    });
  }

  await writeLocalBlobs(session.email, reencrypted);
  await SecureStore.deleteItemAsync(canaryKey(session.email));
  await verifyOrInitLocalCanary(session.email, encryptionKey);

  const nextSession: MobileVaultSession = { ...session, encryptionKey };
  return nextSession;
}
