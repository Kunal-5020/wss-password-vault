import { gcm } from '@noble/ciphers/aes.js';
import { sha1 } from '@noble/hashes/legacy.js';
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';

export type MobileVaultItemType = 'LOGIN' | 'AUTHENTICATOR' | 'CARD' | 'WALLET' | 'NOTE';
export type MobileEncryptionKey = Uint8Array;
export type CustomFieldKind = 'TEXT' | 'SECRET' | 'ACCOUNT' | 'PIN' | 'CARD' | 'TOTP' | 'URL';

export interface CustomVaultField {
  id: string;
  label: string;
  value: string;
  kind: CustomFieldKind;
}

export interface VaultSection {
  id: string;
  name: string;
  parentId?: string;
  createdAt: string;
}

export interface MobileVaultItem {
  id: string;
  version: number;
  type: MobileVaultItemType;
  title: string;
  category: string;
  updatedAt: string;
  accountTag?: string;
  sectionId?: string;
  issuer?: string;
  websiteUrl?: string;
  username?: string;
  password?: string;
  totpSecret?: string;
  cardholderName?: string;
  cardNumber?: string;
  expiry?: string;
  cvv?: string;
  pin?: string;
  walletNetwork?: string;
  walletAddress?: string;
  seedPhrase?: string;
  privateKey?: string;
  passphrase?: string;
  notes?: string;
  customFields?: CustomVaultField[];
  history?: Array<{ version: number; updatedAt: string; secret: string }>;
}

export function getSecureRandomBytes(length: number): Uint8Array {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const buf = new Uint8Array(length);
    globalThis.crypto.getRandomValues(buf);
    return buf;
  }
  // Hermes (Expo Go) uses expo-crypto when Web Crypto getRandomValues is absent
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const expoCrypto = require('expo-crypto') as { getRandomBytes: (n: number) => Uint8Array };
  return expoCrypto.getRandomBytes(length);
}

export function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin);
}

export function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function sha1Hex(input: string): string {
  return toHex(sha1(new TextEncoder().encode(input))).toUpperCase();
}

export function generateMobileStrongPassword(length = 20): string {
  const sets = [
    'ABCDEFGHJKLMNPQRSTUVWXYZ',
    'abcdefghijkmnopqrstuvwxyz',
    '23456789',
    '!@#$%^&*-_=+?',
  ];
  const all = sets.join('');
  const out: string[] = [];
  const rand = getSecureRandomBytes(length);

  for (let i = 0; i < sets.length; i++) {
    out.push(sets[i]![rand[i]! % sets[i]!.length]!);
  }
  for (let i = sets.length; i < length; i++) {
    out.push(all[rand[i]! % all.length]!);
  }
  return out.join('');
}

export function yieldToUi(ms = 8): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function deriveMobileMasterKeys(
  email: string,
  masterPassword: string,
  iterations = 10_000,
  skipAuthHash = false,
): Promise<{ encryptionKey: MobileEncryptionKey; authHash: string }> {
  // Yield a frame so React paints loading UI before PBKDF2 starts on Hermes.
  await yieldToUi();

  const enc = new TextEncoder();
  const norm = email.trim().toLowerCase();
  const passBytes = enc.encode(masterPassword);

  const saltEnc = sha256(enc.encode(`wss-zk-enc:${norm}`));
  const encryptionKey = await pbkdf2Async(sha256, passBytes, saltEnc, {
    c: iterations,
    dkLen: 32,
    asyncTick: 4,
  });

  if (skipAuthHash) {
    return { encryptionKey, authHash: '' };
  }

  const saltAuth = sha256(enc.encode(`wss-zk-auth:${norm}`));
  const authBits = await pbkdf2Async(sha256, passBytes, saltAuth, {
    c: iterations,
    dkLen: 32,
    asyncTick: 4,
  });

  return { encryptionKey, authHash: toHex(authBits) };
}

export async function encryptMobilePayload<T = Omit<MobileVaultItem, 'id' | 'updatedAt'>>(
  key: MobileEncryptionKey,
  payload: T,
): Promise<{ ciphertextB64: string; ivB64: string }> {
  const iv = getSecureRandomBytes(12);
  const plain = new TextEncoder().encode(JSON.stringify(payload));
  const cipher = gcm(key, iv).encrypt(plain);

  return {
    ciphertextB64: toBase64(cipher),
    ivB64: toBase64(iv),
  };
}

export async function decryptMobilePayload<T = Omit<MobileVaultItem, 'id' | 'updatedAt'>>(
  key: MobileEncryptionKey,
  ciphertextB64: string,
  ivB64: string,
): Promise<T> {
  const iv = fromBase64(ivB64);
  const cipher = fromBase64(ciphertextB64);
  const plain = gcm(key, iv).decrypt(cipher);
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}
