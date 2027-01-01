// Uji end-to-end fitur v1.27 di HP 360px dan layar lebar 1366px, Tenang dan Ceria.
// - Tanggal Hijriah: mati sampai dinyalakan di Pengaturan, lalu tampil di bawah judul Hari Ini tanpa membuat halaman bergeser ke samping.
// - Penghitung: dibuka dari menu kebiasaan berhitungan, tiap ketukan menambah satu, Spasi dan Backspace di komputer,
//   hitungan tersimpan setelah jeda dan saat ditutup, dan Urungkan di pesan mengembalikan hitungan awal.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/v127.e2e.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const BASE = new URL('/', process.env.BASE_URL ?? 'http://localhost:8787/').href;
const TOUCH = '--blink-settings=primaryHoverType=1,availableHoverTypes=1,primaryPointerType=2,availablePointerTypes=2';
const MOUSE = '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4';
const launch = (b) => puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox', b] });
const touch = await launch(TOUCH), mouse = await launch(MOUSE);
const log = (m) => console.log(`✓ ${m}`);
const errors = [];
const day = (n = 0) => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const T = day();
const mk = (id, name, over = {}) => ({ id, name, icon: 'pray', color: '#14857a', category: 'Ibadah', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'morning', kind: 'build', reminder: null, archived: false, sortOrder: 0, startDate: day(-5), createdAt: 1, updatedAt: 2, deleted: false, ...over });
const habits = { z: mk('z', 'Zikir pagi', { target: 100 }), w: mk('w', 'Minum air', { icon: 'water', target: 8, unit: 'gelas', timeOfDay: 'anytime', sortOrder: 1 }), s: mk('s', 'Sedekah', { sortOrder: 2 }) };
const checkins = { [`z:${T}`]: { id: `z:${T}`, habitId: 'z', date: T, value: 10, updatedAt: 2, deleted: false } };
const seed = (look, extra = {}) => JSON.stringify({ habits, checkins, reviews: {}, tasks: {}, metrics: {}, settings: { onboarded: true, backup: 'off', look, theme: 'light', ...extra } });

async function open(width, height, hash, look, browser, extra) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(12_000);
  await page.setViewport({ width, height });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.evaluateOnNewDocument((s) => { if (!localStorage.getItem('habit-tracker:v1')) localStorage.setItem('habit-tracker:v1', s); }, seed(look, extra));
  await page.goto(`${BASE}${hash}`, { waitUntil: 'load' });
  await page.waitForSelector('main .screen');
  await new Promise((r) => setTimeout(r, 400));
  return { page, ctx };
}
const stored = (page, id) => page.evaluate((k) => JSON.parse(localStorage.getItem('habit-tracker:v1')).checkins?.[k]?.value ?? null, `${id}:${T}`);
const valueOf = async (page, id) => {
  // Check-in disimpan ringkas (ck) di localStorage: baca lewat teks baris kebiasaannya.
  const v = await stored(page, id);
  if (v !== null) return v;
  return page.$eval(`[data-id="${id}"] .habit-sub`, (el) => Number((el.textContent.match(/^([\d.]+)\//) ?? [, 'NaN'])[1].replace('.', '')));
};
const clickMenu = async (page, rowId, text) => {
  await page.click(`[data-id="${rowId}"] .menu-wrap > button`);
  await page.waitForSelector('[role=menuitem]');
  const items = await page.$$('[role=menuitem]');
  for (const it of items) if ((await it.evaluate((e) => e.textContent)).includes(text)) return it.click();
  throw new Error(`menu "${text}" tidak ada`);
};
const menuHas = async (page, rowId, text) => {
  await page.click(`[data-id="${rowId}"] .menu-wrap > button`);
  await page.waitForSelector('[role=menuitem]');
  const has = (await page.$$eval('[role=menuitem]', (els) => els.map((e) => e.textContent))).some((t) => t.includes(text));
  await page.keyboard.press('Escape');
  return has;
};

try {
  // Tanggal Hijriah mati sampai dinyalakan.
  for (const [w, h, browser] of [[360, 760, touch], [1366, 800, mouse]]) {
    for (const look of ['tenang', 'ceria']) {
      const { page, ctx } = await open(w, h, '#hari-ini', look, browser);
      assert.equal(await page.$('.hijri-line'), null, `${w}px ${look}: tanggal Hijriah tampil sebelum dinyalakan`);
      await page.goto(`${BASE}#pengaturan/tampilan`, { waitUntil: 'load' });
      await page.waitForSelector('[data-set="hijri"] input');
      await page.click('[data-set="hijri"] input');
      await page.waitForSelector('[data-set="hijriadjust"] select');
      await page.select('[data-set="hijriadjust"] select', '-1');
      await page.goto(`${BASE}#hari-ini`, { waitUntil: 'load' });
      await page.waitForSelector('.hijri-line');
      const text = await page.$eval('.hijri-line', (el) => el.textContent);
      assert.match(text, /^\d{1,2} [A-Z][a-z]+ 14\d\d H/, `${w}px ${look}: isi baris Hijriah "${text}"`);
      const box = await page.$eval('.hijri-line', (el) => { const r = el.getBoundingClientRect(); return { top: r.top, h: r.height }; });
      const head = await page.$eval('.screen-head', (el) => el.getBoundingClientRect().bottom);
      assert.ok(box.top >= head - 1 && box.h < 80, `${w}px ${look}: baris Hijriah tidak di bawah judul (${JSON.stringify(box)})`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${w}px ${look}: halaman bergeser ke samping`);
      await ctx.close();
    }
  }
  log('Tanggal Hijriah: dinyalakan di Pengaturan, tampil di bawah judul Hari Ini (360 dan 1366px, Tenang dan Ceria)');

  // Penghitung di HP: ketuk, simpan setelah jeda, Urungkan.
  {
    const { page, ctx } = await open(360, 760, '#hari-ini', 'tenang', touch);
    assert.ok(!(await menuHas(page, 's', 'Penghitung')), 'Penghitung ditawarkan untuk kebiasaan sekali centang');
    await clickMenu(page, 'z', 'Penghitung');
    await page.waitForSelector('.tally-pad');
    for (let i = 0; i < 23; i++) await page.tap('.tally-pad');
    assert.equal((await page.$eval('.tally-num', (e) => e.textContent)).trim(), '33');
    await new Promise((r) => setTimeout(r, 1000));
    assert.equal(await valueOf(page, 'z'), 33, 'hitungan belum tersimpan setelah jeda');
    const pad = await page.$eval('.tally-pad', (el) => { const r = el.getBoundingClientRect(); return { w: r.width, left: r.left, right: r.right }; });
    assert.ok(pad.w >= 240 && pad.left >= 0 && pad.right <= 360, `lingkaran penghitung tidak muat di 360px: ${JSON.stringify(pad)}`);
    await page.tap('.tally .focus-go');
    await page.waitForSelector('.tally', { hidden: true });
    const undo = await page.waitForSelector('xpath/.//button[normalize-space()="Urungkan"]');
    await undo.click();
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(await valueOf(page, 'z'), 10, 'Urungkan tidak mengembalikan hitungan awal');
    await ctx.close();
  }
  log('Penghitung di HP: 23 ketukan jadi 33, tersimpan setelah jeda, Urungkan kembali ke 10');

  // Penghitung di komputer: keyboard dan target tercapai.
  {
    const { page, ctx } = await open(1366, 800, '#hari-ini', 'ceria', mouse);
    await clickMenu(page, 'w', 'Penghitung');
    await page.waitForSelector('.tally-pad');
    assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('tally-pad')), true, 'fokus tidak di lingkaran penghitung');
    for (let i = 0; i < 9; i++) await page.keyboard.press('Space');
    await page.keyboard.press('Backspace');
    assert.equal((await page.$eval('.tally-num', (e) => e.textContent)).trim(), '8');
    assert.ok(await page.$('.tally.done'), 'target 8 gelas tidak ditandai tercapai');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.tally', { hidden: true });
    assert.equal(await valueOf(page, 'w'), 8, 'hitungan tidak tersimpan saat ditutup dengan Escape');
    assert.ok(await page.$('[data-id="w"].is-done'), 'Minum air belum selesai setelah 8 gelas');
    await ctx.close();
  }
  log('Penghitung di komputer: Spasi dan Backspace, target tercapai, tersimpan saat Escape');

  assert.deepEqual(errors, [], `galat di halaman: ${errors.join(' | ')}`);
} finally {
  await touch.close();
  await mouse.close();
}
