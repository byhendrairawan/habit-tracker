import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';
// @ts-expect-error plugin ditulis dalam JavaScript biasa
import i18n from './i18n/plugin.mjs';

const VERSION = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version;

const SEARCH_META =
  '<meta name="claude:search" content="Prototipe interaktif aplikasi Habitku berbahasa Indonesia. Pengguna mencentang kebiasaan harian, menambah kebiasaan, dan melihat streak, grafik mingguan, tren, serta kalender aktivitas. Tampilan hijau yang menyesuaikan layar HP dan komputer." />';

// base './' agar build yang sama bisa dimuat dari file:// (Electron) dan https://localhost (Capacitor).
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(VERSION) },
  plugins: [
    i18n(),
    react(),
    // Build prototipe (standalone) mendapat meta pencarian untuk halaman Artifact.
    { name: 'standalone-meta', transformIndexHtml: (html: string) => (mode === 'standalone' ? html.replace('</title>', `</title>\n    ${SEARCH_META}`) : html) },
    // Isi daftar aset service worker dengan berkas ber-hash dari build ini (font cukup yang latin).
    {
      name: 'sw-precache',
      writeBundle(opts, bundle) {
        const file = join(opts.dir ?? 'dist', 'sw.js');
        if (!existsSync(file)) return;
        const assets = Object.keys(bundle).filter((f) => /\.(js|css)$/.test(f) || /(figtree|cormorant).*latin-wght.*\.woff2$/.test(f)).map((f) => `./${f}`).sort();
        const build = createHash('sha256').update(assets.join()).digest('hex').slice(0, 10);
        writeFileSync(file, readFileSync(file, 'utf8').replace('self.__ASSETS__ || []', JSON.stringify(assets)).replace('__BUILD__', build));
      },
    },
  ],
  server: { port: 5173, proxy: { '/api': 'http://localhost:8787' } },
  build: { outDir: mode === 'standalone' ? 'dist-standalone' : 'dist', sourcemap: mode !== 'standalone', target: 'es2022' },
  test: { environment: 'jsdom', setupFiles: ['./test/setup.ts'] },
}));
