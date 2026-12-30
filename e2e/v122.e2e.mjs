// Uji end-to-end v1.20.0: tata letak HP mendatar, letak pesan di HP, dan angka yang sama di Hari Ini dan kalender.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/v122.e2e.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const BASE = new URL('/', process.env.BASE_URL ?? 'http://localhost:8787/').href;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const log = (m) => console.log(`✓ ${m}`);
const errors = [];
const habit = (id, name, more = {}) => ({ id, name, icon: 'water', color: '#2f855a', category: '', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'morning', reminder: null, archived: false, sortOrder: Number(id.slice(1)), startDate: '2026-01-01', createdAt: 1, updatedAt: 1, deleted: false, ...more });
const habits = { h1: habit('h1', 'Minum air'), h2: habit('h2', 'Jalan pagi'), h3: habit('h3', 'Lari', { frequency: { kind: 'perWeek', times: 3 } }) };

try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(10_000);
  const box = (sel) => page.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, width: r.width }; });

  await page.setViewport({ width: 390, height: 844, hasTouch: true });
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.evaluate((h) => localStorage.setItem('habit-tracker:v1', JSON.stringify({ habits: h, reviews: {}, tasks: {}, settings: { onboarded: true, backup: 'off' } })), habits);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('.habit-row');

  await page.click('button[aria-label="Tandai Minum air selesai"]');
  await page.waitForSelector('.toast');
  await new Promise((r) => setTimeout(r, 400));
  assert.ok((await box('.toast')).bottom <= (await box('.tabbar')).top, 'pesan menutupi menu bawah');
  assert.ok((await box('.toast')).top > 600);
  await page.click('.tab-fab');
  await page.waitForSelector('[role=dialog]');
  assert.ok((await box('.toasts')).top < 100, 'pesan menutupi dialog tambah');
  await page.keyboard.press('Escape');
  log('HP: pesan tepat di atas menu bawah, dan pindah ke atas saat ada dialog terbuka');

  assert.match(await page.$eval('.hero-title', (e) => e.textContent), /^1 dari 2 kebiasaan$/);
  await page.goto(`${BASE}#progres/grafik`);
  await page.waitForSelector('.mg-day.today');
  assert.match(await page.$eval('.mg-day.today', (e) => e.getAttribute('aria-label')), /1 dari 2 selesai$/);
  log('kebiasaan fleksibel: angka Hari Ini sama dengan kalender');

  await page.setViewport({ width: 844, height: 390, hasTouch: true });
  await page.goto(`${BASE}#hari-ini`);
  await page.waitForSelector('.today-side .hero');
  assert.ok((await box('.sidebar')).width <= 72);
  const rows = await page.$$eval('.habit-row', (l) => l.slice(0, 2).map((e) => e.getBoundingClientRect().bottom));
  assert.ok(rows.length === 2 && rows.every((b) => b <= 390), `dua kebiasaan pertama harus terlihat: ${rows}`);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'layar bergeser ke samping');
  log('HP mendatar: menu ikon, ringkasan di kanan, dua kebiasaan langsung terlihat');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
