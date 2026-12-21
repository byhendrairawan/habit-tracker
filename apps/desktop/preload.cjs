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
  getAutostart: () => ipcRenderer.invoke('autostart:get'),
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
