import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { buildApp } from './app';

const env = process.env;
const production = env.NODE_ENV === 'production';
let secret = env.JWT_SECRET;
if (!secret || secret.length < 32) {
  if (production) {
    console.error('JWT_SECRET wajib diisi (minimal 32 karakter) di mode production.');
    process.exit(1);
  }
  secret = randomBytes(32).toString('hex');
  console.warn('JWT_SECRET tidak diset: memakai secret sementara (token batal saat server restart).');
}
const dbPath = resolve(env.DB_PATH ?? './data/habits.db');
mkdirSync(dirname(dbPath), { recursive: true });

const release = {
  notes: env.RELEASE_NOTES,
  url: env.RELEASE_URL,
  downloads: { android: env.DOWNLOAD_ANDROID_URL, windows: env.DOWNLOAD_WINDOWS_URL, linux: env.DOWNLOAD_LINUX_URL } as Record<string, string | undefined>,
};
const app = await buildApp({ dbPath, jwtSecret: secret, staticDir: env.STATIC_DIR ? resolve(env.STATIC_DIR) : undefined, logger: true, release: release as never });
const port = Number(env.PORT ?? 8787);
await app.listen({ port, host: env.HOST ?? '0.0.0.0' });

for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => void app.close().then(() => process.exit(0)));
