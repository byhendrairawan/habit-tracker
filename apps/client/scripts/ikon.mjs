// Membuat semua ukuran ikon dari satu gambar logo.
//   CHROME=<chrome/chromium> node apps/client/scripts/ikon.mjs
// Bentuk logo juga ditulis di src/components/Art.tsx; ubah keduanya bersamaan.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const GREEN = '#1e6b47';
const MINT = '#a9d6b8';
// Dua daun tunas yang bersama-sama membentuk tanda centang (kotak 48 x 48).
const SMALL = 'M20,37.5C12.2,34.6 8.2,29.2 8,21.2C15.8,23.2 20.4,29 20,37.5z';
const BIG = 'M20,37.5C19.3,23.2 26.4,13.2 40,10C40.6,24.2 33.6,34.2 20,37.5z';

const client = path.resolve(import.meta.dirname, '..');
const res = path.join(client, 'android/app/src/main/res');
const desktop = path.resolve(client, '../desktop');

const mark = (scale = 1) => `<g transform="translate(24 24) scale(${scale}) translate(-24 -23.75)"><path d="${SMALL}" fill="${MINT}"/><path d="${BIG}" fill="#fff"/></g>`;
const bg = (rx) => `<rect width="48" height="48" rx="${rx}" fill="${GREEN}"/>`;
const svg = (body, attrs = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"${attrs}>${body}</svg>`;
const app = svg(bg(11) + mark());
const tray = svg(bg(10) + mark(1.22));

writeFileSync(path.join(client, 'public/icon.svg'), app);
writeFileSync(path.join(res, 'drawable/ic_launcher_monochrome.xml'), `<?xml version="1.0" encoding="utf-8"?>
<!-- Ikon bertema Android 13+: satu warna, diwarnai sistem. Dibuat oleh scripts/ikon.mjs. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <group
        android:scaleX="1.4"
        android:scaleY="1.4"
        android:translateX="20.4"
        android:translateY="20.75">
        <path android:pathData="${SMALL}" android:fillColor="#FFFFFFFF" />
        <path android:pathData="${BIG}" android:fillColor="#FFFFFFFF" />
    </group>
</vector>
`);

const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
const page = await browser.newPage();
/** Gambar `image` berukuran `size` di tengah kanvas w x h, dengan latar warna atau transparan. */
async function png(file, image, w, h = w, size = w, color = 'transparent') {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.setContent(`<style>*{margin:0}body{width:${w}px;height:${h}px;overflow:hidden;background:${color}}svg{position:absolute;left:${Math.round((w - size) / 2)}px;top:${Math.round((h - size) / 2)}px;width:${size}px;height:${size}px}</style>${image}`);
  writeFileSync(file, await page.screenshot({ omitBackground: true }));
}

await png(path.join(client, 'public/icon-192.png'), app, 192);
await png(path.join(client, 'public/icon-512.png'), app, 512);
await png(path.join(client, 'public/icon-maskable-512.png'), svg(bg(0) + mark(0.9)), 512);
await png(path.join(desktop, 'build/icon.png'), app, 1024);
for (const [name, base, scales] of [['tray-linux', 22, [1, 2, 3]], ['tray-win', 16, [1, 2]]]) {
  for (const s of scales) await png(path.join(desktop, 'tray', `${name}${s > 1 ? `@${s}x` : ''}.png`), tray, base * s);
}

const density = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(density)) {
  const dir = path.join(res, `mipmap-${d}`);
  await png(path.join(dir, 'ic_launcher.png'), app, 48 * k);
  await png(path.join(dir, 'ic_launcher_round.png'), svg(bg(24) + mark(0.92)), 48 * k);
  // Lapisan depan ikon adaptif: 108 dp, isi aman di lingkaran 66 dp.
  await png(path.join(dir, 'ic_launcher_foreground.png'), svg(mark(1.4 * 48 / 108)), 108 * k);
}

// Layar pembuka: pertahankan ukuran kanvas tiap berkas yang sudah ada.
for (const dir of readdirSync(res).filter((n) => n.startsWith('drawable'))) {
  const file = path.join(res, dir, 'splash.png');
  let head;
  try { head = readFileSync(file); } catch { continue; }
  const w = head.readUInt32BE(16);
  const h = head.readUInt32BE(20);
  const k = density[dir.split('-').at(-1)] ?? 1;
  await png(file, app, w, h, Math.round(70 * k), dir.includes('night') ? '#121413' : '#f5f6f4');
}
await browser.close();
