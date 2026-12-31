import type { CustomVaultField, MobileVaultItem } from './mobile-vault-crypto';

export interface ExternalImportSummary {
  formatLabel: string;
  items: MobileVaultItem[];
}

/**
 * RFC 4180 CSV parser supporting quoted commas, escaped quotes (`""`), and multiline cells.
 */
function parseCsvRows(raw: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    const next = raw[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim().length > 0));
}

function deriveTitleFromUrl(url: string, fallbackUsername: string): string {
  const cleanUrl = url.trim();
  if (cleanUrl) {
    try {
      const host = new URL(cleanUrl.includes('://') ? cleanUrl : `https://${cleanUrl}`).hostname;
      const stripped = host.replace(/^www\./i, '');
      if (stripped) return stripped;
    } catch {
      const hostMatch = cleanUrl.replace(/^https?:\/\//i, '').split('/')[0];
      if (hostMatch) return hostMatch;
    }
  }
  return fallbackUsername.trim() || 'Imported Login';
}

interface BitwardenJsonItem {
  type?: number;
  name?: string;
  notes?: string | null;
  login?: {
    username?: string | null;
    password?: string | null;
    totp?: string | null;
    uris?: Array<{ uri?: string | null }>;
  };
  fields?: Array<{ name?: string | null; value?: string | null; type?: number }>;
}

/**
 * Parses Chrome / Edge / Brave / 1Password CSV or Bitwarden JSON exports strictly on-device.
 */
export function parseExternalPasswordExport(rawText: string): ExternalImportSummary {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Paste CSV or Bitwarden JSON export text first.');
  }

  const now = new Date().toISOString();

  // 1. Try JSON (Bitwarden export)
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('Invalid JSON export. Check that the full export text was pasted.');
    }

    const bwList: BitwardenJsonItem[] = Array.isArray(parsed)
      ? (parsed as BitwardenJsonItem[])
      : Array.isArray((parsed as { items?: unknown[] }).items)
        ? ((parsed as { items: BitwardenJsonItem[] }).items)
        : [];

    if (bwList.length === 0) {
      throw new Error('No entries found in Bitwarden JSON export.');
    }

    const items: MobileVaultItem[] = [];
    bwList.forEach((entry, idx) => {
      const title = (entry.name ?? '').trim();
      const login = entry.login;
      const username = (login?.username ?? '').trim();
      const password = login?.password ?? '';
      const websiteUrl = (login?.uris?.[0]?.uri ?? '').trim();
      const totpSecret = (login?.totp ?? '').trim();
      const notes = (entry.notes ?? '').trim();
      const customFields: CustomVaultField[] = (entry.fields ?? [])
        .filter((f) => Boolean(f.name && f.value))
        .map((f, fIdx) => ({
          id: `bw-${idx}-${fIdx}`,
          label: String(f.name),
          value: String(f.value),
          kind: f.type === 1 ? 'SECRET' : 'TEXT',
        }));

      if (!title && !username && !password && !notes && !totpSecret) return;

      const isOnlyNote = entry.type === 2 && !password && !username;
      items.push({
        id: `ext-bw-${Date.now()}-${idx}`,
        version: 1,
        type: isOnlyNote ? 'NOTE' : totpSecret && !password ? 'AUTHENTICATOR' : 'LOGIN',
        title: title || deriveTitleFromUrl(websiteUrl, username),
        category: isOnlyNote ? 'Note' : 'Imported',
        websiteUrl: websiteUrl || undefined,
        username: username || undefined,
        password: password || undefined,
        totpSecret: totpSecret || undefined,
        notes: notes || undefined,
        customFields: customFields.length > 0 ? customFields : undefined,
        updatedAt: now,
      });
    });

    if (items.length === 0) {
      throw new Error('No importable logins or notes were found in that JSON.');
    }
    return { formatLabel: 'Bitwarden JSON', items };
  }

  // 2. CSV (Chrome / Edge / Brave / 1Password / generic CSV)
  const rows = parseCsvRows(trimmed);
  if (rows.length < 2) {
    throw new Error('CSV must include a header row and at least one credential row.');
  }

  const headers = rows[0]!.map((h) => h.trim().toLowerCase());
  const findCol = (...candidates: string[]) =>
    headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const titleCol = findCol('name', 'title', 'service', 'account');
  const urlCol = findCol('url', 'website', 'origin', 'login_uri');
  const userCol = findCol('username', 'user', 'email', 'login_username', 'login');
  const passCol = findCol('password', 'pass', 'login_password', 'secret');
  const noteCol = findCol('note', 'notes', 'extra', 'comment');
  const totpCol = findCol('totp', 'otpauth', '2fa', 'login_totp');

  if (passCol === -1 && userCol === -1) {
    throw new Error(
      'Could not recognize CSV columns. Expected headers such as name,url,username,password.',
    );
  }

  const items: MobileVaultItem[] = [];
  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r]!;
    const rawTitle = titleCol >= 0 ? (cols[titleCol] ?? '').trim() : '';
    const rawUrl = urlCol >= 0 ? (cols[urlCol] ?? '').trim() : '';
    const rawUser = userCol >= 0 ? (cols[userCol] ?? '').trim() : '';
    const rawPass = passCol >= 0 ? (cols[passCol] ?? '').trim() : '';
    const rawNotes = noteCol >= 0 ? (cols[noteCol] ?? '').trim() : '';
    const rawTotp = totpCol >= 0 ? (cols[totpCol] ?? '').trim() : '';

    if (!rawTitle && !rawUser && !rawPass && !rawNotes && !rawTotp) continue;

    items.push({
      id: `ext-csv-${Date.now()}-${r}`,
      version: 1,
      type: rawTotp && !rawPass ? 'AUTHENTICATOR' : 'LOGIN',
      title: rawTitle || deriveTitleFromUrl(rawUrl, rawUser),
      category: 'Imported',
      websiteUrl: rawUrl || undefined,
      username: rawUser || undefined,
      password: rawPass || undefined,
      totpSecret: rawTotp || undefined,
      notes: rawNotes || undefined,
      updatedAt: now,
    });
  }

  if (items.length === 0) {
    throw new Error('No credential rows found in that CSV.');
  }

  return { formatLabel: 'Browser / Password CSV', items };
}
