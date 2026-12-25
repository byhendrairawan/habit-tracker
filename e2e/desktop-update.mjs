// Uji pembaruan otomatis desktop dengan paket sungguhan (AppImage di Linux, pemasang NSIS di Windows).
//   node e2e/desktop-update.mjs build   → membangun versi ini + versi 99.0.0 yang disajikan dari localhost
//   node e2e/desktop-update.mjs run     → memasang versi ini, menjalankannya, menunggu ia memperbarui diri dan terbuka lagi
// Windows, opsional: OLD_SETUP=<pemasang versi lama> menguji pemasangan manual di atas aplikasi yang sedang berjalan.
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, readlinkSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { extractFile } from '@electron/asar';

const PORT = 8799;
const NEXT = '99.0.0';
const win = process.platform === 'win32';
const root = path.resolve(import.meta.dirname, '..');
const desktop = path.join(root, 'apps/desktop');
const { version: CURRENT } = JSON.parse(readFileSync(path.join(desktop, 'package.json'), 'utf8'));
const out = (v) => path.join(desktop, 'release', `uji-${v}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, ms, fn) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(1000)) if (await fn()) return console.log(`ok  ${what}`);
  throw new Error(`Gagal: ${what} (menunggu ${ms / 1000} detik)`);
};
const ps = (cmd) => execFileSync('powershell', ['-NoProfile', '-Command', cmd], { encoding: 'utf8' }).trim();

function build() {
  execFileSync(process.execPath, ['scripts/copy-web.cjs'], { cwd: desktop, stdio: 'inherit' });
  const cli = path.join(root, 'node_modules/electron-builder/cli.js');
  const { build: config } = JSON.parse(readFileSync(path.join(desktop, 'package.json'), 'utf8'));
  for (const v of [CURRENT, NEXT]) {
    const file = path.join(tmpdir(), `habit-uji-${v}.json`);
    writeFileSync(file, JSON.stringify({
      ...config, compression: 'store', extraMetadata: { version: v }, directories: { output: out(v) },
      publish: { provider: 'generic', url: `http://127.0.0.1:${PORT}` },
    }));
    execFileSync(process.execPath, [cli, ...(win ? ['--win', 'nsis'] : ['--linux', 'AppImage']), '--publish', 'never', '--config', file], { cwd: desktop, stdio: 'inherit' });
  }
}

function serve() {
  const hits = [];
  const server = createServer((req, res) => {
    const name = path.basename(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    const file = path.join(out(NEXT), name);
    hits.push(name);
    if (!existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-length': statSync(file).size });
    createReadStream(file).pipe(res);
  }).listen(PORT, '127.0.0.1');
  return { server, hits };
}
const start = (exe, args = [], env = {}) => spawn(exe, args, { detached: true, stdio: 'ignore', env: { ...process.env, ...env } }).unref();

async function linux() {
  const dir = path.join(tmpdir(), 'uji-pembaruan');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir);
  const pick = (d) => readdirSync(d).find((f) => f.endsWith('.AppImage'));
  const old = path.join(dir, pick(out(CURRENT)));
  copyFileSync(path.join(out(CURRENT), pick(out(CURRENT))), old);
  chmodSync(old, 0o755);
  const next = path.join(dir, pick(out(NEXT)));
  // Versi dibaca dari paket milik proses yang berjalan, bukan dari nama berkas.
  const versions = () => {
    const found = new Set();
    for (const p of readdirSync('/proc').filter((x) => /^\d+$/.test(x))) {
      try {
        const exe = readlinkSync(`/proc/${p}/exe`);
        if (path.basename(exe) === 'habit-tracker') found.add(JSON.parse(extractFile(path.join(path.dirname(exe), 'resources/app.asar'), 'package.json')).version);
      } catch { /* proses lain atau sudah selesai */ }
    }
    return [...found].join();
  };
  // "Jalankan saat komputer menyala" harus ikut menunjuk ke nama berkas baru.
  const home = path.join(dir, 'home');
  const autostart = path.join(home, '.config/autostart/habit-tracker.desktop');
  mkdirSync(path.dirname(autostart), { recursive: true });
  writeFileSync(autostart, `[Desktop Entry]\nExec="${old}" --hidden\n`);

  start(old, ['--hidden'], { APPIMAGE_EXTRACT_AND_RUN: '1', HOME: home, XDG_CONFIG_HOME: path.join(home, '.config') });
  await until(`versi ${CURRENT} berjalan`, 60_000, () => versions() === CURRENT);
  await until(`berkas diganti ke versi ${NEXT}`, 180_000, () => existsSync(next) && !existsSync(old));
  await until(`versi ${NEXT} terbuka lagi sendiri, versi lama sudah selesai`, 60_000, () => versions() === NEXT);
  await until('jalan otomatis menunjuk ke berkas baru', 20_000, () => readFileSync(autostart, 'utf8').includes(`"${next}"`));
  await sleep(3000);
  if (versions() !== NEXT) throw new Error('Versi baru langsung tertutup');
}

async function windows() {
  // Folder pemasangan dibaca dari daftar aplikasi Windows, sama seperti yang dilihat pengguna.
  const find = () => ps(`Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' -ErrorAction SilentlyContinue | ? { $_.DisplayName -match '^(Habitku|Habit Tracker)' } | % { ($_.DisplayIcon -split ',')[0] } | Select-Object -First 1`);
  let exe = '';
  const installed = () => {
    exe = find() || exe;
    return exe && existsSync(exe) ? ps(`(Get-Item '${exe}').VersionInfo.ProductVersion`) : '';
  };
  const running = () => ps(`(Get-Process habit-tracker -ErrorAction SilentlyContinue | Measure-Object).Count`) !== '0';
  const setup = path.join(out(CURRENT), `HabitTracker-Setup-${CURRENT}.exe`);
  if (process.env.OLD_SETUP) {
    execFileSync(process.env.OLD_SETUP, ['/S', '/currentuser']);
    await until('versi lama terpasang', 60_000, () => installed() && !installed().startsWith(CURRENT));
    console.log(`    ${installed()} di ${exe}`);
    start(exe);
    await until('versi lama berjalan', 60_000, running);
    await sleep(5000);
    execFileSync('python', [path.join(root, 'e2e/windows-setup.py'), setup], { stdio: 'inherit' });
  } else execFileSync(setup, ['/S', '/currentuser']);
  await until(`versi ${CURRENT} terpasang`, 60_000, () => installed().startsWith(CURRENT));
  ps('Stop-Process -Name habit-tracker -Force -ErrorAction SilentlyContinue; exit 0');
  await sleep(2000);
  start(exe, ['--hidden']);
  await until(`versi ${CURRENT} berjalan`, 60_000, running);

  // `--quit` (dipakai pemasang) menutup aplikasi dengan rapi.
  await sleep(4000);
  start(exe, ['--quit']);
  await until('--quit menutup aplikasi', 20_000, () => !running());
  start(exe, ['--hidden']);

  await until(`versi ${NEXT} terpasang sendiri`, 240_000, () => installed().startsWith(NEXT));
  await until(`versi ${NEXT} terbuka lagi sendiri`, 90_000, running);
  await sleep(5000);
  if (!running()) throw new Error('Versi baru langsung tertutup');
}

if (process.argv[2] === 'build') build();
else {
  // Di Windows uji ini memasang dan menutup aplikasi sungguhan, jadi hanya untuk mesin CI. Linux memakai profil sementara.
  if (win && !process.env.CI) throw new Error('Hanya untuk CI: uji ini mengganti Habitku yang terpasang');
  const { server, hits } = serve();
  try {
    await (win ? windows() : linux());
    console.log('Pembaruan otomatis berhasil');
  } catch (e) {
    console.error(e.message, '\nPermintaan ke server:', hits);
    process.exitCode = 1;
  }
  server.close();
  server.closeAllConnections();
  if (win) ps('Stop-Process -Name habit-tracker -Force -ErrorAction SilentlyContinue; exit 0');
  else try { execFileSync('pkill', ['-f', 'appimage_extracted.*/habit-tracker']); } catch { /* tidak ada */ }
  process.exit();
}
