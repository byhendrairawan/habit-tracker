// Pembaruan otomatis Windows & Linux: unduh rilis GitHub di latar belakang, pasang, lalu buka lagi.
//
// Mode 'auto'   : pemasang per pengguna (Windows) dan AppImage. Dipasang tanpa pertanyaan saat jendela
//                 tersembunyi atau komputer tidak dipakai, atau saat aplikasi ditutup.
// Mode 'manual' : paket .deb dan Windows "untuk semua pengguna". Sistem meminta sandi/izin admin,
//                 jadi pemasangan menunggu tombol di aplikasi.
const { app, powerMonitor } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const CHECK_EVERY = 20_000;
const IDLE_SECONDS = 5 * 60;
const MAX_ATTEMPTS = 2;

function installMode() {
  if (process.platform === 'linux') return process.env.APPIMAGE ? 'auto' : 'manual';
  // Folder pemasangan yang tidak bisa ditulis berarti butuh izin admin (UAC).
  const probe = path.join(path.dirname(process.execPath), `.tulis-${process.pid}`);
  try {
    fs.writeFileSync(probe, '');
    fs.rmSync(probe, { force: true });
    return 'auto';
  } catch {
    return 'manual';
  }
}

/**
 * @param {{ getWindow: () => Electron.BrowserWindow | null, readPrefs: () => any, writePrefs: (p: any) => void,
 *           beforeQuit: () => void, onState: (s: any) => void }} host
 */
function createUpdater(host) {
  const supported = app.isPackaged && ['win32', 'linux'].includes(process.platform);
  let state = { supported, mode: 'manual', status: 'idle' };
  const set = (patch) => {
    state = { ...state, ...patch };
    host.onState(state);
  };
  if (!supported) return { get: () => state, check: () => state, install: () => false, setAuto() {} };

  const { autoUpdater } = require('electron-updater');
  const mode = installMode();
  state.mode = mode;
  let auto = true;
  let timer = null;
  let installing = false;
  let movedTo = null;

  autoUpdater.logger = null;
  autoUpdater.autoDownload = true;
  autoUpdater.allowPrerelease = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.autoInstallOnAppQuit = mode === 'auto';
  autoUpdater.on('update-available', (i) => set({ status: 'downloading', version: i.version, progress: 0 }));
  autoUpdater.on('update-not-available', () => set({ status: 'current' }));
  autoUpdater.on('download-progress', (p) => {
    const progress = Math.floor(p.percent);
    if (progress !== state.progress) set({ status: 'downloading', progress });
  });
  autoUpdater.on('update-downloaded', (i) => {
    set({ status: 'ready', version: i.version, progress: 100 });
    watch();
  });
  autoUpdater.on('error', (e) => {
    installing = false;
    // Berkas yang sudah terunduh tetap bisa dipasang walau pemeriksaan berikutnya gagal.
    if (state.status !== 'ready') set({ status: 'error', message: shortError(e) });
  });
  // AppImage yang namanya memuat versi berganti nama saat diperbarui.
  autoUpdater.on('appimage-filename-updated', (p) => { movedTo = p; });

  /** Versi yang sudah dicoba berkali-kali tanpa hasil tidak dipasang otomatis lagi (mencegah buka-tutup terus). */
  const attempts = () => {
    const a = host.readPrefs().updateAttempt;
    return a && a.version === state.version ? a.count : 0;
  };

  async function canRestart() {
    if (!auto || mode !== 'auto' || state.status !== 'ready' || installing || attempts() >= MAX_ATTEMPTS) return false;
    const win = host.getWindow();
    if (!win || win.isDestroyed()) return true;
    const away = !win.isVisible() || win.isMinimized() || powerMonitor.getSystemIdleTime() >= IDLE_SECONDS;
    if (!away) return false;
    // Jangan memutus formulir, timer fokus, atau pengingat yang segera berbunyi (habitBusy di platform.ts).
    const busy = await win.webContents.executeJavaScript('!!(window.habitBusy && window.habitBusy())').catch(() => true);
    return !busy;
  }

  function watch() {
    if (timer) return;
    timer = setInterval(() => {
      void canRestart().then((ok) => ok && install(false));
    }, CHECK_EVERY);
  }

  function install(byUser) {
    if (state.status !== 'ready' || installing) return false;
    installing = true;
    const win = host.getWindow();
    const reopen = byUser ? 'focus' : !win || !win.isVisible() ? 'hidden' : win.isMinimized() ? 'minimized' : 'inactive';
    host.writePrefs({ ...host.readPrefs(), reopen, updateAttempt: { version: state.version, count: attempts() + 1 } });
    set({ status: 'installing' });
    if (process.env.APPIMAGE && process.platform === 'linux') {
      // Ganti berkas dulu; versi baru dibuka setelah proses ini benar-benar selesai agar data tidak dipakai dua proses.
      if (!autoUpdater.install(true, false)) return fail();
      spawn('/bin/sh', ['-c', 'while kill -0 "$1" 2>/dev/null; do sleep 0.2; done; unset APPIMAGE APPDIR ARGV0 OWD LD_LIBRARY_PATH; exec "$2"', 'sh', String(process.pid), movedTo || process.env.APPIMAGE], { detached: true, stdio: 'ignore' }).unref();
      host.beforeQuit();
      app.quit();
      return true;
    }
    host.beforeQuit();
    autoUpdater.quitAndInstall(true, true);
    return true;
  }
  function fail() {
    installing = false;
    set({ status: 'error', message: 'Pembaruan tidak bisa dipasang' });
    return false;
  }

  return {
    get: () => state,
    setAuto(on) {
      auto = !!on;
      autoUpdater.autoInstallOnAppQuit = auto && mode === 'auto';
    },
    check() {
      if (['checking', 'downloading', 'ready', 'installing'].includes(state.status)) return state;
      set({ status: 'checking' });
      autoUpdater.checkForUpdates().then((r) => r?.downloadPromise).catch(() => undefined); // galat ditangani di event 'error'
      return state;
    },
    install: () => install(true),
  };
}

function shortError(e) {
  const m = String((e && e.message) || e);
  if (/ERR_INTERNET|ERR_NETWORK|ENOTFOUND|ETIMEDOUT|ECONN|ERR_NAME|ERR_CONNECTION/.test(m)) return 'Tidak ada koneksi internet';
  if (/404|latest.*\.yml/.test(m)) return 'Berkas pembaruan belum tersedia';
  return m.split('\n')[0].slice(0, 120);
}

module.exports = { createUpdater };
