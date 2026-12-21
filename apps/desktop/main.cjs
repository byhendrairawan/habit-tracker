// Proses utama Electron: jendela aplikasi untuk Windows & Linux, ikon di system tray,
// notifikasi native, dan opsi berjalan otomatis saat komputer menyala.
const { app, BrowserWindow, Menu, Notification, Tray, ipcMain, nativeImage, session, shell } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

if (!app.requestSingleInstanceLock()) app.quit();

const ICON = path.join(__dirname, 'build', 'icon.png');
const startHidden = process.argv.includes('--hidden');
let win;
let tray = null;
let quitting = false;
let trayHinted = false;
let trayState = { title: 'Habit Tracker', items: [] };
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
  return app.getLoginItemSettings().openAtLogin;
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
      ['[Desktop Entry]', 'Type=Application', 'Name=Habit Tracker', `Exec="${exec}" --hidden`, 'X-GNOME-Autostart-enabled=true', 'Terminal=false', ''].join('\n'),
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

function createWindow(forceShow = false) {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 380,
    minHeight: 560,
    show: forceShow || !startHidden,
    title: 'Habit Tracker',
    backgroundColor: '#f6f4ee',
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
  win.loadFile(path.join(__dirname, 'web', 'index.html'));

  // Tutup jendela = sembunyikan ke tray (pengingat tetap jalan). Keluar lewat menu tray.
  win.on('close', (e) => {
    if (quitting || !tray) return;
    e.preventDefault();
    win.hide();
    if (!trayHinted) {
      trayHinted = true;
      notify({ title: 'Habit Tracker tetap berjalan', body: 'Pengingat tetap aktif. Buka atau keluar lewat ikon di system tray.' });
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
      : [{ label: 'Tidak ada kebiasaan tersisa hari ini', enabled: false }]),
    { type: 'separator' },
    { label: 'Buka Habit Tracker', click: show },
    {
      label: 'Jalankan saat komputer menyala',
      type: 'checkbox',
      checked: getAutostart(),
      click: (mi) => {
        setAutostart(mi.checked);
        updateTray();
      },
    },
    { type: 'separator' },
    {
      label: 'Keluar',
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
    const img = nativeImage.createFromPath(ICON).resize({ width: process.platform === 'win32' ? 16 : 22 });
    tray = new Tray(img);
    tray.on('click', show);
    updateTray();
  } catch {
    tray = null; // lingkungan tanpa tray: perilaku jendela biasa
  }
}

ipcMain.on('notify', (_e, o) => o && typeof o.title === 'string' && notify(o));
ipcMain.on('tray', (_e, o) => {
  if (!o || !Array.isArray(o.items)) return;
  trayState = { title: String(o.title || 'Habit Tracker').slice(0, 80), items: o.items };
  updateTray();
});
ipcMain.on('autostart', (_e, on) => {
  setAutostart(!!on);
  updateTray();
});
ipcMain.handle('autostart:get', () => getAutostart());

app.on('second-instance', show);
app.on('before-quit', () => {
  quitting = true;
});

app.whenReady().then(() => {
  // Hanya izinkan izin notifikasi (untuk pengingat); tolak sisanya.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'notifications'));
  if (process.platform === 'win32') app.setAppUserModelId('id.habittracker.desktop');
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { label: 'Aplikasi', submenu: [{ role: 'reload', label: 'Muat ulang' }, { role: 'togglefullscreen', label: 'Layar penuh' }, { type: 'separator' }, { label: 'Keluar', accelerator: 'CmdOrCtrl+Q', click: () => { quitting = true; app.quit(); } }] },
      { label: 'Tampilan', submenu: [{ role: 'zoomIn', label: 'Perbesar' }, { role: 'zoomOut', label: 'Perkecil' }, { role: 'resetZoom', label: 'Ukuran normal' }] },
    ]),
  );
  const prefs = readPrefs();
  trayHinted = !!prefs.trayHinted;
  if (prefs.tray !== false) createTray();
  createWindow();
  if (!tray && startHidden) show();
  app.on('activate', () => (win ? show() : createWindow(true)));
  app.on('before-quit', () => writePrefs({ ...readPrefs(), trayHinted }));
});

app.on('window-all-closed', () => {
  if (!tray && process.platform !== 'darwin') app.quit();
});
