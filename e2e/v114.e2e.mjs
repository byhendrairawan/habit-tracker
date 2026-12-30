// Uji end-to-end v1.14.0 dengan server sungguhan: pustaka kebiasaan, saran di formulir, dan susunan lewat menu.
// Ditambahkan di HP, lalu diperiksa di komputer setelah sinkron.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/v114.e2e.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const BASE = new URL('/', process.env.BASE_URL ?? 'http://localhost:8787/').href;
const SHOTS = process.env.SHOT_DIR;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const email = `v114-${Date.now()}@contoh.id`;
const log = (m) => console.log(`✓ ${m}`);

async function device(viewport, state) {
  const page = await (await browser.createBrowserContext()).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.setViewport(viewport);
  page.setDefaultTimeout(8000);
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.evaluate((s) => localStorage.setItem('habit-tracker:v1', s), JSON.stringify(state));
  await page.reload({ waitUntil: 'networkidle0' });
  return { page, errors };
}
const xp = (sel, text) => `::-p-xpath(//${sel}[contains(normalize-space(.), "${text}")])`;
const clickText = async (page, sel, text) => (await page.waitForSelector(xp(sel, text), { timeout: 10_000 })).click();
const waitText = (page, text) => page.waitForFunction((t) => document.body.innerText.includes(t), { timeout: 15_000 }, text);
const open = (page, hash) => page.goto(`${BASE}#${hash}`, { waitUntil: 'networkidle0' });
const shot = (page, name, fullPage = false) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
const syncNow = async (page) => {
  await open(page, 'pengaturan/akun');
  await clickText(page, 'button', 'Sinkronkan');
  await waitText(page, 'Tersinkron');
};
async function auth(page, register) {
  await open(page, 'pengaturan/akun');
  await page.waitForSelector('input[type=email]');
  if (register) await clickText(page, 'button', 'Daftar');
  await page.type('input[type=email]', email);
  await page.type('input[type=password]', 'rahasia-123');
  await page.click('form button.btn.primary');
  await waitText(page, 'Masuk sebagai');
}


const FRESH = { settings: { onboarded: true, updateCheck: false, backup: 'off' } };
const saved = (page) => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('habit-tracker:v1')).habits).filter((h) => !h.deleted).sort((a, b) => a.sortOrder - b.sortOrder));

try {
  const phone = await device({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, FRESH);
  const desktop = await device({ width: 1280, height: 900 }, FRESH);
  const p = phone.page;
  const d = desktop.page;

  // Dari layar kosong: saring, tambah, sesuaikan
  await open(p, 'hari-ini');
  await clickText(p, 'button', 'Jelajahi');
  await p.waitForSelector('.explore-list');
  assert.equal(await p.evaluate(() => document.activeElement.tagName), 'BUTTON', 'papan ketik tidak langsung terbuka');
  await shot(p, 'hp-jelajah');
  await clickText(p, 'div[@role="dialog"]//button', 'Rumah');
  await (await p.waitForSelector('button[aria-label="Tambah Ganti seprai"]')).click();
  await p.waitForFunction(() => !document.querySelector('button[aria-label="Tambah Ganti seprai"]'));
  await shot(p, 'hp-jelajah-rumah');
  await clickText(p, 'div[@role="dialog"]//button', 'Semua');
  await p.type('input[aria-label="Cari kegiatan"]', 'telepon');
  await waitText(p, 'Tidak ada kegiatan yang cocok.');
  await p.$eval('input[aria-label="Cari kegiatan"]', (el) => el.select());
  await p.keyboard.type('hub kel');
  await (await p.waitForSelector('button[aria-label="Sesuaikan Hubungi keluarga"]')).click();
  await p.waitForSelector('#habit-form');
  await shot(p, 'hp-sesuaikan');
  await clickText(p, 'button[@form="habit-form"]', 'Tambah');
  await p.waitForFunction(() => !document.querySelector('#habit-form'));
  await clickText(p, 'button', 'Selesai');
  await waitText(p, 'Ganti seprai');
  log('Pustaka: ditambah langsung dan lewat formulir');

  // Saran saat nama diketik
  await p.click('.tab-fab');
  await clickText(p, 'button', 'Buat sendiri');
  await p.waitForSelector('#habit-form');
  await p.keyboard.type('puasa');
  await (await p.waitForSelector('.name-ideas button')).click();
  await clickText(p, 'button[@form="habit-form"]', 'Tambah');
  await p.waitForFunction(() => !document.querySelector('#habit-form'));
  log('Saran nama mengisi formulir');

  await auth(p, true);
  await syncNow(p);
  await auth(d, false);
  await syncNow(d);
  await open(d, 'kebiasaan');
  await waitText(d, 'Puasa Senin Kamis');
  await d.waitForFunction(() => JSON.parse(localStorage.getItem('habit-tracker:v1')).habits, { polling: 200 });
  assert.deepEqual((await saved(d)).map((h) => [h.name, h.icon, h.category, h.frequency.kind]), [
    ['Ganti seprai', 'bed', 'Rumah', 'everyN'], ['Hubungi keluarga', 'call', 'Sosial', 'perWeek'], ['Puasa Senin Kamis', 'meal', 'Rohani', 'weekdays'],
  ]);
  log('Tersinkron ke komputer dengan ikon, kategori, dan jadwalnya');

  await open(d, 'hari-ini');
  await d.click('button[aria-label="Pilihan layar Hari Ini"]');
  await clickText(d, 'button[@role="menuitem"]', 'Susun menurut kategori');
  await d.waitForSelector('.group-title.by-cat');
  await shot(d, 'desktop-kategori');
  log('Susunan menurut kategori dari menu');

  assert.deepEqual([...phone.errors, ...desktop.errors], [], 'galat halaman');
  console.log('Semua uji v1.14.0 lulus.');
} finally {
  await browser.close();
}
