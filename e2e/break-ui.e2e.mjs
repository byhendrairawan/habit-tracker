// Uji ketahanan tampilan: tiap layar dibuka dengan data terburuk (e2e/worst-case.mjs), daftar kosong,
// dan 300 kebiasaan. Gagal bila halaman bergeser ke samping, isi keluar layar, atau penanda hilang.
// Tidak perlu akun. Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/break-ui.e2e.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { worstCase } from './worst-case.mjs';

const BASE = new URL('/', process.env.BASE_URL ?? 'http://localhost:8787/').href;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const log = (m) => console.log(`✓ ${m}`);
const problems = [];

const SCREENS = [['hari-ini', '^(?!Kebiasaan|Progres|Pengaturan)'], ['bulan', '^[A-Z][a-z]+ \\d{4}$'], ['kebiasaan', '^Kebiasaan'], ...['', '/grafik', '/kebiasaan', '/jurnal', '/lencana'].map((t) => [`progres${t}`, '^Progres']), ...['', '/akun', '/notifikasi', '/cadangan', '/lainnya'].map((t) => [`pengaturan${t}`, '^Pengaturan'])];
const SIZES = [
  ['HP 320', { width: 320, height: 700 }, {}],
  ['HP 390', { width: 390, height: 844 }, {}],
  ['HP 320 huruf besar', { width: 320, height: 700 }, { textSize: 'l', theme: 'dark', groupBy: 'category' }],
  ['HP 320 tampilan minggu', { width: 320, height: 700 }, { todayView: 'week', textSize: 'l', holiday: '2026-01-01/2099-01-01' }],
  ['komputer 1280', { width: 1280, height: 850 }, {}],
  ['Ceria, HP 320 huruf besar', { width: 320, height: 700 }, { look: 'ceria', textSize: 'l', theme: 'dark', groupBy: 'category' }],
  ['Ceria, HP 390', { width: 390, height: 844 }, { look: 'ceria' }],
  ['Ceria, HP 320', { width: 320, height: 700 }, { look: 'ceria' }],
  ['HP mendatar', { width: 844, height: 390 }, {}],
  ['tablet 800', { width: 800, height: 900 }, {}],
  ['Ceria, komputer 1280', { width: 1280, height: 850 }, { look: 'ceria' }],
];

async function open(viewport, state) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.setViewport(viewport);
  await page.evaluateOnNewDocument((s) => localStorage.setItem('habit-tracker:v1', s), JSON.stringify(state));
  return { page, ctx, errors };
}

/** Elemen yang keluar dari layar. Isi wadah yang memang bisa digeser (kebun, peta setahun) dilewati. */
const outside = (page) => page.evaluate(() => {
  const w = document.documentElement.clientWidth;
  const found = [];
  if (document.documentElement.scrollWidth > w) found.push(`halaman selebar ${document.documentElement.scrollWidth}px di layar ${w}px`);
  const inScroller = (el) => {
    for (let x = el.parentElement; x && x !== document.body; x = x.parentElement) if (/auto|scroll/.test(getComputedStyle(x).overflowX) && x.scrollWidth > x.clientWidth) return true;
    return false;
  };
  /** Teks satu baris yang sengaja dipotong dengan "…" tidak keluar layar. */
  const ellipsized = (el) => {
    const cut = el.parentElement?.closest('.habit-meta, .habit-sub, .habit-name');
    return !!cut && getComputedStyle(cut).textOverflow === 'ellipsis' && cut.getBoundingClientRect().right <= w + 1;
  };
  for (const el of document.querySelectorAll('#root *')) {
    if (el.closest('.skip-link, .visually-hidden, .sr-only') || (el.closest('svg') && el.tagName !== 'svg')) continue;
    const r = el.getBoundingClientRect();
    if (r.width && getComputedStyle(el).visibility !== 'hidden' && (r.right > w + 1 || r.left < -1) && !inScroller(el) && !ellipsized(el)) found.push(`${el.tagName.toLowerCase()}.${el.getAttribute('class') ?? ''} di ${Math.round(r.left)}..${Math.round(r.right)}`);
  }
  return [...new Set(found)].slice(0, 5);
});

async function visit(page, label) {
  for (const [hash, title] of SCREENS) {
    await page.goto(`${BASE}#${hash}`, { waitUntil: 'load' });
    await page.waitForFunction((t) => new RegExp(t).test(document.querySelector('h1')?.textContent.trim() || '-'), { timeout: 15_000 }, title);
    await new Promise((r) => setTimeout(r, 250));
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${label}-${hash.replace('/', '-')}.png`.replaceAll(' ', '_') });
    for (const f of await outside(page)) problems.push(`${label} · ${hash}: ${f}`);
  }
}

try {
  for (const [label, viewport, settings] of SIZES.filter(([l]) => l.includes(process.env.ONLY ?? ''))) {
    const { page, ctx, errors } = await open(viewport, worstCase({ settings }));
    await visit(page, label);
    await page.goto(`${BASE}#hari-ini`, { waitUntil: 'load' });
    if (settings.todayView) {
      await page.waitForSelector('.week-view .wk');
      assert.deepEqual(errors, [], `${label}: galat halaman`);
      await ctx.close();
      log(`data terburuk diperiksa di ${label}`);
      continue;
    }
    await page.waitForSelector('.habit-row');
    const marks = await page.evaluate(() => {
      const skip = document.querySelector('.check-btn.skip')?.getBoundingClientRect();
      return { skipVisible: !!skip && skip.left >= 0 && skip.right <= innerWidth && skip.width >= 24, rawIcon: document.querySelector('#root').textContent.includes('telescope') };
    });
    if (!marks.skipVisible) problems.push(`${label}: penanda "dilewati" tidak terlihat`);
    // Rutinitas dan detail kebiasaan dengan nama, satuan, dan pemicu terpanjang.
    const dialog = async (sel, name, item) => {
      const btn = await page.waitForSelector(sel, { timeout: 5000 });
      await btn.evaluate((el) => el.click());
      if (item) await (await page.waitForSelector(`[role="menuitem"]::-p-text(${item})`)).click();
      await page.waitForSelector('[role="dialog"]');
      await new Promise((r) => setTimeout(r, 200));
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${label}-${name}.png`.replaceAll(' ', '_') });
      for (const f of await outside(page)) problems.push(`${label} · ${name}: ${f}`);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('[role="dialog"]'));
    };
    if (settings.groupBy !== 'category') await dialog('button[aria-label^="Mulai rutinitas"]', 'rutinitas');
    await dialog('button[aria-label="Tambah tugas"]', 'tugas');
    await page.$eval('.steps-btn', (el) => el.click());
    await page.waitForSelector('.task-steps');
    for (const f of await outside(page)) problems.push(`${label} · langkah tugas: ${f}`);
    await dialog('button[aria-label^="Pilihan untuk tugas Mempertanggung"]', 'ubah-tugas', 'Ubah');
    await page.evaluate(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })));
    await page.waitForSelector('.search-hits');
    await page.keyboard.type('a');
    await new Promise((r) => setTimeout(r, 200));
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${label}-cari.png`.replaceAll(' ', '_') });
    for (const f of await outside(page)) problems.push(`${label} · cari: ${f}`);
    await page.keyboard.press('Escape');
    await page.goto(`${BASE}#kebiasaan`, { waitUntil: 'load' });
    await dialog('button[aria-label="Pilihan layar Kebiasaan"]', 'paket', 'Paket');
    await dialog('button[aria-label="Pilihan layar Kebiasaan"]', 'jelajah', 'Jelajahi kebiasaan');
    if (viewport.width < 1100) await dialog('button[aria-label^="Detail Membaca minimal"]', 'detail');
    else {
      await page.$eval('button[aria-label^="Detail Membaca minimal"]', (el) => el.click());
      await page.waitForFunction(() => document.querySelector('.side .d-name')?.textContent.startsWith('Membaca minimal'));
      for (const f of await outside(page)) problems.push(`${label} · detail: ${f}`);
    }
    await dialog('button[aria-label="Pilihan layar Kebiasaan"]', 'kartu-skor', 'Kartu skor');
    await page.goto(`${BASE}#progres/jurnal`, { waitUntil: 'load' });
    await dialog('.review-new button', 'tinjauan');
    if (marks.rawIcon) problems.push(`${label}: kunci ikon tak dikenal tampil sebagai teks`);
    assert.deepEqual(errors, [], `${label}: galat halaman`);
    await ctx.close();
    log(`data terburuk diperiksa di ${label}`);
  }

  const phone = SIZES[0][1];
  for (const look of ['tenang', 'ceria']) {
    const d = await open(phone, worstCase({ settings: { look } }));
    await d.page.goto(`${BASE}#kebiasaan`, { waitUntil: 'load' });
    await (await d.page.waitForSelector('.manage-row .habit-main', { visible: true })).click();
    await d.page.waitForSelector('[aria-modal="true"]', { visible: true });
    const covered = await d.page.evaluate(() => !document.elementFromPoint(innerWidth / 2, innerHeight - 20)?.closest('.tabbar'));
    if (!covered) problems.push(`${look}: menu bawah menimpa dialog`);
    await d.ctx.close();
  }
  log('dialog berada di atas menu bawah');

  const empty = await open(phone, { ...worstCase(), habits: {}, checkins: {} });
  await visit(empty.page, 'daftar kosong');
  assert.deepEqual(empty.errors, [], 'daftar kosong: galat halaman');
  log('daftar kosong diperiksa');

  const many = await open(phone, worstCase({ rows: 300 }));
  await visit(many.page, '300 kebiasaan');
  await many.page.goto(`${BASE}#hari-ini`, { waitUntil: 'load' });
  await many.page.waitForFunction(() => document.querySelectorAll('.habit-row').length >= 300, { timeout: 15_000 });
  assert.deepEqual(many.errors, [], '300 kebiasaan: galat halaman');
  log('300 kebiasaan diperiksa');

  assert.deepEqual(problems, [], 'tampilan rusak');
  console.log('Tampilan tahan data terburuk.');
} finally {
  await browser.close();
}
