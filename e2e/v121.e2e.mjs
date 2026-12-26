// Uji end-to-end v1.19.0: menghapus cadangan dan kategori bisa diurungkan, impor menyebut kebiasaan yang sudah dihapus,
// dan dua tab yang terbuka bersamaan tidak membuat sinkron menggantung.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/v121.e2e.mjs
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const BASE = new URL('/', process.env.BASE_URL ?? 'http://localhost:8787/').href;
const SHOTS = process.env.SHOT_DIR;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const log = (m) => console.log(`✓ ${m}`);
const errors = [];
const habit = (id, name) => ({ id, name, icon: 'water', color: '#2f855a', category: 'Kesehatan', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'anytime', reminder: null, archived: false, sortOrder: 0, startDate: '2026-01-01', createdAt: 1, updatedAt: 1, deleted: false });
const file = path.join(tmpdir(), 'habitku-lama.json');
writeFileSync(file, JSON.stringify({ app: 'habit-tracker', version: 1, exportedAt: Date.now(), habits: [habit('h1', 'Minum air'), habit('h2', 'Jalan pagi')], checkins: [] }));

try {
  for (const [size, width, height] of [['hp', 390, 844], ['pc', 1280, 820]]) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(10_000);
    await page.setViewport({ width, height, deviceScaleFactor: 2 });
    const shot = async (n) => { if (SHOTS) { await new Promise((r) => setTimeout(r, 400)); await page.screenshot({ path: `${SHOTS}/${n}-${size}.png` }); } };
    const press = async (sel) => (await page.waitForSelector(sel)).evaluate((b) => b.click());
    const click = (text) => press(`::-p-xpath(//button[contains(normalize-space(.), "${text}")])`);
    const waitText = (t) => page.waitForFunction((x) => document.body.innerText.includes(x), {}, t);
    const waitGone = (sel) => page.waitForFunction((x) => !document.querySelector(x), {}, sel);
    const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'layar bergeser ke samping');

    await page.goto(BASE, { waitUntil: 'networkidle0' });
    await page.evaluate((h1, h2) => localStorage.setItem('habit-tracker:v1', JSON.stringify({ habits: { h1, h2: { ...h2, deleted: true, updatedAt: 9 } }, reviews: {}, tasks: {}, settings: { onboarded: true, backup: 'off' } })), habit('h1', 'Minum air'), habit('h2', 'Jalan pagi'));
    await page.goto(`${BASE}#pengaturan/cadangan`);
    await page.reload({ waitUntil: 'networkidle0' });

    await click('Cadangkan sekarang');
    await press('button[aria-label^="Hapus cadangan"]');
    await waitGone('button[aria-label^="Hapus cadangan"]');
    await waitText('dihapus');
    await shot('cadangan-dihapus');
    await click('Urungkan');
    await page.waitForSelector('button[aria-label^="Hapus cadangan"]');
    log(`${size}: cadangan yang dihapus bisa dikembalikan`);

    await (await page.$('input[accept="application/json,.json"]')).uploadFile(file);
    await waitText('1 kebiasaan tidak ikut kembali');
    await fits();
    await shot('impor');
    await click('Pulihkan dari berkas');
    await waitText('Pulihkan data?');
    await page.$$eval('.modal .btn.primary', (b) => b.at(-1).click());
    await page.waitForFunction(() => { const s = JSON.parse(localStorage.getItem('habit-tracker:v1')); return s.habits.h2.deleted === false; });
    log(`${size}: kebiasaan yang dihapus kembali lewat berkas`);

    await page.goto(`${BASE}#kebiasaan`);
    await waitText('Jalan pagi');
    await press('button[aria-label="Pilihan layar Kebiasaan"]');
    await press('::-p-xpath(//*[@role="menuitem"][contains(., "Kategori")])');
    await press('button[aria-label="Hapus Kesehatan"]');
    await waitGone('button[aria-label="Hapus Kesehatan"]');
    await shot('kategori-dihapus');
    await click('Urungkan');
    await page.waitForSelector('button[aria-label="Hapus Kesehatan"]');
    assert.match(await page.$$eval('.cat-manage li', (l) => l.map((x) => x.textContent).find((t) => t.startsWith('Kesehatan'))), /2 kebiasaan/);
    await fits();
    log(`${size}: kategori kembali beserta 2 kebiasaannya`);
    await ctx.close();
  }

  // Dua tab satu akun: tab kedua menyimpan selagi tab pertama menunggu jawaban server.
  const ctx = await browser.createBrowserContext();
  const [a, b] = [await ctx.newPage(), await ctx.newPage()];
  const cred = { email: `v121-${Date.now()}@contoh.id`, password: 'rahasia-123' };
  const { token } = await (await fetch(`${BASE}api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cred) })).json();
  await b.goto(BASE, { waitUntil: 'networkidle0' });
  await b.evaluate((h1, t, email) => localStorage.setItem('habit-tracker:v1', JSON.stringify({ habits: { h1 }, dirtyHabits: ['h1'], reviews: {}, tasks: {}, auth: { server: '', token: t, email }, settings: { onboarded: true, backup: 'off' } })), habit('h1', 'Minum air'), token, cred.email);
  await b.reload({ waitUntil: 'networkidle0' });
  await a.setRequestInterception(true);
  let held = 0;
  a.on('request', (r) => {
    if (!r.url().endsWith('/api/sync') || held++) return void r.continue();
    void b.evaluate(() => { const k = 'habit-tracker:v1'; const s = JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify({ ...s, lastBackupAt: 1 })); }).then(() => new Promise((ok) => setTimeout(ok, 300))).then(() => r.continue());
  });
  await a.goto(`${BASE}#pengaturan/akun`, { waitUntil: 'networkidle0' });
  await a.waitForFunction(() => /Tersinkron/.test(document.body.innerText), { timeout: 10_000 });
  assert.ok(held >= 1);
  log('dua tab: sinkron selesai walau tab lain menyimpan di tengahnya');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
