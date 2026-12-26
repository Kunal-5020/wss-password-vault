import { Controller, Get, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import 'reflect-metadata';

try {
  process.loadEnvFile?.();
} catch {
  // Ignore if .env is not present (e.g., env vars injected by container/host)
}
import { PrismaService } from './prisma.service';
import { RedisCacheService } from './redis.service';
import { ZkVaultController } from './zk-vault.controller';
import { getSessionSecret, ZkVaultService } from './zk-vault.service';

@Controller('health')
class HealthController {
  constructor(private readonly redis: RedisCacheService) {}

  @Get()
  check() {
    return { status: 'ok', service: 'wss-vault-api', redis: this.redis.status() };
  }
}

@Module({
  controllers: [HealthController, ZkVaultController],
  providers: [PrismaService, RedisCacheService, ZkVaultService],
})
class AppModule {}

async function bootstrap() {
  // Validate required production secrets before accepting traffic
  getSessionSecret();

  const app = await NestFactory.create(AppModule);
  const http = app.getHttpAdapter().getInstance() as {
    set: (key: string, val: unknown) => void;
    use: (mw: (req: Request, res: Response, next: NextFunction) => void) => void;
  };
  http.set('trust proxy', 1);
  http.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  const isProd = process.env.NODE_ENV === 'production';
  const origins = process.env.WEB_ORIGIN
    ? process.env.WEB_ORIGIN.split(',').map((s) => s.trim())
    : isProd
      ? false
      : '*';

  app.setGlobalPrefix('api/v1');
  app.enableCors({ origin: origins, credentials: true });
  await app.listen(Number(process.env.API_PORT ?? 4100), '0.0.0.0');
}

bootstrap();
