// Uji end-to-end tata letak semua layar (gaya Ceria, data seperti 14 kebiasaan Hendra).
// - Pita berwarna di atas Progres, Pengaturan, dan Kebiasaan berakhir di celah, tidak menabrak baris filter atau alat.
// - Kotak cincin tiap kebiasaan terbagi rata per baris (14 = 7 + 7) dan namanya tidak dipotong satu baris.
// - Stiker rata-rata ada di dalam kartu 7 hari.
// - Filter kategori di jendela 768px tidak tertutup pilihan rentang.
// - Tablet/layar sentuh 1024px: panel waktu dua kolom sehingga nama kebiasaan utuh.
// - Tabel Bulan 31 hari muat tanpa digeser di 1024px dan nama kebiasaan utuh di layar lebar.
// - Jendela 1920px: pita sampai ke tepi jendela dan kartu Pengaturan berdampingan.
// - Pengaturan: menu bagian di kiri mulai 1180px, tab di atas pada layar sempit, dan kotak cari membawa ke pengaturannya.
// - Tidak ada halaman yang bergeser ke samping di 360-1920px.
// Jalankan: BASE_URL=http://localhost:8787 CHROME_PATH=/usr/bin/google-chrome node e2e/layout.e2e.mjs
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const BASE = new URL('/', process.env.BASE_URL ?? 'http://localhost:8787/').href;
const MOUSE = '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4';
const TOUCH = '--blink-settings=primaryHoverType=1,availableHoverTypes=1,primaryPointerType=2,availablePointerTypes=2';
const launch = (b) => puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox', b] });
const mouse = await launch(MOUSE), touch = await launch(TOUCH);
const log = (m) => console.log(`✓ ${m}`);
const errors = [];
const day = (n = 0) => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const names = [['Jogging 3 km pagi hari', 'Kebugaran', 'morning'], ['Minum air', 'Kesehatan', 'anytime'], ['Tidur sebelum jam 10 malam', 'Kesehatan', 'evening'], ['Berjemur pagi', 'Kesehatan', 'morning'],
  ['Minuman manis', 'Kesehatan', 'anytime', 'avoid'], ['Merokok', 'Kesehatan', 'anytime', 'avoid'], ['Makan tengah malam', 'Kesehatan', 'evening', 'avoid'], ['Jalan kaki', 'Kebugaran', 'afternoon'],
  ['8.000 langkah', 'Kebugaran', 'anytime'], ['Berdiri tiap jam', 'Kebugaran', 'anytime'], ['Lari', 'Olahraga', 'morning'], ['Jalan cepat', 'Olahraga', 'afternoon'], ['Hiking', 'Olahraga', 'anytime'], ['Push-up', 'Olahraga', 'evening']];
const habits = {}, checkins = {};
names.forEach(([name, category, timeOfDay, kind], i) => {
  const id = `h${i}`;
  habits[id] = { id, name, icon: 'walk', color: '#cf6a2c', category, frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay, kind: kind ?? 'build', reminder: null, archived: false, sortOrder: i, startDate: day(-3), createdAt: 1, updatedAt: 2, deleted: false };
  if (i % 2) { const d = day(-1); checkins[`${id}:${d}`] = { id: `${id}:${d}`, habitId: id, date: d, value: 1, updatedAt: 2, deleted: false }; }
});
const seed = JSON.stringify({ habits, checkins, reviews: {}, tasks: {}, metrics: {}, settings: { onboarded: true, backup: 'off', look: 'ceria', theme: 'light' } });

async function open(width, height, hash, browser = mouse) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(12_000);
  await page.setViewport({ width, height });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  // Lencana yang sudah ada dianggap lama supaya pesannya tidak menutupi kartu.
  await page.evaluateOnNewDocument((s) => { if (!localStorage.getItem('habit-tracker:v1')) localStorage.setItem('habit-tracker:v1', s); }, seed);
  await page.goto(`${BASE}${hash}`, { waitUntil: 'load' });
  await page.waitForSelector('main .screen');
  await new Promise((r) => setTimeout(r, 400));
  return { page, ctx };
}

/** Titik terendah pita (gelombang paling dalam di kiri), dalam koordinat halaman. */
const bandBottom = (page) => page.$eval('main .screen', (sc) => { const b = getComputedStyle(sc, '::before'); return sc.getBoundingClientRect().top + parseFloat(b.top) + parseFloat(b.height); });
const top = (page, sel) => page.$eval(sel, (el) => el.getBoundingClientRect().top);
const bottomOf = (page, sel) => page.$eval(sel, (el) => el.getBoundingClientRect().bottom);

try {
  // Progres di jendela Windows 1920px dan laptop 1280px.
  for (const [w, h] of [[1920, 1032], [1280, 800]]) {
    const { page, ctx } = await open(w, h, '#progres/ringkasan');
    await page.waitForSelector('.rgs li');
    const band = await bandBottom(page);
    assert.ok(band <= await top(page, '.filter-bar') - 1, `${w}px: pita Progres menabrak baris filter (${Math.round(band)})`);
    assert.ok(band >= await bottomOf(page, '.p-tabs') - 4, `${w}px: pita Progres berhenti di tengah tab`);
    const rows = await page.$$eval('.rgs li', (els) => { const m = new Map(); for (const e of els) { const t = Math.round(e.getBoundingClientRect().top); m.set(t, (m.get(t) ?? 0) + 1); } return [...m.values()]; });
    assert.ok(Math.max(...rows) - Math.min(...rows) <= 1, `${w}px: kotak kebiasaan tidak rata per baris: ${rows.join(' + ')}`);
    const cut = await page.$$eval('.rgs .n', (els) => els.filter((e) => e.scrollHeight > e.clientHeight + 1).map((e) => e.textContent));
    assert.deepEqual(cut, [], `${w}px: nama kebiasaan terpotong: ${cut.join(', ')}`);
    const sticker = await page.$eval('.bars-card', (card) => { const c = card.getBoundingClientRect(); const s = card.querySelector('.sticker'); if (!s) return null; const r = s.getBoundingClientRect(); return r.top >= c.top - 2 && r.right <= c.right + 2; });
    assert.notEqual(sticker, false, `${w}px: stiker rata-rata keluar dari kartu 7 hari`);
    const overall = await page.$eval('.overall', (el) => { const r = el.querySelector('.overall-text').getBoundingClientRect(), g = el.querySelector('.rg').getBoundingClientRect(); return Math.abs((r.top + r.bottom) / 2 - (g.top + g.bottom) / 2); });
    assert.ok(overall <= 6, `${w}px: judul ringkasan tidak sejajar dengan cincinnya (${Math.round(overall)}px)`);
    await ctx.close();
  }
  log('Progres: pita berhenti di atas filter, kotak kebiasaan rata, nama utuh, stiker di dalam kartu');

  // Pengaturan dan Kebiasaan: pita berakhir di celah di bawah tab/alat.
  // Pengaturan mulai 1180px: menu bagian pindah ke kiri, jadi pita berakhir di bawah judul, di atas menu dan isinya.
  for (const [hash, sel, next] of [['#pengaturan/tampilan', '.p-tabs', '.set-pane'], ['#kebiasaan', '.toolbar', '.habits .filter-row']]) {
    for (const w of [360, 1024, 1440]) {
      const { page, ctx } = await open(w, 900, hash, w < 760 ? touch : mouse);
      const band = await bandBottom(page);
      const side = hash.startsWith('#pengaturan') && w >= 1180;
      assert.ok(band >= await bottomOf(page, side ? '.screen-head' : sel) - 4 && band <= await top(page, next) && (!side || band <= await top(page, '.set-nav')), `${w}px ${hash}: pita tidak berakhir di celah (${Math.round(band)})`);
      await ctx.close();
    }
  }
  log('Pengaturan dan Kebiasaan: pita berakhir di celah di bawah tab dan alat');

  // Pengaturan: menu bagian di kiri pada jendela lebar (tetap terlihat saat digulir), tab berikon di atas pada layar sempit.
  for (const [w, h, b] of [[1920, 1032, mouse], [1280, 800, mouse], [1024, 768, touch], [360, 780, touch]]) {
    const { page, ctx } = await open(w, h, '#pengaturan/notifikasi', b);
    const box = await page.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      const nav = r('.set-nav'), pane = r('.set-pane');
      const btns = [...document.querySelectorAll('.set-nav button')].map((x) => x.getBoundingClientRect());
      const desc = getComputedStyle(document.querySelector('.set-nav .pt-desc')).display;
      return { nav: [nav.left, nav.right, nav.top, nav.bottom], pane: [pane.left, pane.top], vertical: btns.every((x, i) => !i || x.top > btns[i - 1].top), desc, pos: getComputedStyle(document.querySelector('.set-nav')).position };
    });
    if (w >= 1180) {
      assert.ok(box.nav[1] < box.pane[0] && box.vertical && box.desc !== 'none' && box.pos === 'sticky', `${w}px: menu Pengaturan tidak di kiri ${JSON.stringify(box)}`);
    } else {
      assert.ok(box.nav[3] <= box.pane[1] && !box.vertical && box.desc === 'none', `${w}px: tab Pengaturan tidak di atas isi ${JSON.stringify(box)}`);
    }
    await ctx.close();
  }
  log('Pengaturan: menu di kiri mulai 1180px, tab di atas pada layar sempit');

  // Cari pengaturan: ketik, Enter, lalu bagian berganti dan fokus pindah ke kontrolnya.
  {
    const { page, ctx } = await open(1440, 900, '#pengaturan/lainnya');
    await page.type('.set-search input', 'gelap');
    await page.waitForSelector('.set-results li.on');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => location.hash === '#pengaturan' || location.hash === '#pengaturan/tampilan');
    await page.waitForFunction(() => document.activeElement?.closest('[data-set="theme"]'));
    await ctx.close();
  }
  log('Cari pengaturan: Enter membuka Tema dan memindahkan fokus');

  // Jendela 768px: semua filter kategori terlihat, tidak tertutup pilihan 30/90 hari.
  {
    const { page, ctx } = await open(768, 1024, '#progres/ringkasan', touch);
    const hidden = await page.$eval('.filter-bar', (bar) => {
      const seg = bar.querySelector('.segmented').getBoundingClientRect();
      return [...bar.querySelectorAll('.filter-row .chip')].filter((c) => { const r = c.getBoundingClientRect(); const overlap = r.right > seg.left && r.left < seg.right && r.bottom > seg.top && r.top < seg.bottom; return overlap || r.right > bar.getBoundingClientRect().right + 1; }).map((c) => c.textContent.trim());
    });
    assert.deepEqual(hidden, [], `768px: filter tertutup: ${hidden.join(', ')}`);
    await ctx.close();
  }
  log('768px: semua filter kategori terlihat');

  // Tablet 1024px (layar sentuh): panel waktu dua kolom, nama tidak dipotong per huruf.
  {
    const { page, ctx } = await open(1024, 768, '#hari-ini', touch);
    await page.waitForSelector('.panels .habit-row');
    const cols = await page.$eval('.panels', (el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
    assert.equal(cols, 2, '1024px sentuh: panel waktu harus dua kolom');
    const narrow = await page.$$eval('.panels .habit-row .habit-name', (els) => Math.min(...els.map((e) => e.getBoundingClientRect().width)));
    assert.ok(narrow >= 150, `1024px sentuh: nama kebiasaan hanya selebar ${Math.round(narrow)}px`);
    await ctx.close();
  }
  log('1024px sentuh: panel waktu dua kolom');

  // Bulan: 31 hari muat tanpa geser di 1024px, nama utuh di 1920px.
  {
    let { page, ctx } = await open(1024, 768, '#bulan');
    await page.waitForSelector('.mt .mr');
    const scroll = await page.$eval('.mt', (el) => el.scrollWidth - el.clientWidth);
    assert.ok(scroll <= 1, `1024px: tabel bulan bergeser ${scroll}px`);
    await ctx.close();
    ({ page, ctx } = await open(1920, 1032, '#bulan'));
    await page.waitForSelector('.mt .mr');
    const cut = await page.$$eval('.mt .mn span', (els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    assert.deepEqual(cut, [], `1920px: nama di tabel bulan terpotong: ${cut.join(', ')}`);
    const gap = await page.$eval('.screen-head .title', (t) => { const em = t.querySelector('em'); let n = em.nextSibling; while (n && !/\d/.test(n.textContent)) n = n.nextSibling; const i = n.textContent.search(/\d/); const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1); return r.getBoundingClientRect().left - em.getBoundingClientRect().right; });
    assert.ok(gap >= 6, `judul bulan: jarak "Desember" dan tahun hanya ${Math.round(gap)}px`);
    await ctx.close();
  }
  log('Bulan: tabel muat di 1024px, nama utuh dan judul berjarak di 1920px');

  // Jendela Windows 1920px: pita Ceria sampai ke tepi kolom isi (tidak berhenti 100px sebelum tepi jendela),
  // dan Pengaturan memakai dua kolom kartu, bukan satu kolom 760px.
  for (const hash of ['#hari-ini', '#progres/ringkasan', '#pengaturan/tampilan']) {
    const { page, ctx } = await open(1920, 1032, hash);
    const edge = await page.$eval('main .screen', (sc) => {
      const b = getComputedStyle(sc, '::before'), r = sc.getBoundingClientRect();
      const side = document.querySelector('.sidebar').getBoundingClientRect();
      return { left: r.left + parseFloat(b.left) - side.right, right: document.documentElement.clientWidth - (r.right - parseFloat(b.right)) };
    });
    assert.ok(edge.left <= 1 && edge.right <= 1, `1920px ${hash}: pita berhenti ${Math.round(edge.left)}px dari menu dan ${Math.round(edge.right)}px dari tepi kanan`);
    if (hash === '#pengaturan/tampilan') {
      const cards = await page.$$eval('.settings-grid > .card', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; }));
      assert.equal(cards.length, 2, 'Tampilan: dua kartu');
      assert.ok(cards[1][0] > cards[0][0] + 300 && Math.abs(cards[1][1] - cards[0][1]) <= 2, `1920px: kartu Pengaturan tidak berdampingan ${JSON.stringify(cards)}`);
    }
    await ctx.close();
  }
  log('1920px: pita sampai ke tepi jendela, Pengaturan dua kolom');

  // Tidak ada layar yang bergeser ke samping.
  for (const w of [360, 414, 768, 1024, 1280, 1440, 1920]) {
    for (const hash of ['#hari-ini', '#bulan', '#kebiasaan', '#progres/ringkasan', '#progres/grafik', '#progres/kebiasaan', '#progres/angka', '#progres/jurnal', '#progres/lencana', '#pengaturan/tampilan', '#pengaturan/akun', '#pengaturan/notifikasi', '#pengaturan/cadangan', '#pengaturan/lainnya']) {
      const { page, ctx } = await open(w, 900, hash, w < 1024 ? touch : mouse);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(over <= 0, `${w}px ${hash}: halaman bergeser ke samping ${over}px`);
      await ctx.close();
    }
  }
  log('360-1920px: tidak ada layar yang bergeser ke samping');

  assert.deepEqual(errors, [], `galat di halaman: ${errors.join(' | ')}`);
} finally {
  await mouse.close();
  await touch.close();
}
