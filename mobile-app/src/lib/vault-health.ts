import { getSecureRandomBytes, sha1Hex, toBase64, type MobileVaultItem } from './mobile-vault-crypto';

export interface PasswordOptions {
  length: number;
  uppercase: boolean;
  numbers: boolean;
  symbols: boolean;
}

const PASSPHRASE_WORDS = [
  'amber', 'anchor', 'aurora', 'beacon', 'cipher', 'cobalt', 'comet', 'cosmic',
  'crystal', 'dynamo', 'eclipse', 'emerald', 'falcon', 'fjord', 'glacier', 'granite',
  'harbor', 'horizon', 'ignite', 'indigo', 'ivory', 'jasmine', 'kestrel', 'kinetic',
  'lantern', 'lumen', 'marble', 'meteor', 'mirage', 'nebula', 'nexus', 'obsidian',
  'onyx', 'orbit', 'origin', 'palace', 'panther', 'photon', 'pinnacle', 'plasma',
  'prism', 'pulse', 'quantum', 'quartz', 'radiant', 'raptor', 'relic', 'ridge',
  'sapphire', 'sentinel', 'shadow', 'shield', 'signal', 'silver', 'solstice', 'sonic',
  'spark', 'spectrum', 'sphinx', 'stellar', 'summit', 'thunder', 'titan', 'topaz',
  'trident', 'umbra', 'valiant', 'vector', 'velvet', 'vertex', 'vortex', 'zenith',
];

/**
 * Offline dictionary of common & leaked passwords checked 100% locally on device.
 */
const COMMON_PASSWORDS = new Set([
  '123456', '12345678', '123456789', '1234567890', '12345', '1234', '111111', '000000',
  'password', 'password1', 'password123', 'pass1234', 'p@ssword', 'p@ssw0rd',
  'qwerty', 'qwerty123', 'qwertyuiop', '1q2w3e4r', '1qaz2wsx', 'abc123', 'letmein',
  'welcome', 'welcome1', 'admin', 'admin123', 'root', 'toor', 'guest', 'test', 'testing',
  'iloveyou', 'monkey', 'dragon', 'baseball', 'football', 'master', 'michael', 'shadow',
  'sunshine', 'princess', 'superman', 'batman', 'trustno1', 'charlie', 'ashley', 'bailey',
  'passw0rd', 'zaq12wsx', 'qazwsx', '654321', '7777777', '88888888', '999999',
  'India@123', 'india@123', 'Pass@123', 'pass@123', 'Welcome@123', 'Admin@123',
]);

export function isCommonPasswordOffline(secret: string): boolean {
  const norm = secret.trim();
  return COMMON_PASSWORDS.has(norm) || COMMON_PASSWORDS.has(norm.toLowerCase());
}

export function generateCustomPassword(opts: PasswordOptions): string {
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const nums = '23456789';
  const syms = '!@#$%^&*-_=+?';

  const pools = [lower];
  if (opts.uppercase) pools.push(upper);
  if (opts.numbers) pools.push(nums);
  if (opts.symbols) pools.push(syms);

  const all = pools.join('');
  const length = Math.max(8, Math.min(64, opts.length));
  const rand = getSecureRandomBytes(length);
  const chars: string[] = [];

  for (let i = 0; i < pools.length && i < length; i++) {
    chars.push(pools[i]![rand[i]! % pools[i]!.length]!);
  }
  for (let i = chars.length; i < length; i++) {
    chars.push(all[rand[i]! % all.length]!);
  }

  const shuffleRand = getSecureRandomBytes(chars.length);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = shuffleRand[i]! % (i + 1);
    const tmp = chars[i]!;
    chars[i] = chars[j]!;
    chars[j] = tmp;
  }
  return chars.join('');
}

export function generatePassphrase(wordCount = 5, separator = '-'): string {
  const count = Math.max(3, Math.min(8, wordCount));
  const rand = getSecureRandomBytes(count);
  const chosen: string[] = [];
  for (let i = 0; i < count; i++) {
    const word = PASSPHRASE_WORDS[rand[i]! % PASSPHRASE_WORDS.length]!;
    chosen.push(word.charAt(0).toUpperCase() + word.slice(1));
  }
  return chosen.join(separator);
}

export type DevSecretFormat = 'BASE64URL' | 'HEX' | 'ALPHANUMERIC' | 'URL_SAFE' | 'UUID';

export type DevSecretPresetId =
  | 'SESSION_SECRET'
  | 'JWT_KEY'
  | 'API_KEY'
  | 'ENCRYPTION_KEY'
  | 'WEBHOOK_SECRET'
  | 'DB_PASSWORD'
  | 'OAUTH_CLIENT'
  | 'UUID_V4';

export interface DevSecretPreset {
  id: DevSecretPresetId;
  label: string;
  shortLabel: string;
  description: string;
  envName: string;
  defaultFormat: DevSecretFormat;
  defaultBytes: number;
  defaultPrefix?: string;
}

export const DEV_SECRET_PRESETS: DevSecretPreset[] = [
  {
    id: 'SESSION_SECRET',
    label: 'App / Agency Session Secret',
    shortLabel: 'Session Secret',
    description: 'High-entropy secret for NextAuth, Express, Fastify, or agency session cookies.',
    envName: 'SESSION_SECRET',
    defaultFormat: 'BASE64URL',
    defaultBytes: 32,
  },
  {
    id: 'JWT_KEY',
    label: 'JWT / HMAC Signing Key',
    shortLabel: 'JWT Key',
    description: 'Cryptographic HS256 / HS512 token signing secret for backend auth.',
    envName: 'JWT_SECRET',
    defaultFormat: 'HEX',
    defaultBytes: 32,
  },
  {
    id: 'API_KEY',
    label: 'API Key / Bearer Token',
    shortLabel: 'API Key',
    description: 'Prefixed secret token safe for HTTP Authorization headers and SDKs.',
    envName: 'API_KEY',
    defaultFormat: 'ALPHANUMERIC',
    defaultBytes: 32,
    defaultPrefix: 'sk_live_',
  },
  {
    id: 'ENCRYPTION_KEY',
    label: 'AES-256 Encryption Key',
    shortLabel: 'AES-256 Key',
    description: 'Exact 256-bit symmetric key for encrypting app payloads & storage.',
    envName: 'ENCRYPTION_KEY',
    defaultFormat: 'HEX',
    defaultBytes: 32,
  },
  {
    id: 'WEBHOOK_SECRET',
    label: 'Webhook Signing Secret',
    shortLabel: 'Webhook',
    description: 'Verify incoming webhook HMAC signatures cleanly without encoding issues.',
    envName: 'WEBHOOK_SECRET',
    defaultFormat: 'BASE64URL',
    defaultBytes: 32,
    defaultPrefix: 'whsec_',
  },
  {
    id: 'DB_PASSWORD',
    label: 'Database / URI-Safe Password',
    shortLabel: 'DB Password',
    description: 'Zero @ : / ? # chars so Postgres, MongoDB & Redis connection URLs never break.',
    envName: 'DATABASE_PASSWORD',
    defaultFormat: 'ALPHANUMERIC',
    defaultBytes: 24,
  },
  {
    id: 'OAUTH_CLIENT',
    label: 'OAuth / App Client Secret',
    shortLabel: 'OAuth Secret',
    description: 'URL-safe high-entropy secret for OAuth apps, Firebase & custom SaaS clients.',
    envName: 'CLIENT_SECRET',
    defaultFormat: 'URL_SAFE',
    defaultBytes: 32,
  },
  {
    id: 'UUID_V4',
    label: 'UUID v4 / Tenant ID',
    shortLabel: 'UUID v4',
    description: 'RFC 4122 random identifier for client IDs, projects, and webhooks.',
    envName: 'APP_ID',
    defaultFormat: 'UUID',
    defaultBytes: 16,
  },
];

export function generateUuidV4(): string {
  const bytes = getSecureRandomBytes(16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export interface DevSecretOptions {
  format: DevSecretFormat;
  bytes?: number;
  prefix?: string;
}

/**
 * Generates CSPRNG developer/application secrets in exact cryptographic formats
 * (Hex, Base64URL, URL-safe, Alphanumeric, UUID v4) completely offline.
 */
export function generateDevSecret(opts: DevSecretOptions): string {
  const prefix = opts.prefix ?? '';
  if (opts.format === 'UUID') {
    return `${prefix}${generateUuidV4()}`;
  }

  const byteCount = Math.max(12, Math.min(128, Math.round(opts.bytes ?? 32)));
  const rand = getSecureRandomBytes(byteCount);

  if (opts.format === 'HEX') {
    const hex = Array.from(rand, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${prefix}${hex}`;
  }

  if (opts.format === 'BASE64URL') {
    const b64u = toBase64(rand).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `${prefix}${b64u}`;
  }

  const alphabet =
    opts.format === 'URL_SAFE'
      ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~'
      : 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const charCount = byteCount;
  const charRand = getSecureRandomBytes(charCount);
  let out = '';
  for (let i = 0; i < charCount; i++) {
    out += alphabet[charRand[i]! % alphabet.length]!;
  }
  return `${prefix}${out}`;
}

export function isWeakSecret(secret: string): boolean {
  if (isCommonPasswordOffline(secret)) return true;
  if (secret.length < 12) return true;
  const hasLower = /[a-z]/.test(secret);
  const hasUpper = /[A-Z]/.test(secret);
  const hasDigit = /\d/.test(secret);
  const hasSymbol = /[^A-Za-z0-9]/.test(secret);
  const classes = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
  return classes < 3;
}

export interface VaultHealthReport {
  score: number;
  totalChecked: number;
  strongCount: number;
  commonItems: MobileVaultItem[];
  weakItems: MobileVaultItem[];
  reusedItems: MobileVaultItem[];
}

export function analyzeVaultHealth(items: MobileVaultItem[]): VaultHealthReport {
  const loginOrWallet = items.filter(
    (item) => (item.password && item.password.length > 0) || (item.seedPhrase && item.seedPhrase.length > 0),
  );
  if (loginOrWallet.length === 0) {
    return {
      score: 100,
      totalChecked: 0,
      strongCount: 0,
      commonItems: [],
      weakItems: [],
      reusedItems: [],
    };
  }

  const secretCounts = new Map<string, number>();
  for (const item of loginOrWallet) {
    const s = item.password ?? item.seedPhrase ?? '';
    secretCounts.set(s, (secretCounts.get(s) ?? 0) + 1);
  }

  const commonItems: MobileVaultItem[] = [];
  const weakItems: MobileVaultItem[] = [];
  const reusedItems: MobileVaultItem[] = [];
  let strongCount = 0;

  for (const item of loginOrWallet) {
    const s = item.password ?? item.seedPhrase ?? '';
    const isReused = (secretCounts.get(s) ?? 0) > 1;
    const isCommon = Boolean(item.password && isCommonPasswordOffline(item.password));
    const weak = Boolean(item.password && isWeakSecret(item.password));
    if (isReused) reusedItems.push(item);
    if (isCommon) commonItems.push(item);
    if (weak) weakItems.push(item);
    if (!isReused && !weak) strongCount += 1;
  }

  const rawScore = Math.round((strongCount / loginOrWallet.length) * 100);
  return {
    score: Math.max(0, Math.min(100, rawScore)),
    totalChecked: loginOrWallet.length,
    strongCount,
    commonItems,
    weakItems,
    reusedItems,
  };
}

/**
 * Zero-Knowledge k-Anonymity Breach Scan:
 * Sends ONLY the 5-char SHA-1 prefix; matches full suffix locally on the phone.
 */
export async function checkPasswordBreaches(
  items: MobileVaultItem[],
  fetchRange: (prefix5: string) => Promise<string>,
): Promise<Record<string, number>> {
  const candidates = items.filter((item) => item.password && item.password.length > 0);
  const prefixCache = new Map<string, Map<string, number>>();
  const breached: Record<string, number> = {};

  for (const item of candidates) {
    const fullHash = sha1Hex(item.password!);
    const prefix = fullHash.slice(0, 5);
    const suffix = fullHash.slice(5);

    let suffixMap = prefixCache.get(prefix);
    if (!suffixMap) {
      const rangeBody = await fetchRange(prefix);
      suffixMap = new Map<string, number>();
      for (const line of rangeBody.split(/\r?\n/)) {
        const [sfx, countStr] = line.trim().split(':');
        if (sfx && countStr) {
          suffixMap.set(sfx.toUpperCase(), Number(countStr) || 1);
        }
      }
      prefixCache.set(prefix, suffixMap);
    }

    const hits = suffixMap.get(suffix);
    if (hits && hits > 0) {
      breached[item.id] = hits;
    }
  }

  return breached;
}

export interface AgedSecretEntry {
  item: MobileVaultItem;
  ageDays: number;
}

/**
 * Identifies login/wallet secrets whose latest rotation timestamp is older than `maxAgeDays`.
 */
export function findAgedPasswords(
  items: MobileVaultItem[],
  maxAgeDays = 180,
  nowMs = Date.now(),
): AgedSecretEntry[] {
  const dayMs = 86_400_000;
  const aged: AgedSecretEntry[] = [];

  for (const item of items) {
    if (!item.password && !item.seedPhrase && !item.privateKey) continue;
    const latestIso =
      item.history && item.history.length > 0
        ? item.history[item.history.length - 1]!.updatedAt
        : item.updatedAt;
    const parsedMs = Date.parse(latestIso);
    if (!Number.isFinite(parsedMs)) continue;
    const ageDays = Math.floor((nowMs - parsedMs) / dayMs);
    if (ageDays >= maxAgeDays) {
      aged.push({ item, ageDays });
    }
  }

  return aged.sort((a, b) => b.ageDays - a.ageDays);
}
