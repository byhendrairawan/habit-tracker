// Uji end-to-end Rupa v1.26 (penghalus tampilan hasil audit 1 Jan 2027), di HP 360px dan layar lebar.
// - Menu bawah melayang: berjarak dari tepi, sudut bulat, dan kartu terakhir tidak tertutup saat digulir ke bawah.
// - Bulan: judul "Kalender" tidak terpotong jadi dua baris.
// - Kebiasaan: kotak cari selebar baris (tidak "Cari kebi"), kategori satu baris yang digeser.
// - Formulir: pilihan Frekuensi dan Waktu masing-masing satu baris, juga di gaya Ceria (Poppins).
// - Progres: sisa kotak kebiasaan di baris terakhir berada di tengah.
// - Hari Ini: panel yang lengkap ditandai, kartu yang selesai berona.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/rupa.e2e.mjs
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
const names = [['Jogging 3 km pagi hari', 'Kebugaran', 'morning'], ['Minum air', 'Kesehatan', 'anytime'], ['Tidur sebelum jam 10 malam', 'Kesehatan', 'evening'], ['Berjemur pagi', 'Kesehatan', 'morning'],
  ['Merokok', 'Kesehatan', 'anytime', 'avoid'], ['Jalan kaki', 'Kebugaran', 'afternoon'], ['Push-up', 'Olahraga', 'evening'], ['Membaca', 'Pribadi', 'morning'], ['Menulis jurnal', 'Pribadi', 'evening'], ['Lari', 'Olahraga', 'morning']];
const habits = {}, checkins = {};
names.forEach(([name, category, timeOfDay, kind], i) => {
  const id = `h${i}`;
  habits[id] = { id, name, icon: 'walk', color: '#cf6a2c', category, frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay, kind: kind ?? 'build', reminder: null, archived: false, sortOrder: i, startDate: day(-10), createdAt: 1, updatedAt: 2, deleted: false };
  for (let k = -3; k <= 0; k++) if (timeOfDay === 'morning' || k < 0) { const d = day(k); checkins[`${id}:${d}`] = { id: `${id}:${d}`, habitId: id, date: d, value: 1, updatedAt: 2, deleted: false }; }
});
const seed = (look, theme = 'light') => JSON.stringify({ habits, checkins, reviews: {}, tasks: {}, metrics: {}, settings: { onboarded: true, backup: 'off', look, theme } });

async function open(width, height, hash, look = 'tenang', browser = touch, theme) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(12_000);
  await page.setViewport({ width, height });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.evaluateOnNewDocument((s) => { if (!localStorage.getItem('habit-tracker:v1')) localStorage.setItem('habit-tracker:v1', s); }, seed(look, theme));
  await page.goto(`${BASE}${hash}`, { waitUntil: 'load' });
  await page.waitForSelector('main .screen');
  await new Promise((r) => setTimeout(r, 400));
  return { page, ctx };
}

try {
  for (const look of ['tenang', 'ceria']) {
    const { page, ctx } = await open(360, 780, '#hari-ini', look);
    const bar = await page.$eval('.tabbar', (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: innerWidth - r.right, bottom: innerHeight - r.bottom, radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) }; });
    assert.ok(bar.left >= 8 && bar.right >= 8 && bar.bottom >= 8 && bar.radius >= 16, `${look}: menu bawah tidak melayang ${JSON.stringify(bar)}`);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await new Promise((r) => setTimeout(r, 200));
    const gap = await page.evaluate(() => { const last = [...document.querySelectorAll('main .screen > *')].filter((e) => e.getBoundingClientRect().height > 0).at(-1); return document.querySelector('.tabbar').getBoundingClientRect().top - last.getBoundingClientRect().bottom; });
    assert.ok(gap >= 8, `${look}: kartu terakhir tertutup menu bawah (${Math.round(gap)}px)`);
    const full = await page.$$eval('.group-count', (els) => els.map((e) => [e.getAttribute('aria-label'), e.dataset.full === 'true']));
    assert.ok(full.some(([l, f]) => f && /^(\d+) dari \1 selesai$/.test(l)) && full.every(([l, f]) => f === /^(\d+) dari \1 selesai$/.test(l)), `${look}: tanda panel lengkap salah ${JSON.stringify(full)}`);
    await ctx.close();
  }
  log('HP: menu bawah melayang, kartu terakhir tidak tertutup, panel lengkap ditandai');

  {
    const { page, ctx } = await open(360, 780, '#bulan');
    await page.waitForSelector('.month-view .ph h2');
    const lines = await page.$eval('.month-view .ph h2', (h) => Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight)));
    assert.equal(lines, 1, 'Bulan 360px: judul Kalender terpotong jadi dua baris');
    await ctx.close();
  }
  log('Bulan 360px: judul Kalender satu baris');

  for (const look of ['tenang', 'ceria']) {
    const { page, ctx } = await open(360, 780, '#kebiasaan', look);
    await page.waitForSelector('.manage-row');
    const info = await page.evaluate(() => {
      const input = document.querySelector('.toolbar .search-field input');
      const chips = [...document.querySelectorAll('.habits .filter-row .chip')].map((c) => Math.round(c.getBoundingClientRect().top));
      return { input: input.getBoundingClientRect().width, tops: new Set(chips).size };
    });
    assert.ok(info.input >= 250, `${look}: kotak cari Kebiasaan sempit (${Math.round(info.input)}px)`);
    assert.equal(info.tops, 1, `${look}: kategori tidak satu baris`);
    await ctx.close();
  }
  log('Kebiasaan 360px: kotak cari selebar baris, kategori satu baris');

  for (const look of ['tenang', 'ceria']) {
    const { page, ctx } = await open(360, 780, '#hari-ini', look);
    await page.keyboard.press('n');
    await page.waitForSelector('.modal .segmented.fill button');
    const tall = await page.$$eval('.modal .segmented.fill button', (els) => els.filter((b) => { const r = document.createRange(); r.selectNodeContents(b); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1; }).map((b) => b.textContent.trim()));
    assert.deepEqual(tall, [], `${look}: pilihan formulir pecah dua baris: ${tall.join(', ')}`);
    await ctx.close();
  }
  log('Formulir 360px: pilihan Frekuensi dan Waktu satu baris');

  for (const [w, b] of [[360, touch], [1366, mouse]]) {
    const { page, ctx } = await open(w, 900, '#progres/ringkasan', 'tenang', b);
    await page.waitForSelector('.rgs[data-bal] li');
    const rows = await page.$eval('.rgs', (ul) => {
      const box = ul.getBoundingClientRect(); const m = new Map();
      for (const li of ul.children) { const r = li.getBoundingClientRect(); const t = Math.round(r.top); if (!m.has(t)) m.set(t, []); m.get(t).push(r); }
      const last = [...m.values()].at(-1);
      return { counts: [...m.values()].map((v) => v.length), left: last[0].left - box.left, right: box.right - last.at(-1).right };
    });
    assert.ok(Math.abs(rows.left - rows.right) <= 2, `${w}px: baris terakhir kotak kebiasaan tidak di tengah ${JSON.stringify(rows)}`);
    await ctx.close();
  }
  log('Progres: baris terakhir kotak kebiasaan di tengah');

  for (const theme of ['light', 'dark']) {
    const { page, ctx } = await open(1366, 768, '#hari-ini', 'tenang', mouse, theme);
    await page.waitForSelector('.habit-row.is-done');
    const tint = await page.$$eval('.habit-row', (els) => els.map((e) => [e.classList.contains('is-done') && !e.classList.contains('is-skipped'), getComputedStyle(e).backgroundColor]));
    const plain = tint.find(([d]) => !d)?.[1];
    assert.ok(tint.filter(([d]) => d).every(([, c]) => c !== plain), `${theme}: kartu selesai tidak berona`);
    await ctx.close();
  }
  log('Hari Ini: kartu yang selesai berona, terang dan gelap');

  assert.deepEqual(errors, [], `galat di halaman: ${errors.join(' | ')}`);
} finally {
  await touch.close();
  await mouse.close();
}
