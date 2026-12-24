// Uji end-to-end "Lupa PIN" (v1.14.2) dengan server sungguhan: PIN baru lewat kata sandi akun dan kode pemulihan,
// lalu Kosongkan perangkat, yang cadangannya hanya terbuka dengan PIN lama.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/v116.e2e.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const BASE = new URL('/', process.env.BASE_URL ?? 'http://localhost:8787/').href;
const SHOTS = process.env.SHOT_DIR;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const email = `v116-${Date.now()}@contoh.id`;
const PASSWORD = 'rahasia-123';
const log = (m) => console.log(`✓ ${m}`);
const errors = [];
const page = await (await browser.createBrowserContext()).newPage();
page.on('pageerror', (e) => errors.push(e.message));
page.setDefaultTimeout(10_000);
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });

const DIALOG = '[role=dialog]:not(.lock-screen)';
const xp = (sel, text) => `::-p-xpath(//${sel}[contains(normalize-space(.), "${text}")])`;
// Klik lewat DOM: toast di atas layar HP bisa menutupi tombol.
const click = async (text) => (await page.waitForSelector(xp('button', text))).evaluate((b) => b.click());
/** Tombol utama di dialog teratas. */
const confirm = (kind = 'primary') => page.$$eval(`${DIALOG} button.btn.${kind}`, (b) => b.at(-1).click());
const waitText = (t) => page.waitForFunction((x) => document.body.innerText.includes(x), {}, t);
const open = (hash) => page.goto(`${BASE}#${hash}`, { waitUntil: 'networkidle0' });
const reload = () => page.reload({ waitUntil: 'networkidle0' });
const shot = (n) => SHOTS && page.screenshot({ path: `${SHOTS}/${n}.png` });
/** Isi kolom teks di dialog, berurutan. */
const fill = async (...values) => {
  const boxes = await page.$$(`${DIALOG} input:not([type=checkbox])`);
  for (const [i, v] of values.entries()) {
    await boxes[i].focus();
    await boxes[i].evaluate((e) => e.select());
    await page.keyboard.type(v);
  }
};
const fillPins = async (pin) => {
  await fill(pin);
  await page.waitForFunction((s) => document.querySelectorAll(`${s} input[type=password]`).length === 2, {}, DIALOG);
  await fill(pin, pin);
};
const forgot = async () => {
  await reload();
  await page.waitForSelector('.lock-screen');
  await click('Lupa PIN?');
};
const newPin = async (pin) => {
  await waitText('PIN baru');
  await fillPins(pin);
  await click('Simpan PIN');
  await waitText('Buka aplikasi');
  const code = await page.$eval('.codes code', (e) => e.textContent);
  await click('Buka aplikasi');
  await page.waitForFunction(() => !document.querySelector('.lock-screen'));
  return code;
};
const files = () => page.evaluate(() => new Promise((res, rej) => {
  const r = indexedDB.open('habit-backups', 1);
  r.onerror = () => rej(r.error);
  r.onsuccess = () => {
    const q = r.result.transaction('files').objectStore('files').getAll();
    q.onsuccess = () => {
      r.result.close();
      res(q.result);
    };
  };
}));

try {
  const res = await fetch(new URL('/api/auth/register', BASE), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) });
  const { token } = await res.json();
  const d = new Date();
  const T = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const h = { id: 'a', name: 'Menulis jurnal rahasia', icon: 'write', color: '#2f855a', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'anytime', reminder: null, startDate: T, archived: false, deleted: false, sortOrder: 1, createdAt: 1, updatedAt: 1 };
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.evaluate((s) => localStorage.setItem('habit-tracker:v1', s), JSON.stringify({
    settings: { onboarded: true, updateCheck: false, backup: 'off' }, habits: { a: h }, dirtyHabits: ['a'], auth: { token, email, server: new URL(BASE).origin },
  }));
  await reload();

  await open('pengaturan/cadangan');
  await click('Cadangkan sekarang');
  await waitText('Cadangan dibuat');
  await open('pengaturan/lainnya');
  await click('Aktifkan');
  await waitText('Aktifkan kunci aplikasi');
  await fillPins('2468');
  await confirm();
  await waitText('Sudah saya catat');
  const first = await page.$eval('.codes code', (e) => e.textContent);
  await shot('kode');
  await click('Sudah saya catat');
  log('mengaktifkan kunci memberi kode pemulihan');

  await forgot();
  await waitText('Kata sandi akun');
  await shot('lupa-pin');
  await click('Kata sandi akun');
  await waitText('Kata sandi untuk');
  await fill(PASSWORD);
  await confirm();
  const second = await newPin('1357');
  assert.notEqual(second, first);
  await open('hari-ini');
  await waitText('Menulis jurnal rahasia');
  log('kata sandi akun: PIN baru, data tetap ada');

  await forgot();
  await click('Kode pemulihan PIN');
  await page.waitForSelector('input[placeholder="XXXXX-XXXXX"]');
  await fill(second);
  await confirm();
  await newPin('8642');
  await waitText('Menulis jurnal rahasia');
  log('kode pemulihan: PIN baru, data tetap ada');

  await forgot();
  await click('Kosongkan perangkat');
  await waitText('Kosongkan perangkat?');
  await shot('kosongkan');
  await confirm('danger');
  await page.waitForFunction(() => !document.querySelector('.lock-screen'));
  const saved = await files();
  assert.ok(saved.length >= 2, `cadangan: ${saved.length}`);
  for (const f of saved) assert.ok(f.includes('"sealed":1') && !f.includes('jurnal'), 'cadangan masih terbaca');
  await reload();
  assert.ok(!(await page.evaluate(() => JSON.stringify({ ...localStorage }))).includes('jurnal'), 'penyimpanan lokal masih berisi catatan');
  log(`perangkat kosong, ${saved.length} cadangan terkunci`);

  await open('pengaturan/cadangan');
  await click('Pulihkan');
  await waitText('Cadangan terkunci');
  await fill('1111');
  await confirm();
  await waitText('PIN atau kode tidak cocok');
  await shot('cadangan-terkunci');
  await fill('8642');
  await confirm();
  await waitText('Pulihkan data?');
  await confirm();
  await waitText('Data dipulihkan');
  await open('hari-ini');
  await waitText('Menulis jurnal rahasia');
  assert.deepEqual(errors, []);
  log('PIN lama memulihkan catatan');
  console.log('Semua uji v1.14.2 lulus.');
} finally {
  await browser.close();
}
