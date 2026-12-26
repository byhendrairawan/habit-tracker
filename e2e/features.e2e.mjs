// Uji end-to-end fitur v1.3.0 dengan server sungguhan: kebiasaan "hindari", total mingguan,
// setiap N hari, pengingat ganda, kategori, catatan & suasana hati (ikut tersinkron), tantangan,
// lencana, kartu rekap, dan ekspor CSV.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/features.e2e.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const BASE = process.env.BASE_URL ?? 'http://localhost:8787/';
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const email = `fitur-${Date.now()}@contoh.id`;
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
async function newHabit(page, name, setup) {
  await page.goto(BASE + '#hari-ini', { waitUntil: 'networkidle0' });
  await page.keyboard.press('n');
  await page.waitForSelector('#habit-form input');
  await page.type('#habit-form input', name);
  await setup?.();
  await page.click('button[form="habit-form"]');
  await page.waitForFunction(() => !document.querySelector('#habit-form'));
}

try {
  const phone = await device({ width: 390, height: 844, isMobile: true, hasTouch: true });
  const desktop = await device({ width: 1440, height: 900 });
  const p = phone.page;
  await auth(p, 'register');

  // 1. Kebiasaan dihindari
  await newHabit(p, 'Tidak merokok', async () => {
    await clickText(p, 'button', 'Hindari kebiasaan');
    await clickText(p, 'summary', 'Opsi lain');
    await clickText(p, 'form[@id="habit-form"]//button', 'Kesehatan');
  });
  await waitText(p, 'Bersih hari ini');
  await p.click('button[aria-label="Catat kejadian Tidak merokok"]');
  await waitText(p, 'Terjadi 1× hari ini');
  await clickText(p, 'button', 'Urungkan');
  await waitText(p, 'Bersih hari ini');
  log('Hindari: bersih secara default, catat kejadian, lalu urungkan');

  // 2. Total mingguan
  await newHabit(p, 'Olahraga mingguan', async () => {
    await clickText(p, 'button', 'Per minggu');
    await clickText(p, 'button', 'Total mingguan');
    await clickText(p, 'summary', 'Opsi lain');
    const replace = async (sel, v) => {
      await p.focus(sel);
      await p.keyboard.down('Control');
      await p.keyboard.press('a');
      await p.keyboard.up('Control');
      await p.keyboard.type(v);
    };
    await replace('input[inputmode="decimal"]', '150');
    await replace('input[list="units"]', 'menit');
    await clickText(p, 'form[@id="habit-form"]//button', 'Kebugaran');
  });
  await waitText(p, '0/150 menit minggu ini');
  await p.click('button[aria-label="Tambah 5 menit untuk Olahraga mingguan"]');
  await waitText(p, '5/150 menit minggu ini');
  log('Total mingguan: progres dihitung per minggu');

  // 3. Setiap N hari + 2 jam pengingat + tantangan
  await newHabit(p, 'Siram tanaman', async () => {
    await clickText(p, 'button', 'Lainnya');
    await clickText(p, 'button', 'Setiap beberapa hari');
    await clickText(p, 'summary', 'Opsi lain');
    await clickText(p, 'button', 'Tambah jam');
    await clickText(p, 'button', 'Tambah jam');
    await clickText(p, 'label', 'Jadikan tantangan');
  });
  await waitText(p, 'Siram tanaman');
  log('Setiap 2 hari, 2 pengingat, tantangan 30 hari tersimpan');

  // 4. Catatan & suasana hati
  await p.click('button[aria-label="Pilihan untuk Siram tanaman"]');
  await clickText(p, 'button', 'Catatan, foto, suasana hati');
  await p.click('button[role="radio"][aria-checked="false"]:nth-child(4)');
  await p.type('textarea', 'Daun mulai segar');
  await clickText(p, 'button', 'Simpan');
  await p.waitForFunction(() => !document.querySelector('textarea'));
  log('Catatan & suasana hati disimpan');

  // 5. Sinkron ke komputer: semua field baru ikut
  await syncNow(p);
  await auth(desktop.page, 'login');
  const d = desktop.page;
  await d.goto(BASE + '#kebiasaan', { waitUntil: 'networkidle0' });
  await waitText(d, 'Tidak merokok');
  await waitText(d, 'Setiap 2 hari');
  await waitText(d, '150 menit per minggu');
  await clickText(d, 'button', 'Kesehatan');
  const rows = await d.$$eval('.manage-row .habit-name', (els) => els.map((e) => e.textContent));
  assert.deepEqual(rows, ['Tidak merokok']);
  await clickText(d, 'button', 'Semua');
  await d.click('button[aria-label="Detail Siram tanaman"]');
  await waitText(d, 'Daun mulai segar');
  await waitText(d, 'Tantangan hari ke-1 dari 30');
  await d.keyboard.press('Escape');
  log('Komputer menerima jenis, jadwal, kategori, tantangan, dan catatan');

  // 6. Progres: lencana, per kategori, kartu rekap
  await d.goto(BASE + '#progres/lencana', { waitUntil: 'networkidle0' });
  await d.waitForSelector('.medals li', { timeout: 10_000 });
  await clickText(d, 'button', 'Grafik');
  await waitText(d, 'Per kategori');
  await clickText(d, 'button', 'Bagikan');
  await d.waitForSelector('.share-preview img', { timeout: 10_000 });
  const size = await d.$eval('.share-preview img', (img) => new Promise((r) => (img.complete ? r([img.naturalWidth, img.naturalHeight]) : (img.onload = () => r([img.naturalWidth, img.naturalHeight])))));
  assert.deepEqual(size, [1080, 1350]);
  await d.keyboard.press('Escape');
  log('Lencana, statistik per kategori, dan kartu rekap 1080×1350');

  // 7. Ekspor CSV
  // Konteks terpisah butuh browserContextId agar unduhan diizinkan.
  const cdp = await browser.target().createCDPSession();
  const dir = `/tmp/e2e-dl-${Date.now()}`;
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir, browserContextId: d.browserContext().id, eventsEnabled: true });
  await d.goto(BASE + '#pengaturan/cadangan', { waitUntil: 'networkidle0' });
  await clickText(d, 'button', 'Ekspor CSV');
  const fs = await import('node:fs');
  let csv = '';
  for (let i = 0; i < 40 && !csv; i++) {
    await sleep(150);
    const f = fs.existsSync(dir) ? fs.readdirSync(dir).find((x) => x.endsWith('.csv')) : null;
    if (f) csv = fs.readFileSync(`${dir}/${f}`, 'utf8');
  }
  assert.ok(csv.startsWith('\uFEFFtanggal,kebiasaan'), 'header CSV');
  assert.ok(csv.includes('Daun mulai segar'), 'catatan di CSV');
  assert.ok(csv.includes('Olahraga mingguan'), 'kebiasaan di CSV');
  log('Ekspor CSV berisi data dan catatan');

  assert.deepEqual(phone.errors, [], `error HP: ${phone.errors.join(' | ')}`);
  assert.deepEqual(desktop.errors, [], `error komputer: ${desktop.errors.join(' | ')}`);
  log('Tidak ada error JavaScript');
  console.log('\nE2E FITUR LULUS');
} catch (e) {
  console.error('\nE2E FITUR GAGAL:', e);
  process.exitCode = 1;
} finally {
  await browser.close();
}
