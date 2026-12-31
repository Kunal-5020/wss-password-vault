import type { CustomVaultField, MobileVaultItem } from './mobile-vault-crypto';

export interface ParsedEnvEntry {
  key: string;
  value: string;
}

/**
 * Parses `.env` text (`KEY=VALUE` lines, ignoring comments/blanks and stripping matching quotes)
 * into clean key/value pairs on-device.
 */
export function parseDotEnvLines(raw: string): ParsedEnvEntry[] {
  const entries: ParsedEnvEntry[] = [];
  const seen = new Map<string, number>();

  for (const rawLine of raw.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const withoutExport = trimmed.startsWith('export ')
      ? trimmed.slice(7).trim()
      : trimmed;
    const eqIdx = withoutExport.indexOf('=');
    if (eqIdx <= 0) continue;

    const key = withoutExport.slice(0, eqIdx).trim();
    if (!key) continue;

    let val = withoutExport.slice(eqIdx + 1).trim();
    if (
      val.length >= 2 &&
      ((val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'")))
    ) {
      val = val.slice(1, -1);
    }

    const existingIdx = seen.get(key);
    if (existingIdx !== undefined) {
      entries[existingIdx] = { key, value: val };
    } else {
      seen.set(key, entries.length);
      entries.push({ key, value: val });
    }
  }
  return entries;
}

/**
 * Formats an entry's linked fields (plus optional primary secret/username) into clean `.env` lines.
 */
export function formatFieldsAsDotEnv(fields: CustomVaultField[]): string {
  return fields
    .filter((f) => f.label.trim().length > 0 && f.value.length > 0)
    .map((f) => {
      const envKey = f.label
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'SECRET_VALUE';
      const needsQuotes = /\s|#/.test(f.value);
      const formattedVal = needsQuotes
        ? `"${f.value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
        : f.value;
      return `${envKey}=${formattedVal}`;
    })
    .join('\n');
}

/**
 * Formats all secrets and linked fields across entries in a project section into a single `.env` bundle.
 */
export function formatSectionItemsAsDotEnv(items: MobileVaultItem[]): string {
  const blocks: string[] = [];
  for (const item of items) {
    const lines: string[] = [];
    if (item.customFields && item.customFields.length > 0) {
      const custom = formatFieldsAsDotEnv(item.customFields);
      if (custom) lines.push(custom);
    }
    const secretVal = item.password || item.seedPhrase || item.privateKey || item.totpSecret;
    if (secretVal && (!item.customFields || item.customFields.length === 0)) {
      const key =
        item.title
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_]+/g, '_')
          .replace(/^_+|_+$/g, '') || 'SECRET_VALUE';
      const needsQuotes = /\s|#/.test(secretVal);
      lines.push(`${key}=${needsQuotes ? `"${secretVal.replace(/"/g, '\\"')}"` : secretVal}`);
    }
    if (lines.length > 0) {
      blocks.push(`# ${item.title}\n${lines.join('\n')}`);
    }
  }
  return blocks.join('\n\n');
}
