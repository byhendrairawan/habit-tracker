// Uji end-to-end lintas perangkat: "HP" (layar sentuh 390px) dan "komputer" (1440px)
// memakai akun yang sama pada server sungguhan, termasuk skenario offline.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/sync.e2e.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE_URL ?? 'http://localhost:8787/';
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const email = `e2e-${Date.now()}@contoh.id`;
const password = 'rahasia-123';
const log = (m) => console.log(`✓ ${m}`);

async function device(viewport) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport(viewport);
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  // Perangkat baru menampilkan sambutan (v1.5); lewati agar langsung ke layar Hari Ini.
  const skip = await page.$('.onboard-skip');
  if (skip) await skip.click();
  return { page, ctx, errors };
}
const clickText = async (page, sel, text) => {
  const el = await page.waitForSelector(`::-p-xpath(//${sel}[contains(normalize-space(.), "${text}")])`, { timeout: 10_000 });
  await el.click();
};
const waitText = (page, text, timeout = 15_000) => page.waitForFunction((t) => document.body.innerText.includes(t), { timeout }, text);
async function auth(page, mode) {
  await page.goto(BASE + '#pengaturan/akun', { waitUntil: 'networkidle0' });
  await page.waitForSelector('input[type=email]', { timeout: 10_000 }); // layar Pengaturan dimuat saat dibuka
  if (mode === 'register') await clickText(page, 'button', 'Daftar');
  await page.type('input[type=email]', email);
  await page.type('input[type=password]', password);
  await page.click('form button.btn.primary');
  await waitText(page, 'Masuk sebagai');
}
const syncButton = async (page) => {
  await page.goto(BASE + '#pengaturan/akun', { waitUntil: 'networkidle0' });
  await clickText(page, 'button', 'Sinkronkan');
  await waitText(page, 'Tersinkron');
};

try {
  const phone = await device({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const desktop = await device({ width: 1440, height: 900 });

  // 1. HP: buat kebiasaan secara offline-first (sebelum login)
  await clickText(phone.page, 'button', 'Meditasi');
  await phone.page.click('button[aria-label="Tambah 1 menit untuk Meditasi"]');
  await waitText(phone.page, '1/10 menit');
  log('HP: kebiasaan dibuat & dicatat tanpa akun (offline-first)');

  // 2. HP daftar akun -> data lokal ikut terunggah
  await auth(phone.page, 'register');
  await waitText(phone.page, 'Tersinkron');
  log('HP: daftar akun & unggah data lokal');

  // 3. Komputer login -> menerima data dari HP
  await auth(desktop.page, 'login');
  await desktop.page.goto(BASE + '#hari-ini', { waitUntil: 'networkidle0' });
  await waitText(desktop.page, '1/10 menit');
  log('Komputer: data dari HP muncul setelah login');

  // 4. Komputer menyelesaikan target dengan keyboard -> HP menerima
  await desktop.page.keyboard.press('n'); // buka form via pintasan
  await desktop.page.waitForSelector('[role=dialog]');
  await desktop.page.type('#habit-form input', 'Baca buku');
  await desktop.page.keyboard.press('Enter');
  await waitText(desktop.page, 'Baca buku');
  await desktop.page.focus('button[aria-label="Tandai Baca buku selesai"]');
  await desktop.page.keyboard.press('Space');
  await desktop.page.waitForSelector('button[aria-label="Batalkan Baca buku"]');
  await syncButton(desktop.page);
  await syncButton(phone.page);
  await phone.page.goto(BASE + '#hari-ini', { waitUntil: 'networkidle0' });
  await phone.page.waitForSelector('button[aria-label="Batalkan Baca buku"]', { timeout: 10_000 });
  log('Komputer → HP: kebiasaan baru + check-in (via keyboard) tersinkron');

  // 5. HP offline: tetap bisa mencatat; saat online kembali, otomatis terkirim
  await phone.page.setOfflineMode(true);
  await phone.page.click('button[aria-label="Tambah 1 menit untuk Meditasi"]');
  await waitText(phone.page, '2/10 menit');
  await phone.page.goto(BASE + '#pengaturan/akun').catch(() => undefined);
  await phone.page.evaluate(() => (location.hash = '#pengaturan/akun'));
  await waitText(phone.page, 'menunggu');
  log('HP offline: check-in tersimpan lokal & masuk antrean');
  await phone.page.setOfflineMode(false);
  await phone.page.evaluate(() => window.dispatchEvent(new Event('online')));
  await waitText(phone.page, 'Tersinkron');
  await syncButton(desktop.page);
  await desktop.page.goto(BASE + '#hari-ini', { waitUntil: 'networkidle0' });
  await waitText(desktop.page, '2/10 menit');
  log('HP online lagi: antrean terkirim otomatis, komputer menerima');

  // 6. Konflik: edit nama di dua perangkat, yang terakhir menang
  for (const [dev, name] of [[phone, 'Meditasi pagi'], [desktop, 'Meditasi subuh']]) {
    await dev.page.goto(BASE + '#hari-ini', { waitUntil: 'networkidle0' });
    await dev.page.click('button[aria-label^="Pilihan untuk Meditasi"]');
    await clickText(dev.page, '*[@role="menuitem"]', 'Ubah kebiasaan');
    const input = await dev.page.waitForSelector('#habit-form input');
    await input.click({ clickCount: 3 });
    await input.type(name);
    await dev.page.keyboard.press('Enter');
    await new Promise((r) => setTimeout(r, 50));
  }
  await syncButton(phone.page);
  await syncButton(desktop.page);
  await syncButton(phone.page);
  for (const dev of [phone, desktop]) {
    await dev.page.goto(BASE + '#hari-ini', { waitUntil: 'networkidle0' });
    await waitText(dev.page, 'Meditasi subuh');
  }
  log('Konflik: perubahan terakhir (komputer) menang di kedua perangkat');

  assert.deepEqual([...phone.errors, ...desktop.errors], []);
  log('Tidak ada error JavaScript');
  console.log('\nE2E LULUS');
} catch (e) {
  console.error('E2E GAGAL:', e);
  process.exitCode = 1;
} finally {
  await browser.close();
}
