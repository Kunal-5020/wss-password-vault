import { DetectDocumentTextCommand, TextractClient } from '@aws-sdk/client-textract';

export interface ParsedCredentialScan {
  title?: string;
  username?: string;
  password?: string;
  lineCount: number;
}

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const URL_RE = /(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)/i;

/**
 * Extracts likely credential fields (title, username/email, password) from raw OCR lines.
 * Runs statelessly in memory with zero persistence.
 */
export function parseCredentialLines(lines: string[]): ParsedCredentialScan {
  const cleaned = lines.map((l) => l.trim()).filter((l) => l.length > 0);
  let title: string | undefined;
  let username: string | undefined;
  let password: string | undefined;

  for (let i = 0; i < cleaned.length; i++) {
    const line = cleaned[i]!;
    const lower = line.toLowerCase();

    const emailMatch = line.match(EMAIL_RE);
    if (!username && emailMatch) {
      username = emailMatch[0];
    }

    if (
      !username &&
      (lower.startsWith('user') || lower.startsWith('login') || lower.startsWith('id'))
    ) {
      const inline = line.split(/[:=]/).slice(1).join(':').trim();
      username = inline || cleaned[i + 1];
    }

    if (
      !password &&
      (lower.startsWith('pass') ||
        lower.startsWith('pwd') ||
        lower.startsWith('pin') ||
        lower.startsWith('key') ||
        lower.startsWith('secret'))
    ) {
      const inline = line.split(/[:=]/).slice(1).join(':').trim();
      password = inline || cleaned[i + 1];
    }

    if (!title) {
      const urlMatch = line.match(URL_RE);
      if (urlMatch && !EMAIL_RE.test(line)) {
        const host = urlMatch[1]!.split('.')[0]!;
        title = host.charAt(0).toUpperCase() + host.slice(1);
      }
    }
  }

  // Heuristic fallback when lines lack labels (e.g. screenshot of email + strong password)
  if (!password && username) {
    const candidate = cleaned.find(
      (l) => l !== username && !l.includes(' ') && l.length >= 8 && l.length <= 64,
    );
    if (candidate) password = candidate;
  }

  if (!title && username && username.includes('@')) {
    const domain = username.split('@')[1]?.split('.')[0];
    if (domain && !['gmail', 'outlook', 'yahoo', 'icloud', 'proton'].includes(domain.toLowerCase())) {
      title = domain.charAt(0).toUpperCase() + domain.slice(1);
    }
  }

  return {
    title,
    username,
    password,
    lineCount: cleaned.length,
  };
}

export async function extractCredentialFromImageBuffer(
  imageBytes: Buffer,
): Promise<ParsedCredentialScan> {
  if (process.env.USE_AWS_TEXTRACT === 'true') {
    const client = new TextractClient({ region: process.env.AWS_REGION ?? 'ap-south-1' });
    const out = await client.send(
      new DetectDocumentTextCommand({ Document: { Bytes: imageBytes } }),
    );
    const lines = (out.Blocks ?? [])
      .filter((b) => b.BlockType === 'LINE' && typeof b.Text === 'string')
      .map((b) => b.Text as string);
    return parseCredentialLines(lines);
  }

  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  try {
    const {
      data: { text },
    } = await worker.recognize(imageBytes);
    return parseCredentialLines(text.split(/\r?\n/));
  } finally {
    await worker.terminate();
  }
}
