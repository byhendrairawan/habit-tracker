// Uji end-to-end fitur v1.9.0 dengan server sungguhan: rutinitas, pemicu, jeda satu kebiasaan yang ikut
// tersinkron, tab di alamat, dan rekap tahun.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/v19.e2e.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const BASE = new URL('/', process.env.BASE_URL ?? 'http://localhost:8787/').href;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const email = `v19-${Date.now()}@contoh.id`;
const password = 'rahasia-123';
const log = (m) => console.log(`✓ ${m}`);

async function device(viewport) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  await page.setViewport(viewport);
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  const skip = await page.$('.onboard-skip');
  if (skip) await skip.click();
  return { page, errors };
}
const xp = (sel, text) => `::-p-xpath(//${sel}[contains(normalize-space(.), "${text}")])`;
const clickText = async (page, sel, text) => (await page.waitForSelector(xp(sel, text), { timeout: 10_000 })).click();
const waitText = (page, text, timeout = 15_000) => page.waitForFunction((t) => document.body.innerText.includes(t), { timeout }, text);
const open = (page, hash) => page.goto(`${BASE}#${hash}`, { waitUntil: 'networkidle0' });
const syncNow = async (page) => {
  await open(page, 'pengaturan/akun');
  await clickText(page, 'button', 'Sinkronkan');
  await waitText(page, 'Tersinkron');
};
async function auth(page, mode) {
  await open(page, 'pengaturan/akun');
  await page.waitForSelector('input[type=email]', { timeout: 10_000 });
  if (mode === 'register') await clickText(page, 'button', 'Daftar');
  await page.type('input[type=email]', email);
  await page.type('input[type=password]', password);
  await page.click('form button.btn.primary');
  await waitText(page, 'Masuk sebagai');
}
async function newHabit(page, name, cue) {
  await open(page, 'hari-ini');
  await page.click('.tab-fab');
  await clickText(page, 'button', 'Buat sendiri');
  await page.waitForSelector('#habit-form input');
  await page.type('#habit-form input', name);
  if (cue) {
    await page.click('details.more > summary');
    await page.type('input[aria-label="Pemicu, setelah"]', cue);
  }
  await page.click('button[form="habit-form"]');
  await page.waitForFunction(() => !document.querySelector('#habit-form'));
}

try {
  const phone = await device({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const desktop = await device({ width: 1440, height: 900 });
  const p = phone.page;
  const d = desktop.page;
  await auth(p, 'register');

  await newHabit(p, 'Vitamin', 'setelah sarapan');
  await newHabit(p, 'Peregangan');
  await waitText(p, 'Setelah sarapan');
  log('Pemicu tersimpan dan tampil di baris');

  await (await p.waitForSelector('button[aria-label^="Mulai rutinitas"]')).click();
  await p.waitForSelector('.routine h2');
  await clickText(p, '*[@role="dialog"]//button', 'Selesai');
  await p.waitForFunction(() => document.querySelector('.routine h2')?.textContent === 'Peregangan');
  await clickText(p, '*[@role="dialog"]//button', 'Nanti saja');
  await waitText(p, '1 dari 2 selesai');
  assert.equal(await p.evaluate(() => window.habitBack()), true, 'tombol Kembali menutup rutinitas');
  await p.waitForFunction(() => !document.querySelector('.routine'));
  await p.waitForSelector('button[aria-label="Batalkan Vitamin"]');
  log('Rutinitas: selesai, tunda, dan tutup dengan tombol Kembali');

  await p.click('button[aria-label="Pilihan untuk Peregangan"]');
  await clickText(p, 'button', 'Jeda…');
  await p.waitForSelector('#pause-form');
  await p.click('button[form="pause-form"]');
  await waitText(p, 'Peregangan dijeda sampai');
  await syncNow(p);
  await auth(d, 'login');
  await open(d, 'kebiasaan');
  await waitText(d, 'Dijeda sampai');
  await d.click('button[aria-label="Detail Vitamin"]');
  await waitText(d, 'Setelah sarapan');
  await d.waitForSelector('.strength');
  await d.keyboard.press('Escape');
  await d.click('button[aria-label="Pilihan untuk Peregangan"]');
  await clickText(d, 'button', 'Lanjutkan sekarang');
  await d.waitForFunction(() => !document.querySelector('.habit-meta .paused'));
  await syncNow(d);
  await syncNow(p);
  await open(p, 'hari-ini');
  await p.waitForSelector('button[aria-label="Tandai Peregangan selesai"]');
  log('Pemicu dan jeda ikut ke komputer; dilanjutkan dari sana');

  await open(d, 'kebiasaan');
  await clickText(d, 'button', 'Urutkan');
  await d.focus('button[aria-label^="Urutkan Vitamin"]');
  await d.keyboard.press('ArrowDown');
  await d.waitForFunction(() => document.querySelector('.manage-row .habit-name')?.textContent === 'Peregangan');
  await clickText(d, 'button', 'Selesai');
  await d.waitForFunction(() => !document.querySelector('.drag-handle'));
  log('Mode urutkan dengan papan ketik');

  await open(d, 'progres');
  for (const t of ['Grafik', 'Kebiasaan', 'Jurnal', 'Lencana']) {
    await (await d.waitForSelector(xp('nav[@aria-label="Bagian progres"]/button', t))).click();
    await d.waitForSelector(`section[aria-label="${t}"]`);
  }
  assert.equal(await d.evaluate(() => location.hash), '#progres/lencana');
  await d.reload({ waitUntil: 'networkidle0' });
  await d.waitForSelector('.medals');
  log('Tab Progres tersimpan di alamat');

  assert.deepEqual([...phone.errors, ...desktop.errors], []);
  log('Tidak ada error JavaScript');
  console.log('\nE2E v1.9 LULUS');
} finally {
  await browser.close();
}
