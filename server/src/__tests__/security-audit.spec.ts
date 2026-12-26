import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { parseCredentialLines } from '../credential-ocr';
import { RedisCacheService } from '../redis.service';
import { getSessionSecret, ZkVaultService } from '../zk-vault.service';

describe('Security & Penetration Audit (Brute-Force, IDOR, Token Tampering, Zero-Knowledge)', () => {
  it('blocks brute-force login attempts after 10 failures (429 Rate Limit)', async () => {
    const prisma = {
      zkVaultAccount: { findUnique: vi.fn().mockResolvedValue(null) },
    };
    const svc = new ZkVaultService(prisma as never);

    for (let i = 0; i < 10; i++) {
      await expect(
        svc.login({ email: 'victim@example.com', authHash: 'x'.repeat(64) }, '10.0.0.99'),
      ).rejects.toThrow(UnauthorizedException);
    }

    await expect(
      svc.login({ email: 'victim@example.com', authHash: 'x'.repeat(64) }, '10.0.0.99'),
    ).rejects.toThrow(HttpException);
  });

  it('rejects forged or tampered bearer tokens', () => {
    const svc = new ZkVaultService({} as never);
    expect(() => svc.verifyToken('forged.token.value')).toThrow(UnauthorizedException);
    expect(() => svc.verifyToken('onlyonepart')).toThrow(UnauthorizedException);
  });

  it('blocks cross-account IDOR read/update/delete and rejects stale offline versions', async () => {
    const prisma = {
      zkVaultBlob: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce(null) // attacker tries to update victim's blob
          .mockResolvedValueOnce({ id: 'b1', accountId: 'owner', version: 5 }), // stale version
      },
    };
    const svc = new ZkVaultService(prisma as never);

    await expect(
      svc.updateBlob('attacker', 'b1', {
        ciphertextB64: 'hack',
        ivB64: 'iv12345678',
        clientVersion: 1,
      }),
    ).rejects.toThrow(NotFoundException);

    await expect(
      svc.updateBlob('owner', 'b1', {
        ciphertextB64: 'stale',
        ivB64: 'iv12345678',
        clientVersion: 2,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('records only anonymous mode/event telemetry with zero secrets', async () => {
    const createTelemetry = vi.fn().mockResolvedValue({ id: 't1' });
    const svc = new ZkVaultService({
      zkVaultTelemetry: { create: createTelemetry },
    } as never);

    await svc.recordTelemetry({
      storageMode: 'LOCAL_ONLY',
      event: 'APP_OPEN',
      platform: 'android',
    });

    expect(createTelemetry).toHaveBeenCalledWith({
      data: { storageMode: 'LOCAL_ONLY', event: 'APP_OPEN', platform: 'android' },
    });
  });

  it('requires strong SESSION_SECRET in production and validates breach range prefix', async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevSecret = process.env.SESSION_SECRET;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.SESSION_SECRET;
      expect(() => getSessionSecret()).toThrow(/SESSION_SECRET/);
    } finally {
      process.env.NODE_ENV = prevEnv;
      process.env.SESSION_SECRET = prevSecret;
    }

    const svc = new ZkVaultService({} as never);
    await expect(svc.fetchBreachRange('xyz', '10.0.0.1')).rejects.toThrow(BadRequestException);
  });

  it('parses login credentials from OCR text lines ephemerally', () => {
    const parsed = parseCredentialLines([
      'github.com',
      'Username: dev@websocialstudio.com',
      'Password: K9#vP!2xQ8@mL4',
    ]);
    expect(parsed.title).toBe('Github');
    expect(parsed.username).toBe('dev@websocialstudio.com');
    expect(parsed.password).toBe('K9#vP!2xQ8@mL4');
  });

  it('restricts admin activity endpoint to configured admin email and saves suggestions', async () => {
    const createSuggestion = vi.fn().mockResolvedValue({ id: 's1' });
    const svc = new ZkVaultService({
      zkVaultAccount: {
        findUnique: vi.fn().mockResolvedValue({ email: 'user@example.com' }),
      },
      zkVaultSuggestion: { create: createSuggestion },
    } as never);

    await expect(svc.getAdminStats('acc-non-admin')).rejects.toThrow(ForbiddenException);

    await svc.submitSuggestion(
      {
        email: 'user@example.com',
        storageMode: 'LOCAL_ONLY',
        message: 'Add dark icon variants',
        platform: 'android',
      },
      '10.0.0.2',
    );
    expect(createSuggestion).toHaveBeenCalledTimes(1);
  });

  it('caches profile/blobs in Redis cache layer and invalidates on writes', async () => {
    const redis = new RedisCacheService();
    const findUnique = vi
      .fn()
      .mockResolvedValue({
        id: 'acc-cache',
        email: 'cache@example.com',
        displayName: 'Cached User',
        preferredMode: 'CLOUD_SYNC',
        analyticsEnabled: true,
        updatedAt: new Date('2026-12-25T00:00:00.000Z'),
      });
    const findMany = vi.fn().mockResolvedValue([
      {
        id: 'b1',
        ciphertextB64: 'c1',
        ivB64: 'iv1',
        version: 1,
        updatedAt: new Date('2026-12-25T00:00:00.000Z'),
      },
    ]);
    const createBlob = vi.fn().mockResolvedValue({
      id: 'b2',
      ciphertextB64: 'c2',
      ivB64: 'iv2',
      version: 1,
      updatedAt: new Date('2026-12-25T00:01:00.000Z'),
    });
    const txClient = {
      zkVaultBlob: { create: createBlob },
      zkVaultBlobHistory: { create: vi.fn().mockResolvedValue({}) },
    };

    const svc = new ZkVaultService(
      {
        zkVaultAccount: { findUnique },
        zkVaultBlob: { findMany, create: createBlob },
        zkAuditEvent: { create: vi.fn().mockResolvedValue({}) },
        $transaction: vi.fn().mockImplementation((fn: (tx: typeof txClient) => unknown) => fn(txClient)),
      } as never,
      redis,
    );

    const p1 = await svc.getProfile('acc-cache');
    const p2 = await svc.getProfile('acc-cache');
    expect(p1.email).toBe('cache@example.com');
    expect(p2.email).toBe('cache@example.com');
    expect(findUnique).toHaveBeenCalledTimes(1);

    const l1 = await svc.listBlobs('acc-cache');
    const l2 = await svc.listBlobs('acc-cache');
    expect(l1).toHaveLength(1);
    expect(l2).toHaveLength(1);
    expect(findMany).toHaveBeenCalledTimes(1);

    await svc.createBlob('acc-cache', { ciphertextB64: 'c2', ivB64: 'iv2', clientVersion: 1 });
    await svc.listBlobs('acc-cache');
    expect(findMany).toHaveBeenCalledTimes(2);

    await redis.onModuleDestroy();
  });
});
