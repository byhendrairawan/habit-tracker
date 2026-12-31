// Proses utama Electron: jendela aplikasi untuk Windows & Linux, ikon di system tray,
// notifikasi native, dan opsi berjalan otomatis saat komputer menyala.
const { app, BrowserWindow, Menu, Notification, Tray, ipcMain, nativeImage, screen, session, shell } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createUpdater } = require('./updater.cjs');

// Data tetap di folder lama dari sebelum aplikasi berganti nama menjadi Habitku. Harus sebelum kunci satu-instansi,
// karena kunci itu (dan semua data pengguna) berada di folder ini.
app.setPath('userData', path.join(app.getPath('appData'), 'Habit Tracker'));

// `--quit` dipakai pemasang Windows: minta aplikasi yang sedang berjalan menyimpan data lalu keluar.
const primary = app.requestSingleInstanceLock();
if (!primary || process.argv.includes('--quit')) app.exit(0);

const ICON = path.join(__dirname, 'build', 'icon.png');
let startHidden = process.argv.includes('--hidden');
let updater = null;
let win;
let tray = null;
let quitting = false;
let trayHinted = false;
let trayState = { title: 'Habitku', items: [] };
// Teks bawaan; aplikasi mengirim versi sesuai bahasa yang dipilih lewat setTray.
const T = {
  open: 'Buka Habitku', autostart: 'Jalankan saat komputer menyala', quit: 'Keluar', none: 'Tidak ada kebiasaan tersisa hari ini',
  keep: 'Habitku tetap berjalan', keepBody: 'Pengingat tetap aktif. Buka atau keluar lewat ikon di system tray.', install: 'Pasang pembaruan',
  app: 'Aplikasi', reload: 'Muat ulang', full: 'Layar penuh', view: 'Tampilan', zoomIn: 'Perbesar', zoomOut: 'Perkecil', zoomReset: 'Ukuran normal',
  cut: 'Potong', copy: 'Salin', paste: 'Tempel', selectAll: 'Pilih semua', help: 'Bantuan', shortcuts: 'Pintasan keyboard',
};
// Latar jendela sebelum halaman tergambar; diganti warna tema terakhir (lihat 'theme') agar tema gelap tidak berkedip terang.
const BG = '#faf5ea';
const HEX = /^#[0-9a-f]{6}$/i;
const notes = new Set(); // simpan referensi agar notifikasi tidak dibersihkan GC sebelum diklik

/* ---------- Preferensi kecil di userData ---------- */
const prefsFile = () => path.join(app.getPath('userData'), 'desktop-prefs.json');
function readPrefs() {
  try {
    return { tray: true, ...JSON.parse(fs.readFileSync(prefsFile(), 'utf8')) };
  } catch {
    return { tray: true };
  }
}
function writePrefs(p) {
  try {
    fs.mkdirSync(path.dirname(prefsFile()), { recursive: true });
    fs.writeFileSync(prefsFile(), JSON.stringify(p));
  } catch {
    /* abaikan: preferensi tidak penting */
  }
}

/* ---------- Jalan otomatis saat login ---------- */
const linuxAutostartFile = () => path.join(os.homedir(), '.config', 'autostart', 'habit-tracker.desktop');
function getAutostart() {
  if (process.platform === 'linux') return fs.existsSync(linuxAutostartFile());
  // Windows mencocokkan argumennya juga: tanpa ini jawabannya selalu "tidak aktif".
  return app.getLoginItemSettings({ args: ['--hidden'] }).openAtLogin;
}
function setAutostart(on) {
  if (process.platform === 'linux') {
    const file = linuxAutostartFile();
    if (!on) return fs.rmSync(file, { force: true });
    // AppImage: jalankan file .AppImage-nya; paket .deb: jalankan executable terpasang.
    const exec = process.env.APPIMAGE || process.execPath;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      ['[Desktop Entry]', 'Type=Application', 'Name=Habitku', `Exec="${exec}" --hidden`, 'X-GNOME-Autostart-enabled=true', 'Terminal=false', ''].join('\n'),
    );
    return;
  }
  app.setLoginItemSettings({ openAtLogin: on, args: ['--hidden'] });
}

function show() {
  if (!win) return createWindow(true);
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/** Ukuran dan letak jendela terakhir; letaknya dipakai hanya bila judulnya masih terjangkau di salah satu layar. */
function savedBounds() {
  const w = readPrefs().window;
  if (!w || ![w.x, w.y, w.width, w.height].every(Number.isInteger)) return { width: 1280, height: 820 };
  const reachable = screen.getAllDisplays().some(({ workArea: a }) =>
    Math.min(w.x + w.width, a.x + a.width) - Math.max(w.x, a.x) >= 120 && w.y >= a.y - 10 && w.y < a.y + a.height - 60);
  return { width: Math.max(380, w.width), height: Math.max(560, w.height), ...(reachable && { x: w.x, y: w.y }) };
}
function saveBounds() {
  if (win && !win.isDestroyed()) writePrefs({ ...readPrefs(), window: { ...win.getNormalBounds(), maximized: win.isMaximized() } });
}

/* ---------- Ukuran tampilan (Ctrl + / Ctrl - / Ctrl 0, juga Ctrl + roda tetikus), diingat antar-sesi ---------- */
const ZOOM_MIN = -3;
const ZOOM_MAX = 4;
function setZoom(level) {
  if (!win || win.isDestroyed()) return;
  const z = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, Math.round(level * 2) / 2));
  win.webContents.setZoomLevel(z);
  writePrefs({ ...readPrefs(), zoom: z });
}
const zoomBy = (d) => win && !win.isDestroyed() && setZoom(win.webContents.getZoomLevel() + d);

function createWindow(forceShow = false) {
  const prefs = readPrefs();
  const wantShow = forceShow || !startHidden;
  win = new BrowserWindow({
    ...savedBounds(),
    minWidth: 380,
    minHeight: 560,
    // Ditampilkan setelah halaman pertama tergambar (ready-to-show), bukan jendela kosong lebih dulu.
    show: false,
    title: 'Habitku',
    backgroundColor: HEX.test(prefs.bg) ? prefs.bg : BG,
    icon: ICON,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      // Tetap jalankan timer pengingat saat jendela disembunyikan ke tray.
      backgroundThrottling: false,
    },
  });
  // maximize() ikut menampilkan jendela, jadi tunggu sampai memang ditampilkan.
  if (prefs.window?.maximized) {
    if (win.isVisible()) win.maximize();
    else win.once('show', () => win.maximize());
  }
  if (wantShow) {
    const w = win;
    const reveal = () => { if (!w.isDestroyed() && !w.isVisible()) w.show(); };
    w.once('ready-to-show', reveal);
    setTimeout(reveal, 3000); // cadangan bila halaman lambat atau gagal dimuat
  }
  win.webContents.on('did-finish-load', () => {
    const zoom = Number(readPrefs().zoom);
    if (Number.isFinite(zoom) && zoom !== 0) win?.webContents.setZoomLevel(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, zoom)));
  });
  // Ctrl+= dan tombol numerik: peran zoomIn bawaan Electron hanya mengenal Ctrl+Plus (Shift+=) di papan ketik AS.
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown' || !(input.control || input.meta) || input.alt) return;
    const d = ['=', '+', 'Add'].includes(input.key) || input.code === 'NumpadAdd' ? 0.5
      : ['-', 'Subtract'].includes(input.key) || input.code === 'NumpadSubtract' ? -0.5
      : input.key === '0' || input.code === 'Numpad0' ? 0 : null;
    if (d === null) return;
    e.preventDefault();
    if (d === 0) setZoom(0);
    else zoomBy(d);
  });
  // Ctrl + roda tetikus: satu langkah per putaran; touchpad mengirim banyak kejadian sekaligus, jadi dibatasi.
  let wheelAt = 0;
  win.webContents.on('zoom-changed', (_e, dir) => {
    const now = Date.now();
    if (now - wheelAt < 120) return;
    wheelAt = now;
    zoomBy(dir === 'in' ? 0.5 : -0.5);
  });
  // Klik kanan: menu salin/tempel di isian dan teks terpilih (Electron tidak punya menu konteks bawaan).
  win.webContents.on('context-menu', (_e, p) => {
    const f = p.editFlags || {};
    const items = p.isEditable
      ? [{ role: 'cut', label: T.cut, enabled: !!f.canCut }, { role: 'copy', label: T.copy, enabled: !!f.canCopy }, { role: 'paste', label: T.paste, enabled: !!f.canPaste },
          { type: 'separator' }, { role: 'selectAll', label: T.selectAll, enabled: !!f.canSelectAll }]
      : p.selectionText?.trim() ? [{ role: 'copy', label: T.copy }] : [];
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });
  win.loadFile(path.join(__dirname, 'web', 'index.html'));

  // Tutup jendela = sembunyikan ke tray (pengingat tetap jalan). Keluar lewat menu tray.
  win.on('close', (e) => {
    saveBounds();
    if (quitting || !tray) return;
    e.preventDefault();
    win.hide();
    if (!trayHinted) {
      trayHinted = true;
      notify({ title: T.keep, body: T.keepBody });
    }
  });
  win.on('closed', () => {
    win = null;
  });

  // Tautan eksternal dibuka di browser bawaan, bukan di jendela aplikasi.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) {
      e.preventDefault();
      if (/^https?:/.test(url)) shell.openExternal(url);
    }
  });
}

function send(action, habitId) {
  if (win && !win.isDestroyed()) win.webContents.send('habit-action', { action, habitId });
}

function notify({ title, body, habitId }) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title: String(title).slice(0, 120), body: String(body || '').slice(0, 300), icon: ICON });
  notes.add(n);
  n.on('click', () => {
    show();
    notes.delete(n);
  });
  n.on('close', () => notes.delete(n));
  n.show();
  if (habitId) setTimeout(() => notes.delete(n), 10 * 60_000);
}

/** Setelah pembaruan otomatis, kembalikan jendela seperti sebelumnya: tersembunyi, diperkecil, atau tanpa merebut fokus. */
function takeReopen() {
  const { reopen, ...rest } = readPrefs();
  if (reopen) writePrefs(rest);
  return reopen;
}

/* ---------- Tray ---------- */
function buildTrayMenu() {
  const items = trayState.items.slice(0, 12);
  return Menu.buildFromTemplate([
    { label: trayState.title, enabled: false },
    { type: 'separator' },
    ...(items.length
      ? items.map((it) => ({
          label: String(it.label).slice(0, 60),
          type: 'checkbox',
          checked: !!it.done,
          // Centang dari tray; membatalkan tetap lewat aplikasi agar tidak terhapus tanpa sengaja.
          click: () => (it.done ? show() : send('done', it.id)),
        }))
      : [{ label: T.none, enabled: false }]),
    { type: 'separator' },
    { label: T.open, click: show },
    {
      label: T.autostart,
      type: 'checkbox',
      checked: getAutostart(),
      click: (mi) => {
        setAutostart(mi.checked);
        updateTray();
      },
    },
    { type: 'separator' },
    ...(updater?.get().status === 'ready' ? [{ label: `${T.install} (${updater.get().version})`, click: () => updater.install() }] : []),
    {
      label: T.quit,
      click: () => {
        quitting = true;
        app.quit();
      },
    },
  ]);
}

function updateTray() {
  if (!tray) return;
  tray.setToolTip(trayState.title);
  tray.setContextMenu(buildTrayMenu());
}

function createTray() {
  try {
    // Ikon tray khusus ukuran kecil (+ versi @2x/@3x untuk layar HiDPI, dipilih otomatis oleh Electron).
    const trayFile = path.join(__dirname, 'tray', process.platform === 'win32' ? 'tray-win.png' : 'tray-linux.png');
    let img = nativeImage.createFromPath(trayFile);
    if (img.isEmpty()) img = nativeImage.createFromPath(ICON).resize({ width: process.platform === 'win32' ? 16 : 22 });
    tray = new Tray(img);
    tray.on('click', show);
    updateTray();
  } catch {
    tray = null; // lingkungan tanpa tray: perilaku jendela biasa
  }
}

ipcMain.on('notify', (_e, o) => o && typeof o.title === 'string' && notify(o));
/** Menu aplikasi (muncul dengan Alt). */
function setMenu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { label: T.app, submenu: [{ role: 'reload', label: T.reload }, { role: 'togglefullscreen', label: T.full }, { type: 'separator' }, { label: T.quit, accelerator: 'CmdOrCtrl+Q', click: () => { quitting = true; app.quit(); } }] },
      // Pintasannya ditangani di before-input-event (lihat createWindow); di sini hanya ditampilkan.
      { label: T.view, submenu: [
        { label: T.zoomIn, accelerator: 'CmdOrCtrl+=', registerAccelerator: false, click: () => zoomBy(0.5) },
        { label: T.zoomOut, accelerator: 'CmdOrCtrl+-', registerAccelerator: false, click: () => zoomBy(-0.5) },
        { label: T.zoomReset, accelerator: 'CmdOrCtrl+0', registerAccelerator: false, click: () => setZoom(0) },
      ] },
      { label: T.help, submenu: [{ label: T.shortcuts, accelerator: '?', registerAccelerator: false, click: () => { show(); send('shortcuts'); } }] },
    ]),
  );
}

/** Teks dari aplikasi, dalam bahasa yang dipilih. */
function setLabels(labels) {
  let changed = false;
  for (const k of Object.keys(T)) {
    const v = labels?.[k];
    if (typeof v !== 'string' || !v || v === T[k]) continue;
    T[k] = v.slice(0, 120);
    changed = true;
  }
  if (changed) setMenu();
}

ipcMain.on('tray', (_e, o) => {
  if (!o || !Array.isArray(o.items)) return;
  setLabels(o.labels);
  trayState = { title: String(o.title || 'Habitku').slice(0, 80), items: o.items };
  updateTray();
});
/** Warna latar tema aktif dari aplikasi (rgb() atau #rrggbb): dipakai jendela berikutnya sebelum halaman tergambar. */
ipcMain.on('theme', (_e, color) => {
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(String(color));
  const hex = m ? `#${m.slice(1, 4).map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('')}` : String(color);
  if (!HEX.test(hex)) return;
  if (win && !win.isDestroyed()) win.setBackgroundColor(hex);
  if (readPrefs().bg !== hex) writePrefs({ ...readPrefs(), bg: hex });
});
ipcMain.on('autostart', (_e, on) => {
  setAutostart(!!on);
  updateTray();
});
ipcMain.handle('autostart:get', () => getAutostart());

/* ---------- Cadangan otomatis: Dokumen/Habit Tracker/Cadangan (nama lama dipertahankan agar cadangan lama tetap terbaca) ---------- */
const backupDir = () => path.join(app.getPath('documents'), 'Habit Tracker', 'Cadangan');
// Hanya nama file cadangan buatan aplikasi; mencegah path traversal dari renderer.
const BACKUP_NAME = /^habit-tracker-[0-9A-Za-z_-]{1,60}\.json$/;
const backupPath = (name) => {
  if (typeof name !== 'string' || !BACKUP_NAME.test(name)) throw new Error('Nama file tidak valid');
  return path.join(backupDir(), name);
};
ipcMain.handle('backup:list', () => {
  try {
    return fs.readdirSync(backupDir())
      .filter((n) => BACKUP_NAME.test(n))
      .map((name) => {
        const st = fs.statSync(path.join(backupDir(), name));
        return { name, size: st.size, mtime: st.mtimeMs };
      });
  } catch {
    return [];
  }
});
ipcMain.handle('backup:write', (_e, name, data) => {
  if (typeof data !== 'string' || data.length > 50 * 1024 * 1024) throw new Error('Data cadangan tidak valid');
  fs.mkdirSync(backupDir(), { recursive: true });
  fs.writeFileSync(backupPath(name), data, 'utf8');
  return true;
});
ipcMain.handle('backup:read', (_e, name) => fs.readFileSync(backupPath(name), 'utf8'));
ipcMain.handle('backup:delete', (_e, name) => {
  fs.rmSync(backupPath(name), { force: true });
  return true;
});
ipcMain.handle('backup:open', () => {
  fs.mkdirSync(backupDir(), { recursive: true });
  return shell.openPath(backupDir());
});
ipcMain.handle('backup:dir', () => backupDir());

/* ---------- Pembaruan otomatis ---------- */
ipcMain.handle('update:get', () => updater?.get() ?? { supported: false });
ipcMain.handle('update:check', () => updater?.check() ?? { supported: false });
ipcMain.handle('update:install', () => updater?.install() ?? false);
ipcMain.on('update:auto', (_e, on) => updater?.setAuto(!!on));

app.on('second-instance', (_e, argv) => {
  if (argv.includes('--quit')) {
    quitting = true;
    app.quit();
    return;
  }
  show();
});
app.on('before-quit', () => {
  quitting = true;
});

app.whenReady().then(() => {
  // Pengingat, tombol Salin, dan layar yang tetap menyala selama timer; tolak sisanya.
  const ALLOWED = ['notifications', 'clipboard-sanitized-write', 'screen-wake-lock'];
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(ALLOWED.includes(permission)));
  if (process.platform === 'win32') app.setAppUserModelId('id.habittracker.desktop');
  setMenu();
  const prefs = readPrefs();
  trayHinted = !!prefs.trayHinted;
  const reopen = takeReopen();
  if (reopen) startHidden = reopen !== 'focus';
  // AppImage bisa berganti nama saat diperbarui, dan nama aplikasinya pernah berubah: tulis ulang berkas "jalankan saat komputer menyala".
  if (process.platform === 'linux' && app.isPackaged && getAutostart()) setAutostart(true);
  updater = createUpdater({
    getWindow: () => win,
    readPrefs,
    writePrefs,
    beforeQuit: () => { quitting = true; },
    onState: (s) => {
      // Pemasangan gagal: aplikasi tidak jadi keluar, jadi tombol tutup kembali menyembunyikan ke tray.
      if (s.status === 'error') quitting = false;
      if (win && !win.isDestroyed()) win.webContents.send('update-state', s);
      if (s.status === 'ready') updateTray();
    },
  });
  if (prefs.tray !== false) createTray();
  createWindow();
  if (reopen === 'minimized') win.minimize();
  else if (reopen === 'inactive') win.showInactive();
  else if (!tray && startHidden) show();
  app.on('activate', () => (win ? show() : createWindow(true)));
  app.on('before-quit', () => writePrefs({ ...readPrefs(), trayHinted }));
});

app.on('window-all-closed', () => {
  if (!tray && process.platform !== 'darwin') app.quit();
});
