// Preload minimal: tidak membuka API Node ke halaman web (contextIsolation aktif).
const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('habitDesktop', { platform: process.platform, version: '1.0.0' });
