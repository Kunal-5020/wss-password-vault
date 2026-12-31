import * as SecureStore from 'expo-secure-store';
import {
  decryptMobilePayload,
  deriveMobileMasterKeys,
  encryptMobilePayload,
  fromBase64,
  getSecureRandomBytes,
  toBase64,
  yieldToUi,
  type MobileEncryptionKey,
  type MobileVaultItem,
  type VaultSection,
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
const SECTIONS_KEY = 'zerokeep_local_sections_v1';
const LOCK_CANARY_KEY = 'zerokeep_lock_canary_v1';
const LOCK_ITERATIONS = 5_000;
const LOCK_MAGIC = 'zerokeep-lock-ok';

let cachedProfile: LocalVaultProfile | null = null;
let cachedMasterKey: MobileEncryptionKey | null = null;
let cachedBlobs: EncryptedBlob[] | null = null;
let cachedSections: VaultSection[] | null = null;

export function clearUnlockedMemoryCache(): void {
  if (cachedMasterKey) {
    cachedMasterKey.fill(0);
    cachedMasterKey = null;
  }
  cachedBlobs = null;
  cachedSections = null;
}

export async function loadLocalProfile(): Promise<LocalVaultProfile | null> {
  if (cachedProfile) return cachedProfile;
  try {
    const raw = await SecureStore.getItemAsync(PROFILE_KEY);
    if (!raw) return null;
    cachedProfile = JSON.parse(raw) as LocalVaultProfile;
    return cachedProfile;
  } catch {
    return null;
  }
}

export async function saveLocalProfile(profile: LocalVaultProfile): Promise<void> {
  cachedProfile = profile;
  await SecureStore.setItemAsync(PROFILE_KEY, JSON.stringify(profile));
}

async function getOrCreateDeviceMasterKey(): Promise<MobileEncryptionKey> {
  if (cachedMasterKey) {
    return new Uint8Array(cachedMasterKey);
  }
  const existing = await SecureStore.getItemAsync(MASTER_KEY);
  if (existing) {
    cachedMasterKey = fromBase64(existing);
    return new Uint8Array(cachedMasterKey);
  }
  const created = getSecureRandomBytes(32);
  await SecureStore.setItemAsync(MASTER_KEY, toBase64(created));
  cachedMasterKey = created;
  return new Uint8Array(created);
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
  displayName?: string;
  lockMode: AppLockMode;
  appPassword?: string;
  biometricsEnabled?: boolean;
}): Promise<MobileVaultSession> {
  const name = (params.displayName ?? '').trim() || 'My Vault';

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
    alwaysLock: false,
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
        : (params.alwaysLock ?? existing.alwaysLock ?? false),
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
  if (cachedBlobs) return cachedBlobs;
  const raw = await SecureStore.getItemAsync(BLOBS_KEY);
  if (!raw) {
    cachedBlobs = [];
    return cachedBlobs;
  }
  cachedBlobs = JSON.parse(raw) as EncryptedBlob[];
  return cachedBlobs;
}

async function writeLocalBlobs(blobs: EncryptedBlob[]): Promise<void> {
  cachedBlobs = blobs;
  await SecureStore.setItemAsync(BLOBS_KEY, JSON.stringify(blobs));
}

export async function loadMobileItems(session: MobileVaultSession): Promise<MobileVaultItem[]> {
  const blobs = await readLocalBlobs();
  const items: MobileVaultItem[] = [];
  for (let i = 0; i < blobs.length; i++) {
    if (i > 0 && i % 12 === 0) {
      await yieldToUi(0);
    }
    const b = blobs[i]!;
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
      (it) =>
        `${it.type}|${it.title.toLowerCase()}|${it.accountTag ?? ''}|${it.username ?? ''}|${getPrimarySecret(it) ?? ''}`,
    ),
  );

  const newBlobs: EncryptedBlob[] = [];
  for (let i = 0; i < incoming.length; i++) {
    if (i > 0 && i % 10 === 0) {
      await yieldToUi(0);
    }
    const item = incoming[i]!;
    const fingerprint = `${item.type}|${item.title.toLowerCase()}|${item.accountTag ?? ''}|${item.username ?? ''}|${getPrimarySecret(item) ?? ''}`;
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

export async function moveItemsToSection(
  session: MobileVaultSession,
  itemIds: string[],
  targetSectionId?: string,
): Promise<void> {
  if (itemIds.length === 0) return;
  const idSet = new Set(itemIds);
  const blobs = await readLocalBlobs();
  const now = new Date().toISOString();

  const updatedBlobs: EncryptedBlob[] = [];
  for (let i = 0; i < blobs.length; i++) {
    const b = blobs[i]!;
    if (!idSet.has(b.id)) {
      updatedBlobs.push(b);
      continue;
    }
    try {
      const payload = await decryptMobilePayload(
        session.encryptionKey,
        b.ciphertextB64,
        b.ivB64,
      );
      const nextPayload = { ...payload, sectionId: targetSectionId };
      const enc = await encryptMobilePayload(session.encryptionKey, nextPayload);
      updatedBlobs.push({
        ...b,
        ...enc,
        version: (b.version ?? 1) + 1,
        updatedAt: now,
      });
    } catch {
      updatedBlobs.push(b);
    }
  }
  await writeLocalBlobs(updatedBlobs);
}

export async function clearAllVaultData(): Promise<void> {
  clearUnlockedMemoryCache();
  cachedProfile = null;
  await Promise.all([
    SecureStore.deleteItemAsync(PROFILE_KEY).catch(() => undefined),
    SecureStore.deleteItemAsync(MASTER_KEY).catch(() => undefined),
    SecureStore.deleteItemAsync(BLOBS_KEY).catch(() => undefined),
    SecureStore.deleteItemAsync(SECTIONS_KEY).catch(() => undefined),
    SecureStore.deleteItemAsync(LOCK_CANARY_KEY).catch(() => undefined),
  ]);
}

export async function loadVaultSections(session: MobileVaultSession): Promise<VaultSection[]> {
  if (cachedSections) return cachedSections;
  try {
    const raw = await SecureStore.getItemAsync(SECTIONS_KEY);
    if (!raw) {
      cachedSections = [];
      return cachedSections;
    }
    const parsed = JSON.parse(raw) as { ciphertextB64: string; ivB64: string };
    const dec = await decryptMobilePayload<{ sections?: VaultSection[] }>(
      session.encryptionKey,
      parsed.ciphertextB64,
      parsed.ivB64,
    );
    cachedSections = Array.isArray(dec.sections) ? dec.sections : [];
    return cachedSections;
  } catch {
    cachedSections = [];
    return cachedSections;
  }
}

async function persistVaultSections(
  session: MobileVaultSession,
  sections: VaultSection[],
): Promise<VaultSection[]> {
  cachedSections = sections;
  const enc = await encryptMobilePayload(session.encryptionKey, { sections });
  await SecureStore.setItemAsync(SECTIONS_KEY, JSON.stringify(enc));
  return sections;
}

export async function saveVaultSection(
  session: MobileVaultSession,
  params: { name: string; parentId?: string },
): Promise<VaultSection> {
  const cleanName = params.name.trim();
  if (!cleanName) {
    throw new Error('Section name cannot be empty.');
  }
  const existing = await loadVaultSections(session);
  const created: VaultSection = {
    id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    ...(params.parentId ? { parentId: params.parentId } : {}),
    createdAt: new Date().toISOString(),
  };
  await persistVaultSections(session, [...existing, created]);
  return created;
}

export async function renameVaultSection(
  session: MobileVaultSession,
  id: string,
  name: string,
): Promise<void> {
  const clean = name.trim();
  if (!clean) return;
  const existing = await loadVaultSections(session);
  await persistVaultSections(
    session,
    existing.map((s) => (s.id === id ? { ...s, name: clean } : s)),
  );
}

export async function deleteVaultSection(
  session: MobileVaultSession,
  id: string,
): Promise<void> {
  const existing = await loadVaultSections(session);
  const target = existing.find((s) => s.id === id);
  const fallbackParentId = target?.parentId;

  // Reparent child subsections to the deleted section's parent so nothing is orphaned
  const nextSections = existing
    .filter((s) => s.id !== id)
    .map((s) => (s.parentId === id ? { ...s, parentId: fallbackParentId } : s));
  await persistVaultSections(session, nextSections);

  // Move any items inside the deleted section up to fallbackParentId (or root) in a single write
  const blobs = await readLocalBlobs();
  const now = new Date().toISOString();
  let changed = false;
  const nextBlobs: EncryptedBlob[] = [];
  for (const b of blobs) {
    try {
      const payload = await decryptMobilePayload(
        session.encryptionKey,
        b.ciphertextB64,
        b.ivB64,
      );
      if (payload.sectionId === id) {
        changed = true;
        const enc = await encryptMobilePayload(session.encryptionKey, {
          ...payload,
          sectionId: fallbackParentId,
        });
        nextBlobs.push({
          ...b,
          ...enc,
          version: (b.version ?? 1) + 1,
          updatedAt: now,
        });
      } else {
        nextBlobs.push(b);
      }
    } catch {
      nextBlobs.push(b);
    }
  }
  if (changed) {
    await writeLocalBlobs(nextBlobs);
  }
}

export async function importVaultSections(
  session: MobileVaultSession,
  incoming: VaultSection[],
): Promise<void> {
  if (!incoming.length) return;
  const existing = await loadVaultSections(session);
  const byId = new Set(existing.map((s) => s.id));
  const merged = [...existing];
  for (const s of incoming) {
    if (!s?.id || !s?.name || byId.has(s.id)) continue;
    byId.add(s.id);
    merged.push(s);
  }
  await persistVaultSections(session, merged);
}
