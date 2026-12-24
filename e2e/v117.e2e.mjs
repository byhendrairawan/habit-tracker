// Uji end-to-end v1.14.3 dengan server sungguhan: sesi yang berakhir terlihat di HP, masuk lagi tidak menghilangkan catatan,
// dan pengingat pertama meminta izin.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/v117.e2e.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const BASE = new URL('/', process.env.BASE_URL ?? 'http://localhost:8787/').href;
const SHOTS = process.env.SHOT_DIR;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const cred = { email: `v117-${Date.now()}@contoh.id`, password: 'rahasia-123' };
const log = (m) => console.log(`✓ ${m}`);
const errors = [];
const post = async (path, body, token) => {
  const r = await fetch(`${BASE}api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) });
  assert.ok(r.ok, `${path}: ${r.status}`);
  return r.json();
};
try {
  const ctx = await browser.createBrowserContext();
  await ctx.overridePermissions(BASE, ['notifications']);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(10_000);
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  const shot = (n) => SHOTS && page.screenshot({ path: `${SHOTS}/${n}.png` });
  const button = (text) => page.waitForSelector(`::-p-xpath(//button[contains(normalize-space(.), "${text}")])`);
  const click = async (text) => (await button(text)).evaluate((b) => b.click());
  const waitText = (t) => page.waitForFunction((x) => document.body.innerText.includes(x), {}, t);
  const saved = (fn) => page.waitForFunction(fn, { polling: 100 });

  const other = await post('auth/register', cred);
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.evaluate(({ email }, token) => {
    const day = new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10);
    localStorage.setItem('habit-tracker:v1', JSON.stringify({
      habits: { h1: { id: 'h1', name: 'Minum air', icon: 'water', color: '#2f855a', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'anytime', reminder: null, archived: false, sortOrder: 0, startDate: day, createdAt: 1, updatedAt: 1, deleted: false } },
      dirtyHabits: ['h1'], auth: { server: '', token, email }, settings: { onboarded: true },
    }));
  }, cred, (await post('auth/login', cred)).token);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('.habit-row');
  await post('sessions/revoke-others', {}, other.token);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await waitText('Sesi akun berakhir.');
  await shot('sesi-berakhir');
  await page.click('.habit-row .habit-main'); // dicentang selagi keluar
  log('sesi yang berakhir terlihat di Hari Ini');

  await click('Masuk lagi');
  await page.waitForSelector('input[type=password]');
  assert.equal(await page.$eval('input[type=email]', (e) => e.value), cred.email);
  await shot('masuk-lagi');
  await page.type('input[type=password]', cred.password);
  await page.$eval('form.form button.btn.primary', (b) => b.click());
  await waitText('Masuk sebagai');
  await page.waitForFunction(() => /Tersinkron/.test(document.querySelector('.sync-line')?.textContent ?? ''));
  const got = await post('sync', { cursor: 0 }, other.token);
  assert.equal(got.checkins.length, 1);
  assert.equal(got.habits.length, 1);
  log('masuk lagi: catatan selama keluar ikut terkirim');

  await page.goto(`${BASE}#hari-ini`, { waitUntil: 'networkidle0' });
  assert.equal(await page.$('.strip.ended'), null);
  await page.$eval('.tab-fab', (b) => b.click()); // transisi layar bisa masih menutupi tombol
  await page.$eval('.fab-menu [role=menuitem]', (b) => b.click());
  await page.waitForSelector('[role=dialog]');
  await page.$$eval('[role=dialog] button', (b) => b.find((x) => /Tambah jam/.test(x.textContent))?.click());
  await saved(() => JSON.parse(localStorage.getItem('habit-tracker:v1') ?? '{}').settings?.reminders === true);
  log('jam pengingat pertama menyalakan pengingat');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
