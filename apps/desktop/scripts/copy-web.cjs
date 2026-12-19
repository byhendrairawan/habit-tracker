// Salin hasil build web (apps/client/dist) ke apps/desktop/web untuk dipaketkan.
const { cpSync, existsSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const src = join(__dirname, '..', '..', 'client', 'dist');
const dst = join(__dirname, '..', 'web');
if (!existsSync(join(src, 'index.html'))) {
  console.error('Build web belum ada. Jalankan: npm run build -w @habit/client');
  process.exit(1);
}
rmSync(dst, { recursive: true, force: true });
cpSync(src, dst, { recursive: true });
console.log('web ->', dst);
