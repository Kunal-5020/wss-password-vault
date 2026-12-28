import { hmac } from '@noble/hashes/hmac.js';
import { sha1 } from '@noble/hashes/legacy.js';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export interface ParsedOtpAuth {
  secret: string;
  issuer?: string;
  accountName?: string;
}

/**
 * Parses an otpauth://totp/... QR payload or raw Base32 setup key completely offline.
 */
export function parseOtpAuthUri(raw: string): ParsedOtpAuth {
  const trimmed = raw.trim();
  if (!trimmed.toLowerCase().startsWith('otpauth://')) {
    return { secret: normalizeTotpSecret(trimmed) };
  }

  const secretMatch = trimmed.match(/[?&]secret=([A-Za-z2-7]+)/i);
  const issuerMatch = trimmed.match(/[?&]issuer=([^&#]+)/i);
  const pathMatch = trimmed.match(/^otpauth:\/\/(?:totp|hotp)\/([^?#]+)/i);

  let issuer = issuerMatch?.[1] ? decodeURIComponent(issuerMatch[1]).trim() : undefined;
  let accountName: string | undefined;

  if (pathMatch?.[1]) {
    const label = decodeURIComponent(pathMatch[1]).trim();
    const colonIdx = label.indexOf(':');
    if (colonIdx !== -1) {
      const labelIssuer = label.slice(0, colonIdx).trim();
      const labelAcct = label.slice(colonIdx + 1).trim();
      if (!issuer && labelIssuer) issuer = labelIssuer;
      if (labelAcct) accountName = labelAcct;
    } else if (label) {
      accountName = label;
    }
  }

  return {
    secret: secretMatch?.[1] ? secretMatch[1].toUpperCase() : '',
    issuer,
    accountName,
  };
}

export function normalizeTotpSecret(raw: string): string {
  // Support otpauth://totp/...?secret=XXXX URLs or raw Base32 secrets
  const trimmed = raw.trim();
  if (trimmed.toLowerCase().startsWith('otpauth://')) {
    const match = trimmed.match(/[?&]secret=([A-Za-z2-7]+)/i);
    if (match?.[1]) return match[1].toUpperCase();
  }
  return trimmed.replace(/[\s=-]/g, '').toUpperCase();
}

export function decodeBase32(secret: string): Uint8Array {
  const cleaned = normalizeTotpSecret(secret);
  let bits = 0;
  let value = 0;
  const out: number[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]!);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export interface TotpResult {
  code: string;
  secondsRemaining: number;
  period: number;
}

/**
 * Generates an RFC 6238 6-digit TOTP verification code locally (100% offline).
 */
export function generateTotpCode(
  secret: string,
  nowMs = Date.now(),
  period = 30,
): TotpResult | null {
  const key = decodeBase32(secret);
  if (key.length === 0) return null;

  const epochSec = Math.floor(nowMs / 1000);
  const counter = Math.floor(epochSec / period);
  const secondsRemaining = period - (epochSec % period);

  const msg = new Uint8Array(8);
  let tmp = counter;
  for (let i = 7; i >= 0; i--) {
    msg[i] = tmp & 0xff;
    tmp = Math.floor(tmp / 256);
  }

  const digest = hmac(sha1, key, msg);
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary =
    ((digest[offset]! & 0x7f) << 24) |
    ((digest[offset + 1]! & 0xff) << 16) |
    ((digest[offset + 2]! & 0xff) << 8) |
    (digest[offset + 3]! & 0xff);

  const otp = (binary % 1_000_000).toString().padStart(6, '0');
  return { code: otp, secondsRemaining, period };
}
