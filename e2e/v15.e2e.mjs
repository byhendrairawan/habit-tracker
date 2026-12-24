// Uji end-to-end fitur v1.5.0 dengan server sungguhan: pasang perangkat lewat QR/kode,
// gabung hitungan saat offline, setelan tersinkron, kelompok kategori, cadangan lokal,
// titik pemulihan server, dan cabut akses perangkat.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/v15.e2e.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE_URL ?? 'http://localhost:8787/';
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const email = `v15-${Date.now()}@contoh.id`;
const password = 'rahasia-123';
const log = (m) => console.log(`✓ ${m}`);

async function device(viewport, skipOnboarding = true) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  await page.setViewport(viewport);
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  if (skipOnboarding) {
    const skip = await page.$('.onboard-skip');
    if (skip) await skip.click();
  }
  return { page, ctx, errors };
}
const xp = (sel, text) => `::-p-xpath(//${sel}[contains(normalize-space(.), "${text}")])`;
const clickText = async (page, sel, text) => (await page.waitForSelector(xp(sel, text), { timeout: 10_000 })).click();
const waitText = (page, text, timeout = 15_000) => page.waitForFunction((t) => document.body.innerText.includes(t), { timeout }, text);
const settings = async (page, tab = 'akun') => {
  await page.goto(BASE + `#pengaturan/${tab}`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.settings-grid', { timeout: 10_000 });
};
const syncNow = async (page) => {
  await settings(page);
  await clickText(page, 'button', 'Sinkronkan');
  await waitText(page, 'Tersinkron');
};

try {
  // 1. Perangkat baru: sambutan → nama, kategori, kebiasaan awal
  const desk = await device({ width: 1440, height: 900 }, false);
  const d = desk.page;
  await d.waitForSelector('.onboard', { timeout: 10_000 });
  await d.type('.onboard input', 'Hendra');
  await clickText(d, 'button', 'Lanjut');
  await clickText(d, 'button', 'Pikiran');
  await clickText(d, 'button', 'Lanjut');
  await clickText(d, 'button', 'Mulai dengan');
  await waitText(d, 'Meditasi');
  log('Sambutan: nama, area hidup, dan kebiasaan awal dibuat');

  // 2. Susun per kategori
  await (await d.waitForSelector('button[aria-label="Pilihan layar Hari Ini"]')).click();
  await clickText(d, 'button[@role="menuitem"]', 'Susun menurut kategori');
  await d.waitForSelector('.group-title.by-cat');
  const title = await d.$eval('.group-title.by-cat', (e) => e.textContent);
  assert.ok(title.includes('Pikiran'), `judul kategori: ${title}`);
  log('Hari Ini dikelompokkan per kategori dengan progres mini');

  // 3. Daftar akun di komputer
  await settings(d);
  await clickText(d, 'button', 'Daftar');
  await d.type('input[type=email]', email);
  await d.type('input[type=password]', password);
  await d.click('form button.btn.primary');
  await waitText(d, 'Masuk sebagai');
  await waitText(d, 'Tersinkron');
  log('Komputer: daftar akun, data awal terunggah');

  // 4. Pasang HP lewat QR (URL #pasang=KODE dibuka kamera HP)
  await clickText(d, 'button', 'Tambah perangkat');
  await d.waitForSelector('.pair-code');
  await d.waitForSelector('.qr svg');
  const code = (await d.$eval('.pair-code', (e) => e.textContent)).replace(/-/g, '');
  assert.match(code, /^[A-Z0-9]{8}$/);
  await d.keyboard.press('Escape');
  const phone = await device({ width: 390, height: 844, isMobile: true, hasTouch: true }, false);
  const p = phone.page;
  await p.goto(`${BASE}#pasang=${code}`, { waitUntil: 'networkidle0' });
  await waitText(p, 'Perangkat terhubung');
  await waitText(p, 'Meditasi');
  assert.equal(await p.$('.onboard'), null, 'sambutan tidak muncul setelah tersambung');
  log('HP: masuk tanpa sandi lewat QR, data langsung tersedia');

  // 5. Kode sekali pakai
  const ctx3 = await browser.createBrowserContext();
  const p3 = await ctx3.newPage();
  await p3.goto(`${BASE}#pasang=${code}`, { waitUntil: 'networkidle0' });
  await waitText(p3, 'Kode tidak valid');
  await ctx3.close();
  log('Kode pemasangan hanya bisa dipakai sekali');

  // 6. Setelan tersinkron: nama + aksen dari komputer muncul di HP
  await settings(d, 'tampilan');
  await clickText(d, 'button', 'Samudra');
  await clickText(d, 'button', 'Modern');
  await syncNow(d);
  await syncNow(p);
  await p.waitForFunction(() => document.documentElement.dataset.accent === 'ocean' && document.documentElement.dataset.font === 'modern', { timeout: 10_000 });
  await clickText(p, 'button', 'Tampilan');
  await p.waitForSelector('input[placeholder="mis. Hendra"]');
  const pname = await p.$eval('input[placeholder="mis. Hendra"]', (e) => e.value);
  assert.equal(pname, 'Hendra');
  log('Setelan (nama, aksen, gaya huruf) ikut ke HP');

  // 7. Gabung hitungan: HP offline +2, komputer +3 → 5 di kedua perangkat
  await p.goto(BASE + '#hari-ini', { waitUntil: 'networkidle0' });
  await d.goto(BASE + '#hari-ini', { waitUntil: 'networkidle0' });
  await p.setOfflineMode(true);
  for (let i = 0; i < 2; i++) await p.click('button[aria-label="Tambah 1 menit untuk Meditasi"]');
  await waitText(p, '2/10 menit');
  for (let i = 0; i < 3; i++) await d.click('button[aria-label="Tambah 1 menit untuk Meditasi"]');
  await waitText(d, '3/10 menit');
  await syncNow(d);
  await p.setOfflineMode(false);
  await syncNow(p);
  await syncNow(d);
  await p.goto(BASE + '#hari-ini', { waitUntil: 'networkidle0' });
  await d.goto(BASE + '#hari-ini', { waitUntil: 'networkidle0' });
  await waitText(p, '5/10 menit');
  await waitText(d, '5/10 menit');
  log('Hitungan offline digabung (2 + 3 = 5), tidak saling menimpa');

  // 8. Cadangan lokal + titik pemulihan server
  await settings(d, 'cadangan');
  await clickText(d, 'button', 'Cadangkan sekarang');
  await waitText(d, 'Cadangan dibuat');
  await d.waitForSelector('.file-list button[aria-label^="Pulihkan cadangan"]');
  await waitText(d, 'Titik pemulihan di server');
  await d.waitForSelector('.file-list button[aria-label^="Pulihkan titik"]', { timeout: 10_000 });
  await (await d.$('.file-list button[aria-label^="Pulihkan titik"]')).click();
  await waitText(d, 'Pulihkan data?');
  await d.keyboard.press('Escape');
  log('Cadangan lokal dibuat; titik pemulihan harian tersedia di server');

  // 9. Daftar perangkat & cabut akses HP
  await settings(d);
  await clickText(d, 'button', 'Perangkat masuk');
  await d.waitForSelector('.device-list li strong');
  const names = await d.$$eval('.device-list li strong', (els) => els.map((e) => e.textContent));
  assert.equal(names.length, 2, `perangkat: ${names.join(', ')}`);
  await (await d.waitForSelector('.device-list button[aria-label^="Keluarkan"]')).click();
  await d.waitForFunction(() => document.querySelectorAll('.device-list li').length === 1, { timeout: 10_000 });
  await d.keyboard.press('Escape');
  await settings(p);
  await clickText(p, 'button', 'Sinkronkan');
  await p.waitForSelector('input[type=email]', { timeout: 15_000 });
  await p.goto(BASE + '#hari-ini', { waitUntil: 'networkidle0' });
  await waitText(p, '5/10 menit'); // data lokal tetap ada
  log('Komputer mencabut akses HP; HP keluar tanpa kehilangan data lokal');

  assert.deepEqual(desk.errors, [], `error komputer: ${desk.errors.join(' | ')}`);
  assert.deepEqual(phone.errors.filter((e) => !/Sesi tidak valid|401/.test(e)), [], `error HP: ${phone.errors.join(' | ')}`);
  log('Tidak ada error JavaScript');
  console.log('\nE2E v1.5 LULUS');
} catch (e) {
  console.error('\nE2E v1.5 GAGAL:', e);
  process.exitCode = 1;
} finally {
  await browser.close();
}
