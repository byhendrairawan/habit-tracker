// Uji end-to-end v1.13.0 dengan server sungguhan: tugas berulang, langkah tugas, sasaran total, jumlah sekali ketuk, dan tampilan bulan.
// Diisi di HP, lalu diperiksa di komputer setelah sinkron.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/v113.e2e.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { addDays, key } from './worst-case.mjs';

const BASE = new URL('/', process.env.BASE_URL ?? 'http://localhost:8787/').href;
const SHOTS = process.env.SHOT_DIR;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const email = `v113-${Date.now()}@contoh.id`;
const log = (m) => console.log(`✓ ${m}`);

const day = (n) => key(addDays(new Date(), n));
const HABIT = { icon: 'walk', color: '#14857a', frequency: { kind: 'daily' }, target: 8000, unit: 'langkah', timeOfDay: 'morning', reminder: null, archived: false, deleted: false, startDate: day(-60), createdAt: 1, updatedAt: 1 };
/** Jalan kaki 8.000 langkah pada empat hari terakhir. */
function seed() {
  const checkins = Object.fromEntries([1, 2, 3, 4].map((n) => `jalan:${day(-n)}`).map((id) => [id, { id, habitId: 'jalan', date: id.slice(6), value: 8000, updatedAt: 1, deleted: false }]));
  return { habits: { jalan: { ...HABIT, id: 'jalan', name: 'Jalan kaki', sortOrder: 0 } }, checkins, dirtyHabits: ['jalan'], dirtyCheckins: Object.keys(checkins), settings: { onboarded: true, updateCheck: false, backup: 'off' } };
}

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
/** Tunggu sampai sejumlah tugas (yang tidak dihapus) tersimpan di perangkat. */
async function waitTasks(page, n) {
  const count = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('habit-tracker:v1')).tasks ?? {}).filter((x) => !x.deleted).length);
  for (let i = 0; i < 50 && (await count()) !== n; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(await count(), n, `jumlah tugas tersimpan harus ${n}`);
}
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

  // Tugas berulang dengan langkah
  await open(p, 'hari-ini');
  await p.click('button[aria-label="Tambah tugas"]');
  await p.waitForSelector('#task-form');
  await p.keyboard.type('Bersihkan kamar mandi');
  await p.select('#task-form select', 'week');
  await fill(p, 'input[aria-label="Langkah baru"]', 'Sikat lantai');
  await p.keyboard.press('Enter');
  await p.keyboard.type('Ganti handuk');
  await p.keyboard.press('Enter');
  await p.waitForSelector('input[aria-label="Langkah 2"]');
  await shot(p, 'hp-tugas-baru', true);
  await p.click('button[form="task-form"]');
  await p.click('button[aria-label="0 dari 2 langkah Bersihkan kamar mandi"]');
  await clickText(p, 'label', 'Sikat lantai');
  await p.waitForSelector('button[aria-label="1 dari 2 langkah Bersihkan kamar mandi"]');
  await shot(p, 'hp-langkah');
  await p.click('button[aria-label="Tandai tugas Bersihkan kamar mandi selesai"]');
  await waitText(p, 'Berikutnya');
  await waitTasks(p, 2);
  log('Tugas mingguan dicentang, giliran berikutnya dibuat');

  // Sasaran total dan jumlah sekali ketuk
  await open(p, 'kebiasaan');
  await p.waitForFunction(() => !document.querySelector('.toast'), { timeout: 15_000 });
  await p.click('button[aria-label="Pilihan untuk Jalan kaki"]');
  await clickText(p, 'button[@role="menuitem"]', 'Ubah');
  await fill(p, 'input[aria-label="Jumlah sekali ketuk"]', '2000');
  await p.evaluate(() => document.querySelectorAll('details.more').forEach((x) => { x.open = true; }));
  await clickText(p, 'label', 'Pasang sasaran total');
  await fill(p, 'input[aria-label="Jumlah sasaran"]', '100000');
  await p.$eval('input[aria-label="Jumlah sasaran"]', (el) => el.scrollIntoView({ block: 'center' }));
  await shot(p, 'hp-sasaran-formulir');
  await clickText(p, 'button', 'Simpan');
  await p.waitForFunction(() => !document.querySelector('[role="dialog"]'));
  await open(p, 'hari-ini');
  await (await p.waitForSelector('.habit-row:not(.task-row) .check-hit')).click();
  await waitText(p, '2.000/8.000 langkah');
  await open(p, 'progres');
  await p.waitForSelector('.aim-list');
  assert.match(await p.$eval('.aim-num', (el) => el.textContent), /^2\.000 dari 100\.000 langkah2%$/);
  await shot(p, 'hp-sasaran', true);
  log('Satu ketukan menambah 2.000 langkah dan masuk ke sasaran');

  // Tampilan bulan
  await open(p, 'bulan');
  await p.waitForSelector('.mv-day.today');
  await shot(p, 'hp-bulan', true);
  await p.click('button[aria-label="Bulan sebelumnya"]');
  await p.waitForFunction(() => !document.querySelector('.mv-day.today'));
  await p.click('button[aria-label="Bulan berikutnya"]');
  await (await p.waitForSelector('.mv-day.today')).click();
  await p.waitForSelector('.task-list');
  log('Bulan bisa digeser dan harinya dibuka');

  // Komputer
  await auth(p, true);
  await syncNow(p);
  await auth(d, false);
  await open(d, 'hari-ini');
  await d.waitForSelector('button[aria-label="1 dari 2 langkah Bersihkan kamar mandi"]');
  await waitText(d, '2.000/8.000 langkah');
  await (await d.waitForSelector('button[aria-label="Pilihan layar Hari Ini"]')).click();
  await clickText(d, 'button[@role="menuitem"]', 'Lihat seminggu');
  await d.waitForSelector('.week-view');
  await d.keyboard.press('ArrowRight');
  await d.waitForSelector('button[aria-label="Tandai tugas Bersihkan kamar mandi selesai"]');
  await d.waitForSelector('button[aria-label="0 dari 2 langkah Bersihkan kamar mandi"]');
  await shot(d, 'komputer-minggu', true);
  await open(d, 'bulan');
  await d.waitForSelector('.mv-day.today');
  await shot(d, 'komputer-bulan', true);
  await open(d, 'progres');
  await d.waitForSelector('.aim-list');
  await open(d, 'hari-ini');
  await (await d.waitForSelector('button[aria-label="Pilihan layar Hari Ini"]')).click();
  await clickText(d, 'button[@role="menuitem"]', 'Lihat harian');
  await d.keyboard.press('t');
  await d.waitForSelector('button[aria-label="Batalkan tugas Bersihkan kamar mandi"]');
  await d.click('button[aria-label="Batalkan tugas Bersihkan kamar mandi"]');
  await d.waitForSelector('button[aria-label="Tandai tugas Bersihkan kamar mandi selesai"]');
  await syncNow(d);
  await syncNow(p);
  await open(p, 'hari-ini');
  await p.waitForSelector('button[aria-label="Tandai tugas Bersihkan kamar mandi selesai"]');
  await waitTasks(p, 1); // giliran berikutnya ikut hilang
  log('Tugas, langkah, dan sasaran sama di kedua perangkat; pembatalan ikut kembali ke HP');

  assert.deepEqual([...phone.errors, ...desktop.errors], []);
  log('Tidak ada error JavaScript');
  console.log('\nE2E v1.13 LULUS');
} finally {
  await browser.close();
}
