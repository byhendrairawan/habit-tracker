import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const SEARCH_META =
  '<meta name="claude:search" content="Prototipe interaktif aplikasi Habit Tracker berbahasa Indonesia. Pengguna mencentang kebiasaan harian, menambah kebiasaan, dan melihat streak, grafik mingguan, tren, serta kalender aktivitas. Tampilan hijau yang menyesuaikan layar HP dan komputer." />';

// base './' agar build yang sama bisa dimuat dari file:// (Electron) dan https://localhost (Capacitor).
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [
    react(),
    // Build prototipe (standalone) mendapat meta pencarian untuk halaman Artifact.
    { name: 'standalone-meta', transformIndexHtml: (html: string) => (mode === 'standalone' ? html.replace('</title>', `</title>\n    ${SEARCH_META}`) : html) },
  ],
  server: { port: 5173, proxy: { '/api': 'http://localhost:8787' } },
  build: { outDir: mode === 'standalone' ? 'dist-standalone' : 'dist', sourcemap: mode !== 'standalone', target: 'es2022' },
  test: { environment: 'jsdom', setupFiles: ['./test/setup.ts'] },
}));
