try {
  process.loadEnvFile?.();
} catch {
  // Ignore if .env is not present (e.g., env vars injected by container/host)
}
import { createVaultApp } from './app.factory';

async function bootstrap() {
  const app = await createVaultApp();
  await app.listen(Number(process.env.API_PORT ?? 4100), '0.0.0.0');
}

bootstrap();
