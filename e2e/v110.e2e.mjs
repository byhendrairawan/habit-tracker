// Uji end-to-end v1.10.0 dengan server sungguhan: versi kecil, identitas, kebiasaan yang baru terlewat sekali,
// dan kutipan. Riwayatnya diisi di HP, lalu diperiksa di komputer setelah sinkron.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/v110.e2e.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { addDays, key } from './worst-case.mjs';

const BASE = new URL('/', process.env.BASE_URL ?? 'http://localhost:8787/').href;
const SHOTS = process.env.SHOT_DIR;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const email = `v110-${Date.now()}@contoh.id`;
const log = (m) => console.log(`✓ ${m}`);

const day = (n) => key(addDays(new Date(), n));
const HABIT = { color: '#6d55c7', icon: 'read', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'evening', reminder: null, archived: false, deleted: false, startDate: day(-20), createdAt: 1, updatedAt: 1 };
/** Membaca: selesai sampai dua hari lalu, kemarin terlewat. Jalan kaki: tidak pernah terlewat. */
function seed() {
  const habits = {
    baca: { ...HABIT, id: 'baca', name: 'Membaca', target: 10, unit: 'halaman', sortOrder: 1, mini: 'baca 1 halaman', identity: 'orang yang rajin membaca' },
    jalan: { ...HABIT, id: 'jalan', name: 'Jalan kaki', icon: 'walk', color: '#14857a', timeOfDay: 'morning', sortOrder: 0 },
  };
  const checkins = {};
  for (let n = 1; n <= 20; n++) for (const h of Object.values(habits)) {
    if (h.id === 'baca' && n === 1) continue;
    checkins[`${h.id}:${day(-n)}`] = { id: `${h.id}:${day(-n)}`, habitId: h.id, date: day(-n), value: h.target, updatedAt: 1, deleted: false };
  }
  return { habits, checkins, dirtyHabits: Object.keys(habits), dirtyCheckins: Object.keys(checkins), settings: { onboarded: true, updateCheck: false, backup: 'off' } };
}

async function device(viewport, state) {
  const page = await (await browser.createBrowserContext()).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.setViewport(viewport);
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
  // Di HP pesan singkat dari langkah sebelumnya bisa menutupi tombol; tunggu sampai hilang seperti pengguna.
  await page.waitForFunction(() => !document.querySelector('.toasts .toast'), { timeout: 15_000 });
  await page.click('form button.btn.primary');
  await waitText(page, 'Masuk sebagai');
}

try {
  const phone = await device({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, seed());
  const desktop = await device({ width: 1280, height: 900 }, { settings: { onboarded: true, updateCheck: false, backup: 'off' } });
  const p = phone.page;
  const d = desktop.page;

  await open(p, 'hari-ini');
  await waitText(p, 'Terlewat kemarin');
  assert.match(await p.$eval('.late', (el) => el.closest('.habit-row').textContent), /Membaca/, 'yang terlewat sekali ditandai di barisnya');
  await shot(p, 'hp-kembali', true);
  await clickText(p, 'li[contains(@class,"mini-line")]/button', 'baca 1 halaman');
  await waitText(p, 'Suara ke-20 untuk "Saya orang yang rajin membaca"');
  await p.waitForFunction(() => !document.querySelector('.mini-line') && [...document.querySelectorAll('.habit-row.is-done .lbl')].some((x) => x.textContent.startsWith('Versi kecil')));
  await shot(p, 'hp-versi-kecil');
  log('Terlewat sekali: ditandai di barisnya, dan versi kecil dihitung sebagai suara');

  await auth(p, true);
  await syncNow(p);
  await auth(d, false);
  await open(d, 'hari-ini');
  await d.waitForFunction(() => document.querySelector('.habit-row.is-done .lbl')?.textContent === 'Versi kecil: baca 1 halaman');
  await shot(d, 'komputer-hari-ini');
  await open(d, 'progres/kebiasaan');
  await waitText(d, 'Saya orang yang rajin membaca');
  await waitText(d, '20 suara');
  await shot(d, 'komputer-identitas', true);
  await open(d, 'kebiasaan');
  await (await d.waitForSelector('button[aria-label="Detail Membaca"]')).click();
  await waitText(d, 'Versi kecil: baca 1 halaman');
  await waitText(d, '20 suara');
  await d.keyboard.press('Escape');
  log('Versi kecil dan identitas ikut ke komputer');

  await open(d, 'hari-ini');
  await d.click('button[aria-label="Pilihan untuk Membaca"]');
  await clickText(d, 'button[@role="menuitem"]', 'Selesaikan penuh');
  await d.waitForFunction(() => document.querySelector('.habit-row.is-done .lbl')?.textContent === '10/10 halaman');
  await syncNow(d);
  await syncNow(p);
  await open(p, 'hari-ini');
  await waitText(p, '10/10 halaman');
  log('Diselesaikan penuh dari komputer, tersinkron ke HP');

  const first = await p.$eval('.quote', (el) => el.innerText);
  await (await p.waitForSelector(xp('section[contains(@class,"quote")]//button', 'Berikutnya'))).click();
  await p.waitForFunction((t) => document.querySelector('.quote').innerText !== t, {}, first);
  for (let i = 0; i < 13 && !(await p.$('.quote blockquote')); i++) await p.click('.quote button');
  assert.match(await p.$eval('.quote', (el) => el.innerText), /James Clear, Atomic Habits\. Terjemahan bebas dari: “/);
  if (SHOTS) await (await p.$('.quote')).screenshot({ path: `${SHOTS}/hp-kutipan.png` });
  await open(p, 'pengaturan/tampilan');
  // Pesan di HP muncul di atas menu bawah: tunggu hilang supaya tidak menutupi sakelar.
  await p.waitForFunction(() => !document.querySelector('.toast'), { timeout: 15_000 });
  await p.click('input[aria-label="Kutipan Atomic Habits"]');
  await open(p, 'hari-ini');
  await p.waitForSelector('.habit-row');
  assert.equal(await p.$('.quote'), null);
  log('Kutipan bersumber, bisa diganti, dan bisa dimatikan');

  await p.click('button[aria-label="Pilihan untuk Membaca"]');
  await clickText(p, 'button[@role="menuitem"]', 'Ubah kebiasaan');
  await p.waitForSelector('input[aria-label="Versi kecil"]');
  await p.$eval('input[aria-label="Versi kecil"]', (el) => el.scrollIntoView({ block: 'center' }));
  await shot(p, 'hp-formulir');

  assert.deepEqual([...phone.errors, ...desktop.errors], []);
  log('Tidak ada error JavaScript');
  console.log('\nE2E v1.10 LULUS');
} finally {
  await browser.close();
}
