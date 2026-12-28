import { describe, expect, it } from 'vitest';
import {
  exportTransferBackup,
  importTransferBackup,
  importTransferBackupBundle,
} from '../backup-transfer';
import {
  decryptMobilePayload,
  deriveMobileMasterKeys,
  encryptMobilePayload,
  generateMobileStrongPassword,
  getSecureRandomBytes,
  sha1Hex,
} from '../mobile-vault-crypto';
import { generateTotpCode, parseOtpAuthUri } from '../totp';
import {
  analyzeVaultHealth,
  checkPasswordBreaches,
  generateCustomPassword,
  generatePassphrase,
  isCommonPasswordOffline,
} from '../vault-health';

describe('ZeroKeep Offline Vault Crypto & Backup', () => {
  it('generates strong 20-char passwords with all character classes', () => {
    const pw = generateMobileStrongPassword(20);
    expect(pw).toHaveLength(20);
    expect(/[A-Z]/.test(pw)).toBe(true);
    expect(/[a-z]/.test(pw)).toBe(true);
    expect(/\d/.test(pw)).toBe(true);
    expect(/[^A-Za-z0-9]/.test(pw)).toBe(true);
  });

  it('encrypts and decrypts wallet & card secrets on mobile', async () => {
    const key = getSecureRandomBytes(32);
    const enc = await encryptMobilePayload(key, {
      version: 1,
      type: 'WALLET',
      title: 'Trust Wallet',
      category: 'Crypto',
      seedPhrase: 'word1 word2 word3 word4',
    });
    expect(enc.ciphertextB64).not.toContain('Trust Wallet');

    const dec = await decryptMobilePayload(key, enc.ciphertextB64, enc.ivB64);
    expect(dec.title).toBe('Trust Wallet');
    expect(dec.seedPhrase).toBe('word1 word2 word3 word4');
  });

  it('exports and imports encrypted transfer backups across devices cleanly', async () => {
    const sample = [
      {
        id: '1',
        version: 1,
        type: 'LOGIN' as const,
        title: 'Gmail',
        category: 'Work',
        username: 'kunal@example.com',
        password: 'SuperSecret!99',
        updatedAt: '2026-12-26T10:00:00Z',
      },
      {
        id: '2',
        version: 1,
        type: 'CARD' as const,
        title: 'HDFC Millennia',
        category: 'Finance',
        cardNumber: '4111222233334444',
        expiry: '08/29',
        cvv: '842',
        updatedAt: '2026-12-26T10:00:00Z',
      },
    ];

    const exportedJson = await exportTransferBackup(sample, 'move1234');
    expect(exportedJson).not.toContain('SuperSecret!99');
    expect(exportedJson).not.toContain('4111222233334444');
    expect(exportedJson).toContain('zerokeep-backup-v1');

    const restored = await importTransferBackup(exportedJson, 'move1234');
    expect(restored).toHaveLength(2);
    expect(restored[0]?.password).toBe('SuperSecret!99');
    expect(restored[1]?.cardNumber).toBe('4111222233334444');
    expect(restored[1]?.cvv).toBe('842');

    await expect(importTransferBackup(exportedJson, 'wrongpass')).rejects.toThrow(
      /Wrong transfer passphrase/i,
    );
  });

  it('derives deterministic keys when needed for verifier checks', async () => {
    const a = await deriveMobileMasterKeys('zerokeep:test', 'Pass!1234', 1000, true);
    const b = await deriveMobileMasterKeys('zerokeep:test', 'Pass!1234', 1000, true);
    expect(a.encryptionKey).toEqual(b.encryptionKey);
  });

  it('generates custom passwords, passphrases, and audits weak or reused secrets offline', () => {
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

  it('supports pure k-anonymity check helper on injected offline lookup', async () => {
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
      async () => `${suffix}:3861493`,
    );
    expect(hits['item-leaked']).toBe(3861493);
  });

  it('generates standard 6-digit RFC 6238 TOTP authenticator codes', () => {
    const totp = generateTotpCode('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59_000, 30);
    expect(totp?.code).toBe('287082');

    const parsed = parseOtpAuthUri(
      'otpauth://totp/GitHub:kunal@example.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub',
    );
    expect(parsed.secret).toBe('JBSWY3DPEHPK3PXP');
    expect(parsed.issuer).toBe('GitHub');
    expect(parsed.accountName).toBe('kunal@example.com');
  });

  it('preserves branching sections, authenticator entries, and multi-field bundles across export/import', async () => {
    const sections = [
      { id: 'sec-bank', name: 'Banking Details', createdAt: '2026-12-27T10:00:00Z' },
      {
        id: 'sec-sbi',
        name: 'SBI Account',
        parentId: 'sec-bank',
        createdAt: '2026-12-27T10:01:00Z',
      },
    ];
    const items = [
      {
        id: 'sbi-bundle',
        version: 1,
        type: 'LOGIN' as const,
        title: 'SBI NetBanking',
        category: 'Finance',
        accountTag: 'Savings',
        sectionId: 'sec-sbi',
        username: 'sbi_user_01',
        password: 'BankSecret!99',
        customFields: [
          { id: 'cf-1', label: 'Account No.', value: '30123456789', kind: 'ACCOUNT' as const },
          { id: 'cf-2', label: 'ATM PIN', value: '4821', kind: 'PIN' as const },
        ],
        updatedAt: '2026-12-27T10:02:00Z',
      },
      {
        id: 'auth-1',
        version: 1,
        type: 'AUTHENTICATOR' as const,
        title: 'GitHub',
        issuer: 'GitHub',
        accountTag: 'Personal',
        username: 'kunal',
        totpSecret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
        category: '2FA',
        updatedAt: '2026-12-27T10:03:00Z',
      },
    ];

    const json = await exportTransferBackup(items, 'bundlePass1', sections);
    expect(json).not.toContain('30123456789');
    expect(json).not.toContain('BankSecret!99');

    const bundle = await importTransferBackupBundle(json, 'bundlePass1');
    expect(bundle.sections).toHaveLength(2);
    expect(bundle.sections[1]?.parentId).toBe('sec-bank');
    expect(bundle.items[0]?.accountTag).toBe('Savings');
    expect(bundle.items[0]?.customFields).toHaveLength(2);
    expect(bundle.items[1]?.type).toBe('AUTHENTICATOR');
  });
});
