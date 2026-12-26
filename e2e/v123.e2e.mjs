// Uji end-to-end v1.21.0 pada server sungguhan: langkah dan salat per waktu, foto yang ikut sinkron, pelacak angka,
// teman penyemangat, mode Ramadan, dan bahasa Inggris.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/v123.e2e.mjs
// SHOTS=folder menyimpan tangkapan layar.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const BASE = new URL('/', process.env.BASE_URL ?? 'http://localhost:8787/').href;
const SHOTS = process.env.SHOTS;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const log = (m) => console.log(`✓ ${m}`);
const errors = [];
const day = (n = 0) => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const habit = (id, name, more = {}) => ({ id, name, icon: 'water', color: '#2f855a', category: '', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'morning', reminder: null, archived: false, sortOrder: 1, startDate: day(-20), createdAt: 1, updatedAt: 2, deleted: false, ...more });
const stamp = Date.now();

async function device(width, state, lang = 'id') {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(12_000);
  await page.setViewport({ width, height: 844, hasTouch: width < 500 });
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.evaluate((s, l) => {
    localStorage.setItem('habit-tracker:lang', l);
    localStorage.setItem('habit-tracker:v1', JSON.stringify(s));
  }, { reviews: {}, tasks: {}, metrics: {}, habits: {}, ...state, dirtyHabits: Object.keys(state.habits ?? {}), settings: { onboarded: true, backup: 'off', ...state.settings } }, lang);
  await page.reload({ waitUntil: 'networkidle0' });
  return page;
}
const click = async (page, text, within = '') => (await page.waitForSelector(`::-p-xpath(//${within ? '*[@role="dialog"]//' : ''}button[normalize-space(.)="${text}"])`, { visible: true })).click();
const see = (page, text) => page.waitForFunction((t) => document.body.innerText.includes(t), {}, text);
const wide = async (page, where) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${where} bergeser ke samping`);
const shot = async (page, name) => {
  if (!SHOTS) return;
  await new Promise((r) => setTimeout(r, 350));
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
};
async function signIn(page, email, register) {
  await page.goto(`${BASE}#pengaturan/akun`);
  await page.waitForSelector('input[type=email]');
  if (register) await (await page.waitForSelector('::-p-xpath(//button[contains(., "Daftar")])')).click();
  await page.type('input[type=email]', email);
  await page.type('input[type=password]', 'rahasia-123');
  await page.click('form button.btn.primary');
}

try {
  const salat = habit('h2', 'Salat lima waktu', { icon: 'pray', target: 5, unit: 'waktu', timeOfDay: 'anytime', sortOrder: 2, salat: true, steps: ['Subuh', 'Dzuhur', 'Asar', 'Magrib', 'Isya'].map((text, k) => ({ k, text })) });
  const pagi = habit('h1', 'Rutinitas pagi', { target: 3, unit: 'langkah', steps: ['Minum air', 'Peregangan', 'Rapikan kasur'].map((text, k) => ({ k, text })) });
  const a = await device(320, { habits: { h1: pagi, h2: salat }, settings: { name: 'Ayu', city: 'Jakarta|-6.2|106.82' } });

  await a.waitForSelector('.habit-row');
  await wide(a, 'Hari Ini');
  await shot(a, 'hari-ini-320');
  await a.click('.habit-row .check-btn');
  await see(a, '1/3');
  log('langkah: centang mengisi langkah berikutnya, layar 320 tidak bergeser');

  await signIn(a, `e2e-a-${stamp}@contoh.id`, true);
  await see(a, 'Tersinkron');
  const png = path.join(tmpdir(), 'foto-e2e.png');
  writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
  await a.goto(`${BASE}#hari-ini`);
  await click(a, 'Tulis catatan');
  await (await a.waitForSelector('input[type=file]')).uploadFile(png);
  await a.waitForSelector('[role=dialog] img');
  await click(a, 'Simpan', 'dialog');
  await a.waitForSelector('.day-note img');
  log('foto: terpasang di catatan hari');

  await a.goto(`${BASE}#progres/angka`);
  await click(a, 'Berat badan');
  await a.waitForSelector('[role=dialog] input[placeholder="mis. 68,5"]');
  await a.type('[role=dialog] input[placeholder="mis. 68,5"]', '68,5');
  await click(a, 'Tambah', 'dialog');
  await see(a, '68,5');
  await wide(a, 'Angka');
  await shot(a, 'angka-320');
  log('pelacak angka: 68,5 tersimpan');

  await a.goto(`${BASE}#pengaturan/akun`);
  await click(a, 'Sinkronkan');
  await see(a, 'Tersinkron');
  await click(a, 'Undang teman');
  const box = await a.waitForSelector('[role=dialog] input[type=checkbox]');
  if (!(await box.evaluate((e) => e.checked))) await box.click();
  await shot(a, 'undang-320');
  await a.click('[role=dialog] button[type=submit]');
  const code = await (await a.waitForSelector('strong[aria-label^="Kode "]')).evaluate((e) => e.textContent);
  await wide(a, 'Akun');
  await shot(a, 'akun-320');

  const b = await device(390, { habits: { h9: habit('h9', 'Lari') }, settings: { name: 'Budi' } });
  await signIn(b, `e2e-b-${stamp}@contoh.id`, true);
  await see(b, 'Tersinkron');
  await click(b, 'Punya kode undangan');
  await b.waitForSelector('[role=dialog] input');
  await b.type('[role=dialog] input', code);
  await b.click('[role=dialog] button[type=submit]');
  await see(b, 'Ayu');
  await b.goto(`${BASE}#progres`);
  await (await b.waitForSelector('.screen.progress button[aria-label="Semangati Ayu"]', { visible: true })).click();
  await (await b.waitForSelector('[role=dialog] .chip')).click();
  await b.click('[role=dialog] button[type=submit]');
  await b.waitForFunction(() => !document.querySelector('[role=dialog]'));
  await shot(b, 'teman-390');
  await a.goto(`${BASE}#hari-ini`);
  await a.reload({ waitUntil: 'networkidle0' });
  await a.waitForSelector('button[aria-label="Tandai semangat sudah dibaca"]');
  await shot(a, 'semangat-320');
  log('teman: undangan dipakai, kebiasaan terlihat, semangat sampai');

  // Perangkat kedua Ayu, berbahasa Inggris: catatan, foto, angka, dan langkah harus sama.
  const c = await device(390, {}, 'en');
  await signIn(c, `e2e-a-${stamp}@contoh.id`, false);
  await see(c, 'Synced');
  await c.goto(`${BASE}#hari-ini`);
  await c.waitForSelector('.day-note img');
  await see(c, '1/3');
  await wide(c, 'Today');
  await shot(c, 'today-en-390');
  await c.goto(`${BASE}#progres/angka`);
  await see(c, '68.5');
  assert.equal(await c.evaluate(() => document.documentElement.lang), 'en');
  log('perangkat kedua berbahasa Inggris: foto, langkah, dan angka sama');

  await c.goto(`${BASE}#pengaturan/tampilan`);
  await c.waitForSelector('select[aria-label="Language"]');
  await Promise.all([c.waitForNavigation({ waitUntil: 'networkidle0' }), c.select('select[aria-label="Language"]', 'id')]);
  await see(c, 'Tampilan');
  log('ganti bahasa memuat ulang aplikasi dalam bahasa Indonesia');

  const puasa = habit('p', 'Puasa Ramadan', { role: 'puasa', startDate: day(-2), endDate: day(26), icon: 'pray' });
  const r = await device(390, { habits: { h2: salat, p: puasa }, settings: { city: 'Jakarta|-6.2|106.82', ramadan: `${day(-2)}/${day(26)}` } });
  await see(r, 'Ramadan');
  await wide(r, 'Ramadan');
  await shot(r, 'ramadan-390');
  log('mode Ramadan tampil di Hari Ini');

  assert.deepEqual(errors, []);
  console.log('\nSemua uji v1.21.0 lulus');
} catch (e) {
  for (const [i, ctx] of browser.browserContexts().entries()) for (const p of await ctx.pages()) await p.screenshot({ path: path.join(SHOTS ?? tmpdir(), `gagal-${i}.png`) }).catch(() => {});
  throw e;
} finally {
  await browser.close();
}
