// Uji end-to-end v1.11.0 dengan server sungguhan: rencana dan pasangan, saran target, tinjauan bulanan, dan kartu skor.
// Diisi di HP, lalu diperiksa di komputer setelah sinkron.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/v111.e2e.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { addDays, key } from './worst-case.mjs';

const BASE = new URL('/', process.env.BASE_URL ?? 'http://localhost:8787/').href;
const SHOTS = process.env.SHOT_DIR;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const email = `v111-${Date.now()}@contoh.id`;
const log = (m) => console.log(`✓ ${m}`);

const day = (n) => key(addDays(new Date(), n));
const HABIT = { color: '#6d55c7', icon: 'read', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'evening', reminder: null, archived: false, deleted: false, startDate: day(-60), createdAt: 1, updatedAt: 1 };
/** Membaca: target 10 halaman selalu tercapai. Lari: 30 menit, hanya sepertiga hari. */
function seed() {
  const habits = {
    baca: { ...HABIT, id: 'baca', name: 'Membaca', target: 10, unit: 'halaman', sortOrder: 0 },
    lari: { ...HABIT, id: 'lari', name: 'Lari', icon: 'run', color: '#cf6a2c', target: 30, unit: 'menit', timeOfDay: 'morning', sortOrder: 1 },
  };
  const checkins = {};
  const put = (habitId, n, value) => { checkins[`${habitId}:${day(-n)}`] = { id: `${habitId}:${day(-n)}`, habitId, date: day(-n), value, updatedAt: 1, deleted: false }; };
  for (let n = 1; n <= 60; n++) {
    put('baca', n, 10);
    if (n % 3 === 0) put('lari', n, 30);
  }
  return { habits, checkins, dirtyHabits: Object.keys(habits), dirtyCheckins: Object.keys(checkins), settings: { onboarded: true, updateCheck: false, backup: 'off' } };
}

async function device(viewport, state, now) {
  const page = await (await browser.createBrowserContext()).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.setViewport(viewport);
  // Tanggal tiruan untuk hal yang hanya muncul di awal bulan.
  if (now) await page.evaluateOnNewDocument((t) => {
    const Real = Date;
    const shift = t - Real.now();
    globalThis.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift); } static now() { return Real.now() + shift; } };
  }, now);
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

  // 4 dan 5: rencana lengkap dan pasangan yang disukai
  await open(p, 'hari-ini');
  await (await p.waitForSelector('button[aria-label="Pilihan untuk Membaca"]')).click();
  await clickText(p, 'button[@role="menuitem"]', 'Ubah kebiasaan');
  await fill(p, 'input[aria-label="Pemicu, setelah"]', 'makan malam');
  await fill(p, 'input[aria-label="Tempat, di"]', 'kursi dekat jendela');
  await clickText(p, 'button', '+ Tambah jam');
  await fill(p, 'input[aria-label="Pasangan, sambil"]', 'minum teh hangat');
  await waitText(p, 'Setelah makan malam, saya akan membaca pukul 07:00 di kursi dekat jendela, sambil minum teh hangat.');
  await p.$eval('.plan-line', (el) => el.scrollIntoView({ block: 'center' }));
  await shot(p, 'hp-rencana');
  await clickText(p, 'button', 'Simpan');
  await waitText(p, 'Setelah makan malam, di kursi dekat jendela');
  await shot(p, 'hp-hari-ini');
  log('Rencana lengkap dan pasangan tersimpan dan tampil di Hari Ini');

  // 6: saran target
  await open(p, 'kebiasaan');
  await (await p.waitForSelector('button[aria-label="Detail Membaca"]')).click();
  await waitText(p, 'Tercapai 28 dari 28 hari terjadwal terakhir. Naikkan dari 10 ke 11 halaman per hari?');
  await shot(p, 'hp-saran-naik');
  await clickText(p, 'button', 'Naikkan ke 11');
  await p.waitForFunction(() => !document.querySelector('.level'));
  assert.equal(await p.$eval('.facts dd', (el) => el.textContent), '60', 'streak lama tidak hilang setelah target naik');
  await p.keyboard.press('Escape');
  await open(p, 'progres'); // di HP, catatan minggu ini ada di Progres
  await waitText(p, 'Lari: ringankan dulu');
  log('Target naik sedikit tanpa menghapus streak, dan yang sering gagal ditawari turun');

  // 8: kartu skor
  await open(p, 'kebiasaan');
  await p.waitForFunction(() => !document.querySelector('.toast'), { timeout: 15_000 });
  await habitsMenu(p, 'Kartu skor');
  await clickText(p, 'button', '+ Bangun tidur');
  await clickText(p, 'button', '+ Membuka HP di kasur');
  await fill(p, 'input[aria-label="Kegiatan sehari-hari"]', 'Jalan kaki ke kantor');
  await p.keyboard.press('Enter');
  const rate = async (text, r) => (await p.waitForSelector(xp(`div[@aria-label="Nilai ${text}"]/button`, r))).click();
  await rate('Membuka HP di kasur', 'Buruk');
  await rate('Jalan kaki ke kantor', 'Baik');
  await waitText(p, '1 baik, 1 netral, 1 buruk');
  await shot(p, 'hp-kartu-skor');
  await p.click('button[aria-label="Pilihan untuk Membuka HP di kasur"]');
  await clickText(p, 'button[@role="menuitem"]', 'Hindari kebiasaan ini');
  await clickText(p, 'div[@aria-label="Kebiasaan baru"]//button[@type="submit"]', 'Tambah');
  await waitText(p, 'Sudah dilacak');
  await clickText(p, 'button', 'Selesai');
  log('Kartu skor: nilai kegiatan, lalu yang buruk menjadi kebiasaan yang dihindari');

  // 7: tinjauan bulanan
  await open(p, 'progres/jurnal');
  await (await p.waitForSelector('.review-new button')).click();
  await p.waitForSelector('#review-form textarea');
  const areas = await p.$$('#review-form textarea');
  for (const [i, t] of ['Membaca hampir tidak pernah lewat.', 'Lari sering batal karena hujan.', 'Pindahkan lari ke sore, cukup 20 menit.'].entries()) { await areas[i].click(); await p.keyboard.type(t); }
  await shot(p, 'hp-tinjauan');
  await p.click('button[form="review-form"]');
  await waitText(p, 'Pindahkan lari ke sore, cukup 20 menit.');
  log('Tinjauan bulanan tersimpan di Jurnal');

  await auth(p, true);
  await syncNow(p);
  await auth(d, false);
  await open(d, 'progres/jurnal');
  await waitText(d, 'Pindahkan lari ke sore, cukup 20 menit.');
  await shot(d, 'komputer-jurnal');
  await open(d, 'kebiasaan');
  await habitsMenu(d, 'Kartu skor');
  await waitText(d, '1 baik, 1 netral, 1 buruk');
  await shot(d, 'komputer-kartu-skor');
  await (await d.waitForSelector(xp('div[@aria-label="Nilai Bangun tidur"]/button', 'Baik'))).click();
  await d.keyboard.press('Escape');
  await (await d.waitForSelector('button[aria-label="Detail Membaca"]')).click();
  await waitText(d, 'Setelah makan malam, saya akan membaca pukul 07:00 di kursi dekat jendela, sambil minum teh hangat.');
  assert.equal(await d.$eval('.facts dd', (el) => el.textContent), '60');
  await d.keyboard.press('Escape');
  await syncNow(d);
  await syncNow(p);
  await open(p, 'kebiasaan');
  await p.waitForFunction(() => !document.querySelector('.toast'), { timeout: 15_000 });
  await habitsMenu(p, 'Kartu skor');
  await waitText(p, '2 baik, 0 netral, 1 buruk');
  await open(d, 'hari-ini');
  await waitText(d, 'Lari: ringankan dulu');
  await shot(d, 'komputer-hari-ini');
  log('Semuanya ikut ke komputer dan kembali ke HP');

  // Tawaran tinjauan di awal bulan
  const now = new Date();
  const later = await device({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, seed(), new Date(now.getFullYear(), now.getMonth() + 1, 2, 9).getTime());
  const q = later.page;
  await open(q, 'hari-ini');
  const bell = async () => (await q.waitForSelector('button[aria-label^="Perlu perhatian"].head-phone')).click();
  await bell();
  await waitText(q, 'Tiga pertanyaan singkat');
  await shot(q, 'hp-tawaran-tinjauan');
  await q.click('button[aria-label="Sembunyikan tinjauan bulanan"]');
  await q.waitForFunction(() => !document.body.innerText.includes('Tiga pertanyaan singkat'));
  await q.reload({ waitUntil: 'networkidle0' });
  await q.waitForSelector('.habit-row');
  await bell();
  await q.waitForSelector('[role=dialog]');
  assert.equal(await q.evaluate(() => document.body.innerText.includes('Tiga pertanyaan singkat')), false);
  log('Tawaran tinjauan muncul di awal bulan dan bisa disembunyikan');

  assert.deepEqual([...phone.errors, ...desktop.errors, ...later.errors], []);
  log('Tidak ada error JavaScript');
  console.log('\nE2E v1.11 LULUS');
} finally {
  await browser.close();
}
