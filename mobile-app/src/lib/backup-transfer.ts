import {
  decryptMobilePayload,
  deriveMobileMasterKeys,
  encryptMobilePayload,
  getSecureRandomBytes,
  toBase64,
  type MobileVaultItem,
  type VaultSection,
} from './mobile-vault-crypto';

export interface ZeroKeepBackupEnvelope {
  app: 'ZeroKeep';
  format: 'zerokeep-backup-v1';
  exportedAt: string;
  itemCount: number;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
}

const BACKUP_ITERATIONS = 10_000;

/**
 * Encrypts vault items (and optional branching sections) with a user-chosen transfer passphrase
 * so they can be moved safely across phones via Share, Files, or Clipboard without any server.
 */
export async function exportTransferBackup(
  items: MobileVaultItem[],
  passphrase: string,
  sections: VaultSection[] = [],
): Promise<string> {
  const cleanPass = passphrase.trim();
  if (cleanPass.length < 4) {
    throw new Error('Transfer passphrase must be at least 4 characters.');
  }

  const saltB64 = toBase64(getSecureRandomBytes(16));
  const { encryptionKey } = await deriveMobileMasterKeys(
    `zerokeep-transfer:${saltB64}`,
    cleanPass,
    BACKUP_ITERATIONS,
    true,
  );

  const encrypted = await encryptMobilePayload(encryptionKey, {
    items,
    ...(sections.length > 0 ? { sections } : {}),
  });
  const envelope: ZeroKeepBackupEnvelope = {
    app: 'ZeroKeep',
    format: 'zerokeep-backup-v1',
    exportedAt: new Date().toISOString(),
    itemCount: items.length,
    saltB64,
    ivB64: encrypted.ivB64,
    ciphertextB64: encrypted.ciphertextB64,
  };
  return JSON.stringify(envelope, null, 2);
}

/**
 * Decrypts and validates a ZeroKeep transfer backup JSON string, returning both items and sections.
 */
export async function importTransferBackupBundle(
  rawJson: string,
  passphrase: string,
): Promise<{ items: MobileVaultItem[]; sections: VaultSection[] }> {
  let parsed: Partial<ZeroKeepBackupEnvelope>;
  try {
    parsed = JSON.parse(rawJson.trim()) as Partial<ZeroKeepBackupEnvelope>;
  } catch {
    throw new Error('Invalid backup data. Please paste the full ZeroKeep backup JSON.');
  }

  if (
    parsed.format !== 'zerokeep-backup-v1' ||
    !parsed.saltB64 ||
    !parsed.ivB64 ||
    !parsed.ciphertextB64
  ) {
    throw new Error('Unsupported or incomplete ZeroKeep backup format.');
  }

  const cleanPass = passphrase.trim();
  if (cleanPass.length < 4) {
    throw new Error('Enter the transfer passphrase used when exporting this backup.');
  }

  const { encryptionKey } = await deriveMobileMasterKeys(
    `zerokeep-transfer:${parsed.saltB64}`,
    cleanPass,
    BACKUP_ITERATIONS,
    true,
  );

  try {
    const decrypted = await decryptMobilePayload<{
      items?: MobileVaultItem[];
      sections?: VaultSection[];
    }>(encryptionKey, parsed.ciphertextB64, parsed.ivB64);
    if (!Array.isArray(decrypted.items)) {
      throw new Error('Backup contains no valid items list.');
    }
    return {
      items: decrypted.items.filter(
        (it) => Boolean(it && typeof it.title === 'string' && typeof it.type === 'string'),
      ),
      sections: Array.isArray(decrypted.sections)
        ? decrypted.sections.filter((s) => Boolean(s && typeof s.id === 'string' && typeof s.name === 'string'))
        : [],
    };
  } catch {
    throw new Error('Wrong transfer passphrase or corrupted backup data.');
  }
}

/**
 * Backwards-compatible wrapper returning only the decrypted items array.
 */
export async function importTransferBackup(
  rawJson: string,
  passphrase: string,
): Promise<MobileVaultItem[]> {
  const { items } = await importTransferBackupBundle(rawJson, passphrase);
  return items;
}
