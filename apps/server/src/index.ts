import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { buildApp } from './app';
import { releaseFromEnv } from './env';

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
// DATABASE_URL (postgres://...) dipakai bila ada; selain itu file SQLite di DB_PATH.
const pgUrl = env.DATABASE_URL;
const dbPath = pgUrl || resolve(env.DB_PATH ?? './data/habits.db');
if (!pgUrl) mkdirSync(dirname(dbPath), { recursive: true });

const app = await buildApp({ dbPath, jwtSecret: secret, staticDir: env.STATIC_DIR ? resolve(env.STATIC_DIR) : undefined, logger: true, release: releaseFromEnv(), clientIpHeader: env.CLIENT_IP_HEADER?.toLowerCase() || undefined });
const port = Number(env.PORT ?? 8787);
await app.listen({ port, host: env.HOST ?? '0.0.0.0' });

for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => void app.close().then(() => process.exit(0)));
