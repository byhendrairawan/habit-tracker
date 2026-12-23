// Menyiapkan isi cabang `paket` di repo publik habit-tracker-unduhan.
//   node deploy/unduhan/kemas.mjs <folder-tujuan> [HabitTracker.apk]
// Hanya berisi hal yang memang ikut di dalam pemasang (web hasil build tanpa peta sumber, pembungkus Electron)
// dan skrip ujinya. Kode sumber React, server, core, dan Android tidak pernah disalin.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const [out, apk] = process.argv.slice(2);
if (!out) throw new Error('Folder tujuan wajib diisi');
const { version } = JSON.parse(readFileSync(path.join(root, 'apps/desktop/package.json'), 'utf8'));

execFileSync('npm', ['run', 'build', '-w', '@habit/client'], {
  cwd: root, stdio: 'inherit', shell: process.platform === 'win32',
  env: { ...process.env, VITE_DEFAULT_SERVER: process.env.VITE_DEFAULT_SERVER || 'https://habit-tracker-sync.vercel.app' },
});
for (const n of existsSync(out) ? readdirSync(out) : []) if (n !== '.git') rmSync(path.join(out, n), { recursive: true });
const copy = (p) => cpSync(path.join(root, p), path.join(out, p), { recursive: true, filter: (f) => !f.endsWith('.map') });
mkdirSync(out, { recursive: true });
for (const f of ['main.cjs', 'updater.cjs', 'preload.cjs', 'package.json', 'build', 'tray', 'scripts']) copy(`apps/desktop/${f}`);
for (const f of ['apps/client/dist', 'e2e/desktop-update.mjs', 'e2e/windows-setup.py']) copy(f);
writeFileSync(path.join(out, 'package.json'), `${JSON.stringify({ name: 'habit-tracker', private: true, version, workspaces: ['apps/desktop'] }, null, 2)}\n`);
writeFileSync(path.join(out, '.gitignore'), 'node_modules/\nrelease/\napps/desktop/web/\n');
execFileSync('npm', ['install', '--package-lock-only', '--no-audit', '--no-fund'], { cwd: out, stdio: 'inherit', shell: process.platform === 'win32' });
if (apk) cpSync(apk, path.join(out, 'HabitTracker.apk'));

const maps = readdirSync(path.join(out, 'apps'), { recursive: true }).filter((f) => f.endsWith('.map'));
if (maps.length) throw new Error(`Peta sumber ikut tersalin: ${maps}`);
console.log(`Paket ${version} siap di ${out}`);
