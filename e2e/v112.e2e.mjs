// Uji end-to-end v1.12.0 dengan server sungguhan: tugas, catatan hari, kaitan suasana hati, paket kebiasaan, dan pencarian.
// Diisi di HP, lalu diperiksa di komputer setelah sinkron.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/v112.e2e.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { addDays, key } from './worst-case.mjs';

const BASE = new URL('/', process.env.BASE_URL ?? 'http://localhost:8787/').href;
const SHOTS = process.env.SHOT_DIR;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const email = `v112-${Date.now()}@contoh.id`;
const log = (m) => console.log(`✓ ${m}`);

const day = (n) => key(addDays(new Date(), n));
const HABIT = { color: '#6d55c7', icon: 'read', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'evening', reminder: null, archived: false, deleted: false, startDate: day(-60), createdAt: 1, updatedAt: 1 };
/** Membaca dua dari tiga hari dengan suasana hati lebih baik; Meditasi setiap hari kedua tanpa pola. */
function seed() {
  const habits = {
    baca: { ...HABIT, id: 'baca', name: 'Membaca', sortOrder: 0 },
    med: { ...HABIT, id: 'med', name: 'Meditasi', icon: 'meditate', color: '#1e6b47', timeOfDay: 'morning', sortOrder: 1 },
  };
  const checkins = {};
  const days = {};
  const put = (habitId, n) => { checkins[`${habitId}:${day(-n)}`] = { id: `${habitId}:${day(-n)}`, habitId, date: day(-n), value: 1, updatedAt: 1, deleted: false }; };
  for (let n = 1; n <= 40; n++) {
    if (n % 3) put('baca', n);
    if (n % 2) put('med', n);
    days[day(-n)] = { id: day(-n), note: n === 12 ? 'Bertemu Rina di stasiun' : '', mood: n % 3 ? 4 : 2, updatedAt: 1, deleted: false };
  }
  return { habits, checkins, days, dirtyHabits: Object.keys(habits), dirtyCheckins: Object.keys(checkins), dirtyDays: Object.keys(days), settings: { onboarded: true, updateCheck: false, backup: 'off' } };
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
const habitsMenu = async (page, item) => { await (await page.waitForSelector('button[aria-label="Pilihan layar Kebiasaan"]')).click(); await clickText(page, 'button[@role="menuitem"]', item); };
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

const fill = async (page, sel, text) => { await (await page.waitForSelector(sel)).click({ clickCount: 3 }); await page.keyboard.type(text); };

try {
  const phone = await device({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, seed());
  const desktop = await device({ width: 1280, height: 900 }, { settings: { onboarded: true, updateCheck: false, backup: 'off' } });
  const p = phone.page;
  const d = desktop.page;

  // Tugas
  await open(p, 'hari-ini');
  await (await p.waitForSelector('button[aria-label="Tambah tugas"]')).click();
  await fill(p, '#task-form input', 'Bayar tagihan listrik');
  await shot(p, 'hp-tugas-baru');
  await p.click('button[form="task-form"]');
  await (await p.waitForSelector('button[aria-label="Tambah tugas"]')).click();
  await fill(p, '#task-form input', 'Telepon Ibu');
  await p.click('button[form="task-form"]');
  await (await p.waitForSelector('button[aria-label="Tandai tugas Bayar tagihan listrik selesai"]')).click();
  await p.waitForSelector('button[aria-label="Batalkan tugas Bayar tagihan listrik"]');
  assert.equal(await p.$eval('.hero-title', (el) => el.textContent), '0 dari 2 kebiasaan', 'tugas tidak ikut dihitung');
  log('Tugas ditambah dan dicentang tanpa mengubah hitungan kebiasaan');

  // Catatan hari
  await (await p.waitForSelector('.mood-row button[aria-label="Baik"]')).click();
  await clickText(p, 'button', 'Tulis catatan');
  await fill(p, '[role="dialog"] textarea', 'Presentasi lancar, pulang lebih awal.');
  await shot(p, 'hp-catatan-hari');
  await clickText(p, 'button', 'Simpan');
  await waitText(p, 'Presentasi lancar, pulang lebih awal.');
  await p.$eval('.day-note', (el) => el.scrollIntoView({ block: 'end' }));
  await shot(p, 'hp-hari-ini', true);
  log('Suasana hati dan catatan hari tersimpan');

  // Kaitan kebiasaan dan suasana hati
  await open(p, 'progres/jurnal');
  await waitText(p, 'Kebiasaan dan suasana hati');
  assert.deepEqual(await p.$$eval('.mood-links strong', (l) => l.map((x) => x.textContent)), ['Membaca'], 'hanya yang berpola');
  await p.$eval('.mood-links', (el) => el.scrollIntoView({ block: 'center' }));
  await shot(p, 'hp-kaitan');
  log('Kaitan kebiasaan dengan suasana hati terbaca');

  // Paket
  await open(p, 'kebiasaan');
  await waitText(p, 'Urutkan');
  await shot(p, 'hp-kebiasaan');
  await habitsMenu(p, 'Paket');
  await waitText(p, 'Pagi yang tenang');
  await shot(p, 'hp-paket');
  await clickText(p, 'button', 'Pagi yang tenang');
  await clickText(p, 'button[@role="checkbox"]', 'Rencanakan hari');
  await shot(p, 'hp-paket-isi');
  await clickText(p, 'button', 'Tambah 3 kebiasaan');
  await p.waitForSelector('button[aria-label="Detail Merapikan tempat tidur"]');
  log('Paket menambah kebiasaan yang dipilih saja');

  // Pencarian di HP lewat menu
  await open(p, 'hari-ini');
  await p.waitForFunction(() => !document.querySelector('.toast'), { timeout: 15_000 });
  await (await p.waitForSelector('button[aria-label="Pilihan layar Hari Ini"]')).click();
  await clickText(p, 'button[@role="menuitem"]', 'Cari');
  await p.waitForSelector('.search-hits');
  await p.keyboard.type('stasiun');
  await clickText(p, 'button[@role="option"]', 'Bertemu Rina di stasiun');
  await p.waitForSelector('.day-note-text');
  assert.equal(await p.$eval('.day-note-text', (el) => el.textContent), 'Bertemu Rina di stasiun');
  log('Catatan lama ditemukan dan harinya terbuka');

  await auth(p, true);
  await syncNow(p);
  await auth(d, false);
  await open(d, 'hari-ini');
  await d.waitForSelector('button[aria-label="Batalkan tugas Bayar tagihan listrik"]');
  await waitText(d, 'Presentasi lancar, pulang lebih awal.');
  await shot(d, 'komputer-hari-ini', true);
  await (await d.waitForSelector('button[aria-label="Tandai tugas Telepon Ibu selesai"]')).click();
  await d.keyboard.down('Control');
  await d.keyboard.press('k');
  await d.keyboard.up('Control');
  await d.waitForSelector('.search-hits');
  await d.keyboard.type('ba');
  await shot(d, 'komputer-cari');
  await d.keyboard.press('Enter');
  await d.waitForSelector('[role="dialog"][aria-label="Membaca"]');
  await d.keyboard.press('Escape');
  await open(d, 'progres/jurnal');
  await waitText(d, 'Dilakukan');
  await shot(d, 'komputer-jurnal', true);
  await syncNow(d);
  await syncNow(p);
  await open(p, 'hari-ini');
  await clickText(p, 'button', 'Kembali ke hari ini').catch(() => undefined);
  await p.waitForSelector('button[aria-label="Batalkan tugas Telepon Ibu"]');
  log('Tugas dan catatan ikut ke komputer, perubahannya kembali ke HP');

  assert.deepEqual([...phone.errors, ...desktop.errors], []);
  log('Tidak ada error JavaScript');
  console.log('\nE2E v1.12 LULUS');
} finally {
  await browser.close();
}
