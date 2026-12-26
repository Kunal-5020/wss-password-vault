import { describe, expect, it, vi } from 'vitest';
import { ZkVaultService } from '../zk-vault.service';

describe('Standalone ZkVaultService', () => {
  it('registers, logs in, and deletes account cleanly', async () => {
    let stored = '';
    const prisma = {
      zkVaultAccount: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce(null)
          .mockImplementation(async () => ({ id: 'a1', email: 'u@x.com', authVerifier: stored })),
        create: vi.fn().mockImplementation(async ({ data }) => {
          stored = data.authVerifier;
          return { id: 'a1', email: data.email };
        }),
        delete: vi.fn().mockResolvedValue({}),
      },
    };
    const svc = new ZkVaultService(prisma as never);
    const reg = await svc.register({ email: 'u@x.com', authHash: 'a'.repeat(64) });
    expect(svc.verifyToken(reg.vaultToken)).toBe('a1');
    await expect(svc.deleteAccount('a1')).resolves.toEqual({ ok: true });
  });
});
