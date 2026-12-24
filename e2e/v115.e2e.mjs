// Uji end-to-end hitungan dua perangkat saat jaringan buruk: sebagian permintaan gagal, sebagian jawabannya hilang
// padahal server sudah mencatat, dan ketukan tetap masuk selama sinkron berjalan. Jumlah akhirnya harus sama persis dengan ketukan.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/v115.e2e.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const BASE = new URL('/', process.env.BASE_URL ?? 'http://localhost:8787/').href;
const TAPS = 60;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const email = `v115-${Date.now()}@contoh.id`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const post = async (path, body) => {
  const res = await fetch(new URL(path, BASE), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  assert.ok(res.ok, `${path}: ${res.status}`);
  return res.json();
};
const d = new Date();
const T = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const air = { id: 'air', name: 'Air', icon: 'water', color: '#2f855a', frequency: { kind: 'daily' }, target: 5000, step: 1, unit: 'gelas', timeOfDay: 'anytime', reminder: null, startDate: T, archived: false, deleted: false, sortOrder: 1, createdAt: 1, updatedAt: 1 };

let flaky = true;
let lost = 0;
let dropped = 0;
const errors = [];

async function device({ token }) {
  let sent = 0;
  const page = await (await browser.createBrowserContext()).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.evaluate((s) => localStorage.setItem('habit-tracker:v1', s), JSON.stringify({
    settings: { onboarded: true, updateCheck: false, backup: 'off' },
    habits: { air }, dirtyHabits: ['air'], auth: { token, email, server: new URL(BASE).origin },
  }));
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on('request', async (req) => {
    if (!req.url().endsWith('/api/sync') || req.method() !== 'POST') return req.continue();
    const turn = flaky ? sent++ % 4 : -1; // giliran tetap: 1 gagal, 1 jawabannya hilang, 2 lancar
    try {
      if (turn === 0) { dropped++; return await req.abort(); }
      const res = await fetch(req.url(), { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: req.postData() });
      const body = await res.text();
      await wait(Math.random() * 400);
      if (turn === 1) { lost++; return await req.abort(); }
      await req.respond({ status: res.status, contentType: 'application/json', body });
    } catch {
      /* halaman dimuat ulang saat permintaan berjalan: jawabannya memang hilang */
    }
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  return page;
}
const count = (page) => page.evaluate(() => Number(document.querySelector('.habit-row').innerText.match(/([\d.]+)\/5/)[1].replace('.', '')));

try {
  const pages = [await device(await post('/api/auth/register', { email, password: 'rahasia-123' })), await device(await post('/api/auth/login', { email, password: 'rahasia-123' }))];
  await Promise.all(pages.map(async (page) => {
    for (let i = 0; i < TAPS; i++) {
      await (await page.waitForSelector('button.habit-main')).evaluate((b) => b.click());
      await wait(Math.random() * 400);
      if (i % 20 === 19) await page.reload({ waitUntil: 'domcontentloaded' });
    }
  }));
  flaky = false;
  for (let i = 0; i < 4; i++) for (const page of pages) {
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await wait(1500);
  }
  assert.ok(lost > 0 && dropped > 0, 'gangguan jaringan tidak terjadi');
  assert.deepEqual([await count(pages[0]), await count(pages[1])], [TAPS * 2, TAPS * 2]);
  assert.deepEqual(errors, []);
  console.log(`✓ ${TAPS * 2} ketukan di dua perangkat tercatat tepat (${dropped} permintaan gagal, ${lost} jawaban hilang)`);
} finally {
  await browser.close();
}
