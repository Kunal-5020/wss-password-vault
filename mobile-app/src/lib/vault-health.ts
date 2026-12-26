import { getSecureRandomBytes, sha1Hex, type MobileVaultItem } from './mobile-vault-crypto';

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
