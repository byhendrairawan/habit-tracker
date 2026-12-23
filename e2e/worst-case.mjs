/**
 * Data terburuk yang masih lolos validasi (packages/core/src/validate.ts): nama 80 karakter,
 * satu kata tanpa spasi, satu huruf, satuan 24 karakter, nilai jutaan, ikon tak dikenal, dan daftar panjang.
 * Dipakai break-ui.e2e.mjs; tidak ikut ke aplikasi.
 */
const LONG = 'Membaca minimal dua puluh halaman buku nonfiksi sebelum tidur tanpa menyentuh HP';
const WORD = 'Mempertanggungjawabkanpengeluaranbulanankeluargabesar';
const NOTE = `${'Hari ini berat sekali tetapi tetap selesai. '.repeat(5)}https://contoh.id/${'a'.repeat(38)}`.slice(0, 280);

const pad = (n) => String(n).padStart(2, '0');
export const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);

const BASE = { frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'morning', reminder: null, archived: false, deleted: false };
const CATS = [
  { id: 'c-long', name: 'Kesehatanjasmanirohanian', icon: 'target', color: '#2f6fb0' },
  { id: 'c-one', name: 'K', icon: 'tag', color: '#b7802f' },
  { id: 'c-words', name: 'Keluarga besar dan teman', icon: 'gratitude', color: '#c2415d' },
];

const HABITS = [
  { name: LONG, icon: 'read', color: '#6d55c7', target: 100000, unit: 'halaman buku bergambar.', reminder: '05:30', reminders: ['05:30', '12:00', '15:15', '18:45', '21:30'], category: CATS[0].name, goalDays: 366, value: 99999, note: NOTE, mood: 5, cue: `${WORD} dan`, mini: `${WORD} saja`, identity: `orang ${WORD}` },
  { name: WORD, icon: 'save', color: '#b7802f', target: 7, unit: 'laporankeuanganbulanan12', category: CATS[2].name, timeOfDay: 'morning', reminder: '23:59', value: 3 },
  { name: 'X', icon: 'check', color: '#56657a', category: CATS[1].name, cue: 'menyikat gigi dan menyiapkan sarapan untuk seluruh keluarga', mini: 'menyikat gigi dan menyiapkan sarapan untuk seluruh keluarga', identity: 'orang yang selalu menyiapkan sarapan untuk seluruh keluarga', missed: true },
  { name: 'Lari 🏃🏽‍♀️👨‍👩‍👧‍👦 pagi', icon: '👨‍👩‍👧‍👦', color: '#cf6a2c', timeOfDay: 'afternoon' },
  { name: 'Ikon dari versi lain', icon: 'telescope', color: '#14857a', timeOfDay: 'afternoon' },
  { name: `Tanpa ${WORD}`, icon: 'detox', color: '#c2415d', kind: 'avoid', timeOfDay: 'evening', value: 1000000, note: NOTE },
  { name: 'Olahraga mingguan dengan target yang sangat besar', icon: 'strength', color: '#1e6b47', frequency: { kind: 'weeklyTotal' }, target: 100000, unit: 'menit', timeOfDay: 'evening', value: 54321.75 },
  { name: 'Dilewati hari ini karena sedang dalam perjalanan jauh', icon: 'walk', color: '#2f6fb0', timeOfDay: 'evening', value: -1, pausedUntil: '2099-12-31' },
  { name: LONG.slice(0, 60), icon: 'water', color: '#2f6fb0', timeOfDay: 'anytime', frequency: { kind: 'weekdays', days: [0, 1, 2, 3, 4, 5, 6] }, target: 0.25, unit: 'galon' },
];

/** State yang bisa ditanam ke localStorage 'habit-tracker:v1'. */
export function worstCase({ today = new Date(), rows = 0, settings = {} } = {}) {
  const T = key(today);
  const start = key(addDays(today, -400));
  const habits = {};
  const checkins = {};
  const put = (habitId, date, value, extra = {}) => {
    checkins[`${habitId}:${date}`] = { id: `${habitId}:${date}`, habitId, date, value, updatedAt: 1, deleted: false, ...extra };
  };
  const defs = [...HABITS, ...Array.from({ length: rows }, (_, i) => ({ name: `Kebiasaan nomor ${i + 1}`, icon: 'grow', color: '#1e6b47', timeOfDay: 'anytime' }))];
  defs.forEach(({ value, note, mood, missed, ...h }, i) => {
    const id = `w-${i}`;
    habits[id] = { ...BASE, ...h, id, sortOrder: i, startDate: start, createdAt: i, updatedAt: 1 };
    if (i < HABITS.length && h.kind !== 'avoid') for (let d = 1; d <= 400; d++) if (d % 9 && !(missed && d === 1)) put(id, key(addDays(today, -d)), habits[id].target);
    if (value !== undefined) put(id, T, value, { ...(note && { note }), ...(mood && { mood }) });
  });
  const categories = Object.fromEntries(CATS.map((c, i) => [c.id, { ...c, sortOrder: 20 + i, updatedAt: 1, deleted: false }]));
  return { habits, checkins, categories, settings: { onboarded: true, updateCheck: false, backup: 'off', name: LONG, ...settings } };
}
