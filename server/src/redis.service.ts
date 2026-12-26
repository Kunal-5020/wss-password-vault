import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';

interface MemoryEntry {
  value: string;
  expiresAt: number;
}

@Injectable()
export class RedisCacheService implements OnModuleInit, OnModuleDestroy {
  private client: Redis | null = null;
  private connected = false;
  private readonly fallback = new Map<string, MemoryEntry>();

  async onModuleInit() {
    const url = process.env.REDIS_URL?.trim();
    if (!url) {
      this.connected = false;
      return;
    }
    try {
      const redis = new Redis(url, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        connectTimeout: 1500,
        retryStrategy: (times) => (times > 3 ? null : Math.min(times * 500, 2000)),
      });

      redis.on('ready', () => {
        this.connected = true;
      });
      redis.on('end', () => {
        this.connected = false;
      });
      redis.on('error', () => {
        this.connected = false;
      });

      this.client = redis;
      await redis.connect().catch(() => undefined);
    } catch {
      this.connected = false;
    }
  }

  async onModuleDestroy() {
    if (this.client) {
      await this.client.quit().catch(() => undefined);
    }
  }

  status(): 'connected' | 'fallback' {
    return this.connected && this.client?.status === 'ready' ? 'connected' : 'fallback';
  }

  private pruneFallback() {
    if (this.fallback.size <= 5000) return;
    const now = Date.now();
    for (const [k, v] of this.fallback.entries()) {
      if (v.expiresAt <= now) this.fallback.delete(k);
    }
  }

  async get(key: string): Promise<string | null> {
    if (this.status() === 'connected' && this.client) {
      try {
        return await this.client.get(key);
      } catch {
        // Fallback silently on transient Redis error
      }
    }
    const hit = this.fallback.get(key);
    if (!hit) return null;
    if (hit.expiresAt <= Date.now()) {
      this.fallback.delete(key);
      return null;
    }
    return hit.value;
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    if (this.status() === 'connected' && this.client) {
      try {
        await this.client.set(key, value, 'EX', ttlSeconds);
        return;
      } catch {
        // Fallback below
      }
    }
    this.pruneFallback();
    this.fallback.set(key, {
      value,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    if (this.status() === 'connected' && this.client) {
      try {
        await this.client.del(...keys);
      } catch {
        // Ignore transient Redis error
      }
    }
    for (const k of keys) this.fallback.delete(k);
  }

  async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.get(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async setJson(key: string, val: unknown, ttlSeconds: number): Promise<void> {
    await this.set(key, JSON.stringify(val), ttlSeconds);
  }

  async incrWithExpiry(key: string, windowSeconds: number): Promise<number> {
    if (this.status() === 'connected' && this.client) {
      try {
        const count = await this.client.incr(key);
        if (count === 1) {
          await this.client.expire(key, windowSeconds);
        }
        return count;
      } catch {
        // Fallback below
      }
    }
    this.pruneFallback();
    const now = Date.now();
    const existing = this.fallback.get(key);
    if (!existing || existing.expiresAt <= now) {
      this.fallback.set(key, {
        value: '1',
        expiresAt: now + windowSeconds * 1000,
      });
      return 1;
    }
    const next = (Number(existing.value) || 0) + 1;
    existing.value = String(next);
    return next;
  }
}
