import * as SecureStore from 'expo-secure-store';
import {
  decryptMobilePayload,
  deriveMobileMasterKeys,
  encryptMobilePayload,
  fromBase64,
  getSecureRandomBytes,
  toBase64,
  type MobileEncryptionKey,
  type MobileVaultItem,
} from './mobile-vault-crypto';
import { getPrimarySecret } from '../components/SecretCard';

export type AppLockMode = 'NONE' | 'PASSWORD' | 'DEVICE';

export interface LocalVaultProfile {
  displayName: string;
  lockMode: AppLockMode;
  biometricsEnabled: boolean;
  alwaysLock: boolean;
  failedAttempts: number;
  createdAt: string;
}

export interface MobileVaultSession {
  displayName: string;
  lockMode: AppLockMode;
  alwaysLock: boolean;
  encryptionKey: MobileEncryptionKey;
}

interface EncryptedBlob {
  id: string;
  ciphertextB64: string;
  ivB64: string;
  version: number;
  updatedAt: string;
}

interface LockCanaryRecord {
  saltB64: string;
  ciphertextB64: string;
  ivB64: string;
}

const PROFILE_KEY = 'zerokeep_local_profile_v1';
const MASTER_KEY = 'zerokeep_local_master_key_v1';
const BLOBS_KEY = 'zerokeep_local_blobs_v1';
const LOCK_CANARY_KEY = 'zerokeep_lock_canary_v1';
const LOCK_ITERATIONS = 5_000;
const LOCK_MAGIC = 'zerokeep-lock-ok';

export async function loadLocalProfile(): Promise<LocalVaultProfile | null> {
  try {
    const raw = await SecureStore.getItemAsync(PROFILE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as LocalVaultProfile;
  } catch {
    return null;
  }
}

export async function saveLocalProfile(profile: LocalVaultProfile): Promise<void> {
  await SecureStore.setItemAsync(PROFILE_KEY, JSON.stringify(profile));
}

async function getOrCreateDeviceMasterKey(): Promise<MobileEncryptionKey> {
  const existing = await SecureStore.getItemAsync(MASTER_KEY);
  if (existing) {
    return fromBase64(existing);
  }
  const created = getSecureRandomBytes(32);
  await SecureStore.setItemAsync(MASTER_KEY, toBase64(created));
  return created;
}

async function setLockPasswordVerifier(appPassword: string): Promise<void> {
  const clean = appPassword.trim();
  if (clean.length < 4) {
    throw new Error('App lock password must be at least 4 characters.');
  }
  const saltB64 = toBase64(getSecureRandomBytes(16));
  const { encryptionKey } = await deriveMobileMasterKeys(
    `zerokeep-lock:${saltB64}`,
    clean,
    LOCK_ITERATIONS,
    true,
  );
  const enc = await encryptMobilePayload(encryptionKey, { ok: LOCK_MAGIC });
  const record: LockCanaryRecord = {
    saltB64,
    ciphertextB64: enc.ciphertextB64,
    ivB64: enc.ivB64,
  };
  await SecureStore.setItemAsync(LOCK_CANARY_KEY, JSON.stringify(record));
}

async function verifyLockPassword(appPassword: string): Promise<boolean> {
  const raw = await SecureStore.getItemAsync(LOCK_CANARY_KEY);
  if (!raw) return false;
  try {
    const record = JSON.parse(raw) as LockCanaryRecord;
    const { encryptionKey } = await deriveMobileMasterKeys(
      `zerokeep-lock:${record.saltB64}`,
      appPassword.trim(),
      LOCK_ITERATIONS,
      true,
    );
    const dec = await decryptMobilePayload<{ ok?: string }>(
      encryptionKey,
      record.ciphertextB64,
      record.ivB64,
    );
    return dec.ok === LOCK_MAGIC;
  } catch {
    return false;
  }
}

export async function setupLocalVault(params: {
  displayName: string;
  lockMode: AppLockMode;
  appPassword?: string;
  biometricsEnabled?: boolean;
}): Promise<MobileVaultSession> {
  const name = params.displayName.trim();
  if (!name) {
    throw new Error('Please enter your name to get started.');
  }

  if (params.lockMode === 'PASSWORD') {
    await setLockPasswordVerifier(params.appPassword ?? '');
  } else {
    await SecureStore.deleteItemAsync(LOCK_CANARY_KEY).catch(() => undefined);
  }

  const encryptionKey = await getOrCreateDeviceMasterKey();
  const profile: LocalVaultProfile = {
    displayName: name,
    lockMode: params.lockMode,
    biometricsEnabled:
      params.lockMode === 'DEVICE' || Boolean(params.biometricsEnabled),
    alwaysLock: params.lockMode !== 'NONE',
    failedAttempts: 0,
    createdAt: new Date().toISOString(),
  };
  await saveLocalProfile(profile);

  return {
    displayName: profile.displayName,
    lockMode: profile.lockMode,
    alwaysLock: profile.alwaysLock,
    encryptionKey,
  };
}

export async function unlockDirectSession(): Promise<MobileVaultSession> {
  const profile = await loadLocalProfile();
  if (!profile) {
    throw new Error('Vault not initialized.');
  }
  const encryptionKey = await getOrCreateDeviceMasterKey();
  return {
    displayName: profile.displayName,
    lockMode: profile.lockMode,
    alwaysLock: profile.alwaysLock,
    encryptionKey,
  };
}

export async function unlockWithAppPassword(password: string): Promise<MobileVaultSession> {
  const profile = await loadLocalProfile();
  if (!profile) {
    throw new Error('Vault not initialized.');
  }
  const ok = await verifyLockPassword(password);
  if (!ok) {
    const failed = (profile.failedAttempts ?? 0) + 1;
    await saveLocalProfile({ ...profile, failedAttempts: failed });
    throw new Error(`Incorrect password (attempt ${failed}). Please try again.`);
  }
  if (profile.failedAttempts !== 0) {
    await saveLocalProfile({ ...profile, failedAttempts: 0 });
  }
  const encryptionKey = await getOrCreateDeviceMasterKey();
  return {
    displayName: profile.displayName,
    lockMode: profile.lockMode,
    alwaysLock: profile.alwaysLock,
    encryptionKey,
  };
}

export async function unlockWithDeviceSecurity(): Promise<MobileVaultSession> {
  const profile = await loadLocalProfile();
  if (!profile) {
    throw new Error('Vault not initialized.');
  }
  if (profile.failedAttempts !== 0) {
    await saveLocalProfile({ ...profile, failedAttempts: 0 });
  }
  const encryptionKey = await getOrCreateDeviceMasterKey();
  return {
    displayName: profile.displayName,
    lockMode: profile.lockMode,
    alwaysLock: profile.alwaysLock,
    encryptionKey,
  };
}

export async function updateAppLockSettings(params: {
  lockMode: AppLockMode;
  appPassword?: string;
  biometricsEnabled?: boolean;
  alwaysLock?: boolean;
}): Promise<LocalVaultProfile> {
  const existing = await loadLocalProfile();
  if (!existing) {
    throw new Error('Vault profile not found.');
  }

  if (params.lockMode === 'PASSWORD' && params.appPassword) {
    await setLockPasswordVerifier(params.appPassword);
  } else if (params.lockMode === 'PASSWORD') {
    const hasCanary = await SecureStore.getItemAsync(LOCK_CANARY_KEY);
    if (!hasCanary) {
      throw new Error('Please set an app lock password (minimum 4 characters).');
    }
  } else if (params.lockMode === 'NONE') {
    await SecureStore.deleteItemAsync(LOCK_CANARY_KEY).catch(() => undefined);
  }

  const next: LocalVaultProfile = {
    ...existing,
    lockMode: params.lockMode,
    biometricsEnabled:
      params.lockMode === 'NONE'
        ? false
        : params.lockMode === 'DEVICE'
          ? true
          : (params.biometricsEnabled ?? existing.biometricsEnabled),
    alwaysLock:
      params.lockMode === 'NONE'
        ? false
        : (params.alwaysLock ?? (existing.lockMode === 'NONE' ? true : existing.alwaysLock)),
    failedAttempts: 0,
  };
  await saveLocalProfile(next);
  return next;
}

export async function updateLocalDisplayName(name: string): Promise<LocalVaultProfile> {
  const existing = await loadLocalProfile();
  if (!existing) {
    throw new Error('Vault profile not found.');
  }
  const next: LocalVaultProfile = { ...existing, displayName: name.trim() };
  await saveLocalProfile(next);
  return next;
}

async function readLocalBlobs(): Promise<EncryptedBlob[]> {
  const raw = await SecureStore.getItemAsync(BLOBS_KEY);
  if (!raw) return [];
  return JSON.parse(raw) as EncryptedBlob[];
}

async function writeLocalBlobs(blobs: EncryptedBlob[]): Promise<void> {
  await SecureStore.setItemAsync(BLOBS_KEY, JSON.stringify(blobs));
}

export async function loadMobileItems(session: MobileVaultSession): Promise<MobileVaultItem[]> {
  const blobs = await readLocalBlobs();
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
      // Skip unreadable entries
    }
  }
  return items;
}

export async function saveMobileItem(
  session: MobileVaultSession,
  payload: Omit<MobileVaultItem, 'id' | 'updatedAt'>,
): Promise<void> {
  const encrypted = await encryptMobilePayload(session.encryptionKey, payload);
  const blobs = await readLocalBlobs();
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const newBlob: EncryptedBlob = {
    id,
    ...encrypted,
    version: payload.version ?? 1,
    updatedAt: new Date().toISOString(),
  };
  await writeLocalBlobs([newBlob, ...blobs]);
}

export async function updateMobileItem(
  session: MobileVaultSession,
  id: string,
  payload: Omit<MobileVaultItem, 'id' | 'updatedAt'>,
): Promise<void> {
  const encrypted = await encryptMobilePayload(session.encryptionKey, payload);
  const blobs = await readLocalBlobs();
  const now = new Date().toISOString();
  const nextBlobs = blobs.map((b) =>
    b.id === id
      ? {
          ...b,
          ...encrypted,
          version: (b.version ?? 1) + 1,
          updatedAt: now,
        }
      : b,
  );
  await writeLocalBlobs(nextBlobs);
}

export async function deleteMobileItem(id: string): Promise<void> {
  const blobs = (await readLocalBlobs()).filter((b) => b.id !== id);
  await writeLocalBlobs(blobs);
}

export async function importMobileItems(
  session: MobileVaultSession,
  incoming: MobileVaultItem[],
): Promise<{ added: number; total: number }> {
  const existingItems = await loadMobileItems(session);
  const existingBlobs = await readLocalBlobs();
  const seen = new Set(
    existingItems.map(
      (it) => `${it.type}|${it.title.toLowerCase()}|${getPrimarySecret(it) ?? ''}`,
    ),
  );

  const newBlobs: EncryptedBlob[] = [];
  for (const item of incoming) {
    const fingerprint = `${item.type}|${item.title.toLowerCase()}|${getPrimarySecret(item) ?? ''}`;
    if (seen.has(fingerprint)) continue;
    seen.add(fingerprint);

    const { id: _oldId, updatedAt: _oldAt, ...payload } = item;
    const encrypted = await encryptMobilePayload(session.encryptionKey, payload);
    newBlobs.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      ...encrypted,
      version: item.version ?? 1,
      updatedAt: item.updatedAt || new Date().toISOString(),
    });
  }

  const merged = [...newBlobs, ...existingBlobs];
  await writeLocalBlobs(merged);
  return { added: newBlobs.length, total: merged.length };
}

export async function clearAllVaultData(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(PROFILE_KEY).catch(() => undefined),
    SecureStore.deleteItemAsync(MASTER_KEY).catch(() => undefined),
    SecureStore.deleteItemAsync(BLOBS_KEY).catch(() => undefined),
    SecureStore.deleteItemAsync(LOCK_CANARY_KEY).catch(() => undefined),
  ]);
}
