// Preload minimal: hanya jembatan sempit ke proses utama (contextIsolation aktif, tanpa API Node).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('habitDesktop', {
  platform: process.platform,
  /** Notifikasi native (tetap muncul saat jendela disembunyikan ke tray). */
  notify: (o) => ipcRenderer.send('notify', { title: String(o?.title ?? ''), body: String(o?.body ?? ''), habitId: o?.habitId ? String(o.habitId) : undefined }),
  /** Aksi dari menu tray (mis. centang kebiasaan). */
  onAction: (fn) => {
    ipcRenderer.removeAllListeners('habit-action');
    ipcRenderer.on('habit-action', (_e, a) => fn(a));
  },
  /** Perbarui daftar kebiasaan hari ini di menu tray. */
  setTray: (o) => ipcRenderer.send('tray', o),
  setAutostart: (on) => ipcRenderer.send('autostart', !!on),
  /** Warna latar tema aktif, agar jendela berikutnya dibuka tanpa kedip warna lain. */
  setTheme: (bg) => ipcRenderer.send('theme', String(bg).slice(0, 40)),
  getAutostart: () => ipcRenderer.invoke('autostart:get'),
  /** Pembaruan otomatis (lihat updater.cjs). */
  update: {
    get: () => ipcRenderer.invoke('update:get'),
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    setAuto: (on) => ipcRenderer.send('update:auto', !!on),
    onState: (fn) => {
      ipcRenderer.removeAllListeners('update-state');
      ipcRenderer.on('update-state', (_e, s) => fn(s));
    },
  },
  /** Cadangan otomatis di folder Dokumen/Habit Tracker/Cadangan. */
  backup: {
    list: () => ipcRenderer.invoke('backup:list'),
    write: (name, data) => ipcRenderer.invoke('backup:write', String(name), String(data)),
    read: (name) => ipcRenderer.invoke('backup:read', String(name)),
    remove: (name) => ipcRenderer.invoke('backup:delete', String(name)),
    open: () => ipcRenderer.invoke('backup:open'),
    dir: () => ipcRenderer.invoke('backup:dir'),
  },
});
