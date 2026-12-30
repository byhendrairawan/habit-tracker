// Uji end-to-end fitur v1.7.0 dengan server sungguhan: tampilan minggu, isi dari kalender, libur yang
// ikut tersinkron, duplikat, jurnal, dan unggahan awal yang melebihi batas satu permintaan.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/v17.e2e.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE_URL ?? 'http://localhost:8787/';
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const email = `v17-${Date.now()}@contoh.id`;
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
  // Perangkat baru menampilkan sambutan (v1.5); lewati agar langsung ke layar Hari Ini.
  const skip = await page.$('.onboard-skip');
  if (skip) await skip.click();
  return { page, ctx, errors };
}
const xp = (sel, text) => `::-p-xpath(//${sel}[contains(normalize-space(.), "${text}")])`;
const clickText = async (page, sel, text) => (await page.waitForSelector(xp(sel, text), { timeout: 10_000 })).click();
const waitText = (page, text, timeout = 15_000) => page.waitForFunction((t) => document.body.innerText.includes(t), { timeout }, text);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function auth(page, mode) {
  await page.goto(BASE + '#pengaturan/akun', { waitUntil: 'networkidle0' });
  await page.waitForSelector('input[type=email]', { timeout: 10_000 }); // layar Pengaturan dimuat saat dibuka
  if (mode === 'register') await clickText(page, 'button', 'Daftar');
  await page.type('input[type=email]', email);
  await page.type('input[type=password]', password);
  await page.click('form button.btn.primary');
  await waitText(page, 'Masuk sebagai');
}
const syncNow = async (page) => {
  await page.goto(BASE + '#pengaturan/akun', { waitUntil: 'networkidle0' });
  await clickText(page, 'button', 'Sinkronkan');
  await waitText(page, 'Tersinkron');
};
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('habit-tracker:v1')));
const settled = async (page) => { await sleep(600); return saved(page); };

try {
  const phone = await device({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const desktop = await device({ width: 1440, height: 900 });
  const p = phone.page;

  // Riwayat panjang: 4 kebiasaan × 1.500 hari = 6.000 check-in, di atas batas 5.000 per permintaan.
  await p.evaluate(() => {
    const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const habits = {};
    const checkins = {};
    ['Lari', 'Baca', 'Air', 'Tidur'].forEach((name, i) => {
      const id = `h${i}`;
      habits[id] = { id, name, icon: 'water', color: '#1e6b47', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'anytime', reminder: null, startDate: day(-1500), archived: false, sortOrder: i, createdAt: 1, updatedAt: 1, deleted: false };
      for (let n = 1; n <= 1500; n++) checkins[`${id}:${day(-n)}`] = { id: `${id}:${day(-n)}`, habitId: id, date: day(-n), value: n === 2 && i === 0 ? 0 : 1, updatedAt: 1, deleted: n === 2 && i === 0 };
    });
    window.addEventListener('pagehide', () => localStorage.setItem('habit-tracker:v1', JSON.stringify({ habits, checkins, settings: { onboarded: true } })));
  });
  await sleep(500);
  await p.reload({ waitUntil: 'networkidle0' });
  await auth(p, 'register');
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('habit-tracker:v1')).dirtyCheckins?.length === 0, { timeout: 30_000 });
  await auth(desktop.page, 'login');
  await desktop.page.waitForFunction(() => Object.values(JSON.parse(localStorage.getItem('habit-tracker:v1')).ck ?? {}).flat().length >= 5999, { timeout: 30_000 });
  log('6.000 check-in terunggah bertahap dan sampai di komputer');

  await p.goto(BASE + '#hari-ini', { waitUntil: 'networkidle0' });
  await (await p.waitForSelector('button[aria-label="Pilihan layar Hari Ini"]')).click();
  await clickText(p, 'button[@role="menuitem"]', 'Lihat seminggu');
  await (await p.waitForSelector('button[aria-label^="Lari, "][aria-label$="belum diisi"]')).click();
  await p.waitForSelector('button[aria-label^="Lari, "].wk.done');
  assert.equal((await settled(p)).ck.h0.at(-1)[1], 1);
  log('Tampilan minggu: ketuk kotak untuk mengisi');
  await p.evaluate(() => [...document.querySelectorAll('.toast button')].at(-1)?.click()); // toast urungkan menutupi menu di atas
  await p.waitForFunction(() => !document.querySelector('.toast'));

  await (await p.waitForSelector('button[aria-label="Pilihan layar Hari Ini"]')).click();
  await clickText(p, 'button', 'Mulai libur');
  await p.waitForSelector('#holiday-form');
  await p.click('button[form="holiday-form"]');
  await waitText(p, 'Sedang libur');
  await syncNow(p);
  await syncNow(desktop.page);
  await desktop.page.goto(BASE + '#hari-ini', { waitUntil: 'networkidle0' });
  await waitText(desktop.page, 'Sedang libur');
  await waitText(desktop.page, 'Hari sempurna');
  await clickText(desktop.page, 'button', 'Akhiri');
  await waitText(desktop.page, '1 dari 4');
  log('Libur ikut ke komputer dan bisa diakhiri dari sana');

  const d = desktop.page;
  await d.goto(BASE + '#kebiasaan', { waitUntil: 'networkidle0' });
  await (await d.waitForSelector('button[aria-label="Detail Lari"]')).click();
  await d.waitForFunction(() => document.querySelector('.side .d-name')?.textContent === 'Lari'); // di layar lebar rinciannya di kolom kanan
  const missedDay = await d.evaluate(() => { const x = new Date(); x.setDate(x.getDate() - 2); return { n: String(x.getDate()), prev: x.getMonth() !== new Date().getMonth() }; });
  if (missedDay.prev) await d.click('.side button[aria-label="Bulan sebelumnya"]');
  await (await d.waitForSelector(`::-p-xpath(//aside//button[contains(@class,"ce") and normalize-space(.)="${missedDay.n}"])`)).click();
  await waitText(d, 'Lari selesai');
  await d.keyboard.press('Escape');
  log('Hari yang terlupa diisi dari kalender kebiasaan');

  await d.click('button[aria-label="Pilihan untuk Baca"]');
  await clickText(d, 'button', 'Duplikat');
  await d.waitForSelector('#habit-form input');
  assert.equal(await d.$eval('#habit-form input', (e) => e.value), 'Baca (salinan)');
  await d.keyboard.press('Escape');
  await d.goto(BASE + '#progres/jurnal', { waitUntil: 'networkidle0' });
  await waitText(d, 'Jurnal dan suasana hati');
  log('Duplikat dan jurnal tampil');

  assert.deepEqual([...phone.errors, ...desktop.errors], []);
  log('Tidak ada error JavaScript');
  console.log('\nE2E v1.7 LULUS');
} finally {
  await browser.close();
}
