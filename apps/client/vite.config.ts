import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const VERSION = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version;

const SEARCH_META =
  '<meta name="claude:search" content="Prototipe interaktif aplikasi Habit Tracker berbahasa Indonesia. Pengguna mencentang kebiasaan harian, menambah kebiasaan, dan melihat streak, grafik mingguan, tren, serta kalender aktivitas. Tampilan hijau yang menyesuaikan layar HP dan komputer." />';

// base './' agar build yang sama bisa dimuat dari file:// (Electron) dan https://localhost (Capacitor).
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(VERSION) },
  plugins: [
    react(),
    // Build prototipe (standalone) mendapat meta pencarian untuk halaman Artifact.
    { name: 'standalone-meta', transformIndexHtml: (html: string) => (mode === 'standalone' ? html.replace('</title>', `</title>\n    ${SEARCH_META}`) : html) },
  ],
  server: { port: 5173, proxy: { '/api': 'http://localhost:8787' } },
  build: { outDir: mode === 'standalone' ? 'dist-standalone' : 'dist', sourcemap: mode !== 'standalone', target: 'es2022' },
  test: { environment: 'jsdom', setupFiles: ['./test/setup.ts'] },
}));
