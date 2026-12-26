import { describe, expect, it } from 'vitest';
import {
  decryptMobilePayload,
  deriveMobileMasterKeys,
  encryptMobilePayload,
  generateMobileStrongPassword,
  sha1Hex,
} from '../mobile-vault-crypto';
import { generateTotpCode } from '../totp';
import {
  analyzeVaultHealth,
  checkPasswordBreaches,
  generateCustomPassword,
  generatePassphrase,
  isCommonPasswordOffline,
} from '../vault-health';

describe('Mobile Vault Zero-Knowledge Crypto', () => {
  it('generates strong 20-char passwords with all character classes', () => {
    const pw = generateMobileStrongPassword(20);
    expect(pw).toHaveLength(20);
    expect(/[A-Z]/.test(pw)).toBe(true);
    expect(/[a-z]/.test(pw)).toBe(true);
    expect(/\d/.test(pw)).toBe(true);
    expect(/[^A-Za-z0-9]/.test(pw)).toBe(true);
  });

  it('encrypts and decrypts wallet & card secrets on mobile', async () => {
    const { encryptionKey } = await deriveMobileMasterKeys('kunal@wss.in', 'Pass!1234', 1000);
    const enc = await encryptMobilePayload(encryptionKey, {
      version: 1,
      type: 'WALLET',
      title: 'Trust Wallet',
      category: 'Crypto',
      seedPhrase: 'word1 word2 word3 word4',
    });
    expect(enc.ciphertextB64).not.toContain('Trust Wallet');

    const dec = await decryptMobilePayload(encryptionKey, enc.ciphertextB64, enc.ivB64);
    expect(dec.title).toBe('Trust Wallet');
    expect(dec.seedPhrase).toBe('word1 word2 word3 word4');
  });

  it('generates custom passwords, passphrases, and audits weak or reused secrets', () => {
    const custom = generateCustomPassword({
      length: 16,
      uppercase: true,
      numbers: true,
      symbols: false,
    });
    expect(custom).toHaveLength(16);
    expect(/[^A-Za-z0-9]/.test(custom)).toBe(false);

    const phrase = generatePassphrase(4);
    expect(phrase.split('-')).toHaveLength(4);

    const report = analyzeVaultHealth([
      {
        id: '1',
        version: 1,
        type: 'LOGIN',
        title: 'Strong Unique',
        category: 'Work',
        updatedAt: '2026-01-01T00:00:00Z',
        password: 'X9!kL2#mQ8$pW4@z',
      },
      {
        id: '2',
        version: 1,
        type: 'LOGIN',
        title: 'Weak A',
        category: 'Work',
        updatedAt: '2026-01-01T00:00:00Z',
        password: 'password',
      },
      {
        id: '3',
        version: 1,
        type: 'LOGIN',
        title: 'Weak Reused B',
        category: 'Work',
        updatedAt: '2026-01-01T00:00:00Z',
        password: 'password',
      },
    ]);

    expect(report.totalChecked).toBe(3);
    expect(report.strongCount).toBe(1);
    expect(report.commonItems).toHaveLength(2);
    expect(report.weakItems).toHaveLength(2);
    expect(report.reusedItems).toHaveLength(2);
    expect(report.score).toBe(33);
    expect(isCommonPasswordOffline('123456')).toBe(true);
  });

  it('checks public password breaches using k-anonymity (5-char SHA-1 prefix only)', async () => {
    const queriedPrefixes: string[] = [];
    const leakedPw = 'password';
    const fullHash = sha1Hex(leakedPw);
    const suffix = fullHash.slice(5);

    const hits = await checkPasswordBreaches(
      [
        {
          id: 'item-leaked',
          version: 1,
          type: 'LOGIN',
          title: 'Legacy Site',
          category: 'Work',
          updatedAt: '2026-01-01T00:00:00Z',
          password: leakedPw,
        },
      ],
      async (prefix5) => {
        queriedPrefixes.push(prefix5);
        return `${suffix}:3861493\n00000000000000000000000000000000000:1`;
      },
    );

    expect(queriedPrefixes).toEqual([fullHash.slice(0, 5)]);
    expect(queriedPrefixes[0]).toHaveLength(5);
    expect(hits['item-leaked']).toBe(3861493);
  });

  it('generates standard 6-digit RFC 6238 TOTP authenticator codes', () => {
    // RFC 6238 test vector secret (ASCII "12345678901234567890" -> Base32 GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ)
    const totp = generateTotpCode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59_000, 30);
    expect(totp?.code).toBe('287082');
  });
});
