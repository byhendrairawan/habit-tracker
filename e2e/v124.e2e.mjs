// Uji end-to-end v1.24.0: tata letak di jendela komputer berukuran sedang (dengan tetikus) dan perbaikan kecil.
// - Panel Pagi/Siang/Malam tidak dibagi tiga bila kolomnya sempit, sehingga nama kebiasaan tidak terpotong per huruf.
// - Empat ringkasan di atas menjadi 2 x 2 bila kolomnya sempit.
// - Pesan (toast) tidak menutupi tombol di kaki dialog.
// - "Berikutnya" menunjuk kebiasaan berikut sesuai urutan di layar.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/v124.e2e.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const BASE = new URL('/', process.env.BASE_URL ?? 'http://localhost:8787/').href;
// Tetikus: tanpa ini Chrome tanpa layar melaporkan (hover: none) seperti layar sentuh.
const MOUSE = '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4';
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox', MOUSE] });
const log = (m) => console.log(`✓ ${m}`);
const errors = [];
const day = (n = 0) => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const habit = (id, name, timeOfDay, sortOrder, more = {}) => ({ id, name, icon: 'water', color: '#2f855a', category: '', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay, reminder: null, archived: false, sortOrder, startDate: day(-20), createdAt: 1, updatedAt: 2, deleted: false, ...more });
const habits = Object.fromEntries([
  habit('a', 'Salat subuh berjamaah', 'morning', 1),
  habit('b', 'Minum air 8 gelas', 'anytime', 2, { target: 8, unit: 'gelas' }),
  habit('c', 'Membaca 10 halaman', 'evening', 3),
  habit('d', 'Jalan kaki 30 menit', 'afternoon', 4),
  habit('e', 'Menabung', 'evening', 5),
  habit('f', 'Olahraga pagi', 'morning', 6),
].map((h) => [h.id, h]));

async function open(width, height) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(12_000);
  await page.setViewport({ width, height });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.evaluateOnNewDocument((s) => { if (!localStorage.getItem('habit-tracker:v1')) localStorage.setItem('habit-tracker:v1', s); },
    JSON.stringify({ habits, checkins: {}, reviews: {}, tasks: {}, metrics: {}, settings: { onboarded: true, backup: 'off' } }));
  await page.goto(`${BASE}#hari-ini`, { waitUntil: 'load' });
  await page.waitForSelector('.panels .habit-row');
  return { page, ctx };
}

const columns = (page) => page.$eval('.panels', (el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
const narrowest = (page) => page.$$eval('.panels .habit-row .habit-name, .panels .habit-row strong', (els) => Math.min(...els.map((e) => e.getBoundingClientRect().width)));

try {
  // Ukuran jendela Habitku di Windows saat pertama dibuka (1280) dan laptop kecil.
  for (const [w, h] of [[900, 600], [1100, 700], [1280, 820], [1366, 768]]) {
    const { page, ctx } = await open(w, h);
    assert.equal(await columns(page), 2, `${w}px: panel waktu harus dua kolom`);
    const name = await narrowest(page);
    assert.ok(name >= 90, `${w}px: nama kebiasaan hanya selebar ${Math.round(name)}px`);
    if (await page.$('.glance')) {
      const cols = await page.$eval('.glance', (el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
      assert.equal(cols, 2, `${w}px: ringkasan atas harus 2 x 2`);
    }
    await ctx.close();
  }
  log('jendela sedang: panel dua kolom dan nama kebiasaan terbaca');

  // Layar lebar tetap tiga panel berdampingan.
  {
    const { page, ctx } = await open(1600, 900);
    assert.equal(await columns(page), 3, '1600px: panel waktu harus tiga kolom');
    await ctx.close();
  }
  log('layar lebar: tiga panel waktu');

  // Pesan "selesai" lalu dialog Tambah: kaki dialog harus tetap bisa diklik.
  {
    const { page, ctx } = await open(1280, 800);
    await (await page.waitForSelector('.panels .habit-row .check-btn')).click();
    await page.waitForSelector('.toast');
    const next = await page.$eval('.glance', (el) => el.innerText);
    assert.match(next, /Berikutnya: Olahraga pagi/, '"Berikutnya" harus mengikuti urutan di layar (Pagi lebih dulu)');
    await (await page.waitForSelector('.head-add', { visible: true })).click();
    await page.waitForSelector('.modal:not(.page) .modal-foot');
    await new Promise((r) => setTimeout(r, 300));
    const gap = await page.evaluate(() => document.querySelector('.toast').getBoundingClientRect().top - document.querySelector('.modal:not(.page)').getBoundingClientRect().bottom);
    assert.ok(gap >= 0, `pesan menutupi dialog ${Math.round(-gap)}px`);
    await ctx.close();
  }
  log('pesan tidak menutupi dialog, "Berikutnya" mengikuti urutan layar');

  assert.deepEqual(errors, [], 'galat halaman');
  console.log('v1.24.0 lulus.');
} finally {
  await browser.close();
}
