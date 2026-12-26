import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  Optional,
  PipeTransform,
  UnauthorizedException,
} from '@nestjs/common';
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type {
  ZkVaultAuthInput,
  ZkVaultBlobInput,
  ZkVaultGoogleAuthInput,
  ZkVaultProfileUpdateInput,
  ZkVaultScanImageInput,
  ZkVaultSuggestionInput,
  ZkVaultTelemetryInput,
} from '@wss-vault/contracts';
import type { ZodSchema } from 'zod';
import { extractCredentialFromImageBuffer } from './credential-ocr';
import { PrismaService } from './prisma.service';
import { RedisCacheService } from './redis.service';

export class ZodPipe<T> implements PipeTransform {
  constructor(private readonly schema: ZodSchema<T>) {}
  transform(value: unknown): T {
    const res = this.schema.safeParse(value);
    if (!res.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Validation failed',
        details: res.error.flatten().fieldErrors,
      });
    }
    return res.data;
  }
}

function hashVerifier(val: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(val, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function checkVerifier(val: string, stored: string): boolean {
  const [salt, hex] = stored.split(':');
  if (!salt || !hex) return false;
  const derived = scryptSync(val, salt, 64);
  const expected = Buffer.from(hex, 'hex');
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

export function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (secret && secret.length >= 32) {
    return secret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET (>= 32 chars) must be set in production');
  }
  return secret || 'dev-only-vault-secret-not-for-prod';
}

@Injectable()
export class ZkVaultService {
  private readonly rateLimits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly redis?: RedisCacheService,
  ) {}

  private async enforceRateLimit(key: string, maxRequests = 10, windowMs = 15 * 60 * 1000) {
    if (this.redis) {
      const count = await this.redis.incrWithExpiry(`rl:${key}`, Math.ceil(windowMs / 1000));
      if (count > maxRequests) {
        throw new HttpException(
          { code: 'RATE_LIMITED', message: 'Too many requests. Try again later.' },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      return;
    }

    const now = Date.now();
    if (this.rateLimits.size > 5000) {
      for (const [k, v] of this.rateLimits.entries()) {
        if (v.resetAt <= now) this.rateLimits.delete(k);
      }
    }
    const entry = this.rateLimits.get(key);
    if (!entry || entry.resetAt <= now) {
      this.rateLimits.set(key, { count: 1, resetAt: now + windowMs });
      return;
    }
    if (entry.count >= maxRequests) {
      throw new HttpException(
        { code: 'RATE_LIMITED', message: 'Too many requests. Try again later.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    entry.count += 1;
  }

  private signToken(accountId: string): string {
    const exp = Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60;
    const payload = `${accountId}.${exp}`;
    const sig = createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }

  verifyToken(token: string): string {
    const parts = token.split('.');
    if (parts.length !== 3) throw new UnauthorizedException('Invalid token');
    const [accountId, expStr, sig] = parts as [string, string, string];
    const exp = Number(expStr);
    if (!accountId || !Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
      throw new UnauthorizedException('Expired token');
    }
    const expected = createHmac('sha256', getSessionSecret())
      .update(`${accountId}.${expStr}`)
      .digest('base64url');
    if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
      throw new UnauthorizedException('Invalid token');
    }
    return accountId;
  }

  async register(input: ZkVaultAuthInput, ip = 'unknown') {
    const email = input.email.toLowerCase();
    await this.enforceRateLimit(`reg:${ip}:${email}`, 10, 15 * 60 * 1000);
    const existing = await this.prisma.zkVaultAccount.findUnique({ where: { email } });
    if (existing) throw new ConflictException('Account already exists');

    const acc = await this.prisma.zkVaultAccount.create({
      data: {
        email,
        authVerifier: hashVerifier(input.authHash),
        displayName: input.displayName ?? email.split('@')[0],
        preferredMode: input.preferredMode ?? 'CLOUD_SYNC',
        lastLoginAt: new Date(),
      },
    });
    return {
      accountId: acc.id,
      email: acc.email,
      displayName: acc.displayName,
      preferredMode: acc.preferredMode,
      vaultToken: this.signToken(acc.id),
    };
  }

  async login(input: ZkVaultAuthInput, ip = 'unknown') {
    const email = input.email.toLowerCase();
    await this.enforceRateLimit(`login:${ip}:${email}`, 10, 15 * 60 * 1000);
    const acc = await this.prisma.zkVaultAccount.findUnique({ where: { email } });
    if (!acc || !checkVerifier(input.authHash, acc.authVerifier)) {
      throw new UnauthorizedException('Invalid email or master password');
    }
    this.rateLimits.delete(`login:${ip}:${email}`);
    await this.redis?.del(`rl:login:${ip}:${email}`, `vault:profile:${acc.id}`);
    const updated = await this.prisma.zkVaultAccount.update({
      where: { id: acc.id },
      data: {
        lastLoginAt: new Date(),
        ...(input.preferredMode ? { preferredMode: input.preferredMode } : {}),
      },
    });
    return {
      accountId: updated.id,
      email: updated.email,
      displayName: updated.displayName,
      preferredMode: updated.preferredMode,
      vaultToken: this.signToken(updated.id),
    };
  }

  async loginWithGoogle(input: ZkVaultGoogleAuthInput, ip = 'unknown') {
    await this.enforceRateLimit(`google:${ip}`, 15, 15 * 60 * 1000);
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(input.idToken)}`,
    );
    if (!res.ok) {
      throw new UnauthorizedException('Invalid Google ID token');
    }
    const claims = (await res.json()) as {
      sub?: string;
      email?: string;
      email_verified?: string | boolean;
      name?: string;
      aud?: string;
    };

    const allowedAud = process.env.GOOGLE_CLIENT_ID;
    if (allowedAud && claims.aud !== allowedAud) {
      throw new UnauthorizedException('Google token audience mismatch');
    }
    if (!claims.sub || !claims.email || (claims.email_verified !== true && claims.email_verified !== 'true')) {
      throw new UnauthorizedException('Verified Google email required');
    }

    const email = claims.email.toLowerCase();
    let acc = await this.prisma.zkVaultAccount.findUnique({ where: { email } });
    if (!acc) {
      const verifierSource = input.authHash ?? randomBytes(32).toString('hex');
      acc = await this.prisma.zkVaultAccount.create({
        data: {
          email,
          googleSub: claims.sub,
          displayName: claims.name ?? email.split('@')[0],
          preferredMode: 'CLOUD_SYNC',
          authVerifier: hashVerifier(verifierSource),
          lastLoginAt: new Date(),
        },
      });
    } else {
      acc = await this.prisma.zkVaultAccount.update({
        where: { id: acc.id },
        data: {
          googleSub: acc.googleSub ?? claims.sub,
          displayName: acc.displayName ?? claims.name ?? email.split('@')[0],
          lastLoginAt: new Date(),
        },
      });
    }

    return {
      accountId: acc.id,
      email: acc.email,
      displayName: acc.displayName,
      preferredMode: acc.preferredMode,
      vaultToken: this.signToken(acc.id),
    };
  }

  async getProfile(accountId: string) {
    const cacheKey = `vault:profile:${accountId}`;
    const cached = await this.redis?.getJson(cacheKey);
    if (cached) return cached;

    const acc = await this.prisma.zkVaultAccount.findUnique({
      where: { id: accountId },
      select: {
        id: true,
        email: true,
        displayName: true,
        preferredMode: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });
    if (!acc) throw new NotFoundException('Account not found');
    await this.redis?.setJson(cacheKey, acc, 300);
    return acc;
  }

  async updateProfile(accountId: string, input: ZkVaultProfileUpdateInput) {
    const acc = await this.prisma.zkVaultAccount.findUnique({ where: { id: accountId } });
    if (!acc) throw new NotFoundException('Account not found');
    const updated = await this.prisma.zkVaultAccount.update({
      where: { id: accountId },
      data: {
        ...(input.displayName ? { displayName: input.displayName } : {}),
        ...(input.preferredMode ? { preferredMode: input.preferredMode } : {}),
      },
      select: {
        id: true,
        email: true,
        displayName: true,
        preferredMode: true,
        lastLoginAt: true,
      },
    });
    await this.redis?.del(`vault:profile:${accountId}`);
    return updated;
  }

  async deleteAccount(accountId: string) {
    await this.prisma.zkVaultAccount.delete({ where: { id: accountId } });
    await this.redis?.del(`vault:profile:${accountId}`, `vault:blobs:${accountId}`);
    return { ok: true };
  }

  async listBlobs(accountId: string) {
    const cacheKey = `vault:blobs:${accountId}`;
    const cached = await this.redis?.getJson(cacheKey);
    if (cached) return cached;

    const blobs = await this.prisma.zkVaultBlob.findMany({
      where: { accountId },
      include: { history: { orderBy: { version: 'desc' }, take: 20 } },
      orderBy: { updatedAt: 'desc' },
    });
    await this.redis?.setJson(cacheKey, blobs, 120);
    return blobs;
  }

  async createBlob(accountId: string, input: ZkVaultBlobInput) {
    const created = await this.prisma.$transaction(async (tx) => {
      const blob = await tx.zkVaultBlob.create({
        data: {
          accountId,
          ciphertextB64: input.ciphertextB64,
          ivB64: input.ivB64,
          version: input.clientVersion ?? 1,
        },
      });
      await tx.zkVaultBlobHistory.create({
        data: {
          blobId: blob.id,
          version: blob.version,
          ciphertextB64: blob.ciphertextB64,
          ivB64: blob.ivB64,
        },
      });
      return blob;
    });
    await this.redis?.del(`vault:blobs:${accountId}`);
    return created;
  }

  async updateBlob(accountId: string, blobId: string, input: ZkVaultBlobInput) {
    const existing = await this.prisma.zkVaultBlob.findFirst({ where: { id: blobId, accountId } });
    if (!existing) throw new NotFoundException('Vault item not found');

    if (input.clientVersion < existing.version) {
      throw new ConflictException({
        code: 'VERSION_CONFLICT',
        message: `Server has newer version ${existing.version}`,
        serverVersion: existing.version,
      });
    }

    const nextVersion = Math.max(existing.version + 1, input.clientVersion);
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.zkVaultBlob.update({
        where: { id: blobId },
        data: {
          ciphertextB64: input.ciphertextB64,
          ivB64: input.ivB64,
          version: nextVersion,
        },
      });
      await tx.zkVaultBlobHistory.create({
        data: {
          blobId,
          version: nextVersion,
          ciphertextB64: input.ciphertextB64,
          ivB64: input.ivB64,
        },
      });
      return row;
    });
    await this.redis?.del(`vault:blobs:${accountId}`);
    return updated;
  }

  async deleteBlob(accountId: string, blobId: string) {
    const existing = await this.prisma.zkVaultBlob.findFirst({ where: { id: blobId, accountId } });
    if (!existing) throw new NotFoundException('Vault item not found');
    await this.prisma.zkVaultBlob.delete({ where: { id: blobId } });
    await this.redis?.del(`vault:blobs:${accountId}`);
    return { ok: true };
  }

  async recordTelemetry(input: ZkVaultTelemetryInput, ip = 'unknown') {
    await this.enforceRateLimit(`tel:${ip}`, 60, 5 * 60 * 1000);
    return this.prisma.zkVaultTelemetry.create({
      data: {
        storageMode: input.storageMode,
        event: input.event,
        platform: input.platform,
      },
    });
  }

  /**
   * Stateless privacy-preserving k-anonymity proxy with 24-hour Redis caching:
   * forwards ONLY the 5-char SHA-1 prefix and caches matching suffixes for <5ms repeat checks.
   */
  async fetchBreachRange(prefix5: string, ip = 'unknown'): Promise<string> {
    await this.enforceRateLimit(`breach:${ip}`, 120, 60 * 1000);
    if (!/^[0-9A-Fa-f]{5}$/.test(prefix5)) {
      throw new BadRequestException('prefix5 must be exactly 5 hex characters');
    }
    const upper = prefix5.toUpperCase();
    const cacheKey = `vault:hibp:${upper}`;
    const cached = await this.redis?.get(cacheKey);
    if (cached) return cached;

    const res = await fetch(`https://api.pwnedpasswords.com/range/${upper}`, {
      headers: {
        'Add-Padding': 'true',
        'User-Agent': 'WSS-Zero-Knowledge-Vault/1.0',
      },
    });
    if (!res.ok) {
      throw new HttpException('Breach lookup unavailable', HttpStatus.BAD_GATEWAY);
    }
    const body = await res.text();
    await this.redis?.set(cacheKey, body, 86400);
    return body;
  }

  /**
   * Ephemeral in-memory image OCR for login screenshots/photos.
   * Nothing is written to disk, DB, or logs.
   */
  async scanCredentialImage(input: ZkVaultScanImageInput, ip = 'unknown') {
    await this.enforceRateLimit(`ocr:${ip}`, 15, 5 * 60 * 1000);
    const cleaned = input.imageB64.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
    const buffer = Buffer.from(cleaned, 'base64');
    if (buffer.byteLength === 0 || buffer.byteLength > 4_500_000) {
      throw new BadRequestException('Image must be non-empty and under 4.5MB');
    }
    return extractCredentialFromImageBuffer(buffer);
  }

  getConfiguredAdminEmail(): string {
    return (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  }

  async submitSuggestion(input: ZkVaultSuggestionInput, ip = 'unknown') {
    await this.enforceRateLimit(`sugg:${ip}`, 15, 15 * 60 * 1000);
    return this.prisma.zkVaultSuggestion.create({
      data: {
        email: input.email?.toLowerCase(),
        storageMode: input.storageMode,
        message: input.message,
        platform: input.platform,
      },
    });
  }

  async getAdminStats(accountId: string) {
    const adminEmail = this.getConfiguredAdminEmail();
    if (!adminEmail) {
      throw new ForbiddenException('Admin access is not configured');
    }
    const caller = await this.prisma.zkVaultAccount.findUnique({
      where: { id: accountId },
      select: { email: true },
    });
    if (!caller || caller.email.toLowerCase() !== adminEmail) {
      throw new ForbiddenException('Admin access restricted');
    }

    const [accounts, totalEncryptedBlobs, telemetryGroups, suggestions] = await Promise.all([
      this.prisma.zkVaultAccount.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          displayName: true,
          preferredMode: true,
          lastLoginAt: true,
          createdAt: true,
          _count: { select: { blobs: true } },
        },
      }),
      this.prisma.zkVaultBlob.count(),
      this.prisma.zkVaultTelemetry.groupBy({
        by: ['storageMode', 'event'],
        _count: { _all: true },
      }),
      this.prisma.zkVaultSuggestion.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);

    const cloudAccounts = accounts.filter((a) => a.preferredMode === 'CLOUD_SYNC').length;
    const localAccounts = accounts.length - cloudAccounts;

    return {
      summary: {
        totalAccounts: accounts.length,
        cloudAccounts,
        localAccounts,
        totalEncryptedBlobs,
      },
      telemetry: telemetryGroups.map((g) => ({
        storageMode: g.storageMode,
        event: g.event,
        count: g._count._all,
      })),
      accounts: accounts.map((a) => ({
        email: a.email,
        displayName: a.displayName,
        preferredMode: a.preferredMode,
        lastLoginAt: a.lastLoginAt,
        blobCount: a._count.blobs,
      })),
      suggestions,
    };
  }
}
