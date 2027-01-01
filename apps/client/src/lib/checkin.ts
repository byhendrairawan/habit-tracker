import { type Habit, checkInId, dayItems, hasSteps, hasTick, nextStep, ticksOf, identityOf, isAvoid, isDoneOn, isScheduled, periodProgressUntil, SKIP_VALUE, addDays, targetOn, today } from '@habit/core';
import { indexOf } from './data';
import { fmtNum, identityLabel, shortDate } from './format';
import { celebrate, haptic } from './platform';
import { actions, getState } from './store';
import { toast } from './toast';

/** Ubah nilai lalu tampilkan toast dengan tombol Urungkan. */
export function commit(habit: Habit, date: string, next: number, title: string, icon = 'check', mini?: boolean) {
  const prev = actions.valueOf(habit.id, date);
  const ticks = getState().checkins[checkInId(habit.id, date)]?.ticks;
  const prevMini = actions.isMini(habit.id, date);
  const before = habit.identity ? votesFor(habit) : 0;
  actions.setValue(habit.id, date, next, mini);
  const after = habit.identity ? votesFor(habit) : 0;
  toast({
    title, icon, ttl: 5000,
    ...(after > before && { body: `Suara ke-${fmtNum(after)} untuk "${identityLabel(habit)}"` }),
    action: { label: 'Urungkan', run: () => actions.setValue(habit.id, date, prev, prevMini, prev > 0 ? ticks : undefined) },
  });
}

/** Langkah yang dicentang pada `date`. */
export const ticksAt = (h: Habit, date: string) => ticksOf(h, getState().checkins[checkInId(h.id, date)]);

/** Centang atau lepas satu langkah; langkah terakhir menyelesaikan kebiasaannya. */
export function tickStep(h: Habit, date: string, k: number) {
  const on = !hasTick(ticksAt(h, date), k);
  actions.tickStep(h.id, date, k, on);
  if (on && nextStep(h, ticksAt(h, date)) === null) {
    haptic('success');
    celebrate(h.id, date);
  } else haptic();
}

/** Jumlah suara untuk identitas kebiasaan ini, dari semua kebiasaan yang beridentitas sama. */
function votesFor(h: Habit) {
  const s = getState();
  return identityOf(h, Object.values(s.habits).filter((x) => !x.deleted), indexOf(s.checkins), today())?.total ?? 0;
}

/** Satuan jam, dalam kedua bahasa. */
export const isHours = (unit: string) => /^(jam|h|hrs?|hours?)$/i.test(unit.trim());

/** Kebiasaan bersatuan waktu bisa memakai timer. */
export const isTimed = (h: Habit) => h.kind !== 'avoid' && (isHours(h.unit) || /^(menit|mnt|mins?|minutes?)$/i.test(h.unit.trim()));

/** Kebiasaan yang jumlahnya dihitung satu per satu bisa memakai penghitung: bukan waktu, langkah, data Health Connect, atau total mingguan. */
export const canTally = (h: Habit) =>
  h.kind !== 'avoid' && !isTimed(h) && !hasSteps(h) && !h.health && h.frequency.kind !== 'weeklyTotal' && h.target >= 3 && h.target <= 10_000;

/** Menit dari timer dalam satuan kebiasaannya. Penulisan satuan bebas ("Jam", " jam "), sama dengan isTimed. */
export const fromMinutes = (h: Habit, minutes: number) => (isHours(h.unit) ? Math.round((minutes / 60) * 100) / 100 : minutes);

/** Bulatkan ke angka yang enak dihitung: 1, 2, 2,5, atau 5 dikali sepuluh pangkat. */
function round125(x: number): number {
  const base = 10 ** Math.floor(Math.log10(x));
  return base * [1, 2, 2.5, 5, 10].reduce((a, b) => (Math.abs(Math.log(b * base / x)) < Math.abs(Math.log(a * base / x)) ? b : a));
}

/** Jumlah yang ditambahkan sekali ketuk: pilihan pengguna, atau sekitar seperdelapan untuk target besar (2.000 ml menjadi 250). */
export const stepFor = (h: Pick<Habit, 'target' | 'step' | 'steps'>) => hasSteps(h) ? 1 : h.step ?? (h.target > 200 ? round125(h.target / 8) : h.target >= 20 ? 5 : 1);

/** Punya versi kecil yang bisa dipakai: bukan kebiasaan yang dihindari dan bukan total mingguan. */
export const hasMini = (h: Habit) => !!h.mini && !isAvoid(h) && h.frequency.kind !== 'weeklyTotal';

/** Selesaikan hari itu lewat versi kecil. */
export function commitMini(h: Habit, date: string) {
  commit(h, date, Math.max(0, actions.valueOf(h.id, date)), `${h.name}: versi kecil selesai`, 'check', true);
  haptic('success');
  celebrate(h.id, date);
}

/** Jumlah yang sudah tercapai pada `date`: untuk target mingguan, total minggu itu. */
export const progressOn = (h: Habit, date: string) =>
  h.frequency.kind === 'weeklyTotal' ? periodProgressUntil(h, indexOf(getState().checkins), date) : Math.max(0, actions.valueOf(h.id, date));

/** Nilai untuk `date` setelah ditambah `add` (tanpa `add`: tepat memenuhi target). */
export function valueAfter(h: Habit, date: string, add?: number) {
  const value = Math.max(0, actions.valueOf(h.id, date)); // dibaca ulang: bisa berubah sejak dialog dibuka
  return value + (add ?? Math.max(0, targetOn(h, date) - progressOn(h, date)));
}

/** Catat satu kali dari luar aplikasi (pintasan ikon atau widget): langkah berikutnya, atau satu tambahan. */
export function logOnce(h: Habit, date: string, quiet = false) {
  if (isAvoid(h) || !canFill(h, date)) return;
  if (hasSteps(h)) {
    const s = nextStep(h, ticksAt(h, date));
    if (!s) return void (quiet || toast({ title: `${h.name} sudah selesai`, icon: 'check' }));
    actions.tickStep(h.id, date, s.k, true);
    if (!quiet) toast({ title: `${s.text} selesai`, body: h.name, icon: 'check', action: { label: 'Urungkan', run: () => actions.tickStep(h.id, date, s.k, false) } });
  } else {
    const target = targetOn(h, date);
    if (progressOn(h, date) >= target || actions.isMini(h.id, date)) return void (quiet || toast({ title: `${h.name} sudah selesai`, icon: 'check' }));
    const next = valueAfter(h, date, stepFor(h));
    if (quiet) actions.setValue(h.id, date, next);
    else commit(h, date, next, target > 1 ? `${h.name}: ${fmtNum(progressOn(h, date) + stepFor(h))} dari ${fmtNum(target)} ${h.unit}` : `${h.name} selesai`);
  }
  if (isDoneOn(h, indexOf(getState().checkins), date)) celebrate(h.id, date);
}

/** Bisa diisi dari kalender atau tampilan minggu: sudah mulai dan bukan tanggal mendatang. */
export const canFill = (h: Habit, date: string) => date >= h.startDate && date <= today();

/**
 * Isi atau kosongkan satu hari dengan satu ketukan. Kebiasaan bertarget jadi penuh, yang dihindari mencatat satu kejadian.
 */
export function quickSet(habit: Habit, date: string) {
  if (!canFill(habit, date)) return;
  const v = actions.valueOf(habit.id, date);
  const mini = actions.isMini(habit.id, date);
  const target = targetOn(habit, date);
  const when = date === today() ? 'hari ini' : shortDate(date);
  if (isAvoid(habit)) commit(habit, date, v > 0 ? 0 : 1, v > 0 ? `${habit.name}: bersih, ${when}` : `${habit.name}: kejadian dicatat, ${when}`, v > 0 ? 'undo' : 'alert');
  else if (v >= target || v === SKIP_VALUE || mini) commit(habit, date, 0, `${habit.name} dikosongkan, ${when}`, 'undo');
  else commit(habit, date, target, `${habit.name} selesai, ${when}`);
  haptic();
  if (!isAvoid(habit) && v < target && v !== SKIP_VALUE && !mini) celebrate(habit.id, date);
}

/* ---------- Libur ---------- */

export const MAX_HOLIDAY_DAYS = 60;

export function parseHoliday(s: string): { from: string; to: string } | null {
  const m = /^(\d{4}-\d\d-\d\d)\/(\d{4}-\d\d-\d\d)$/.exec(s);
  return m ? { from: m[1]!, to: m[2]! } : null;
}

const holidayHabits = () => Object.values(getState().habits).filter((h) => !h.deleted && !h.archived && !isAvoid(h));

/** Tandai semua kebiasaan "dilewati" di rentang libur. Hari yang sudah ada isinya tidak diubah. */
export function startHoliday(from: string, to: string) {
  const list: { habitId: string; date: string; value: number }[] = [];
  for (const h of holidayHabits())
    for (let k = from; k <= to; k = addDays(k, 1)) if (isScheduled(h, k) && actions.valueOf(h.id, k) === 0) list.push({ habitId: h.id, date: k, value: SKIP_VALUE });
  actions.setMany(list);
  actions.setSettings({ holiday: `${from}/${to}` });
  return list.length;
}

/** Akhiri libur: tanda "dilewati" mulai hari ini dilepas, hari libur yang sudah lewat tetap dilewati. */
export function endHoliday(whole = false) {
  const r = parseHoliday(getState().settings.holiday);
  if (r) {
    const from = whole || r.from > today() ? r.from : today(); // `whole`: urungkan, termasuk hari yang sudah lewat
    const list: { habitId: string; date: string; value: number }[] = [];
    for (const h of holidayHabits()) for (let k = from; k <= r.to; k = addDays(k, 1)) if (actions.valueOf(h.id, k) === SKIP_VALUE && !isPaused(h, k)) list.push({ habitId: h.id, date: k, value: 0 });
    actions.setMany(list);
  }
  actions.setSettings({ holiday: '' });
}

/* ---------- Jeda satu kebiasaan ---------- */

export const MAX_PAUSE_DAYS = 90;

/** Sedang dijeda pada tanggal `k`. */
export const isPaused = (h: Habit, k = today()) => !!h.pausedUntil && h.pausedUntil >= k;

const setSkips = (h: Habit, from: string, to: string, when: number, next: number) => {
  const list: { habitId: string; date: string; value: number }[] = [];
  const off = parseHoliday(getState().settings.holiday); // hari libur tetap dilewati walau jedanya selesai
  for (let k = from; k <= to; k = addDays(k, 1)) {
    if (off && next === 0 && k >= off.from && k <= off.to) continue;
    if (isScheduled(h, k) && actions.valueOf(h.id, k) === when) list.push({ habitId: h.id, date: k, value: next });
  }
  actions.setMany(list);
};

/** Tandai "dilewati" dari hari ini sampai `to`. Hari yang sudah terisi tidak berubah. */
export function pauseHabit(h: Habit, to: string) {
  if (isPaused(h)) resumeHabit(h);
  setSkips(h, today(), to, 0, SKIP_VALUE);
  actions.updateHabit(h.id, { pausedUntil: to });
}

/** Setelah jadwal diubah di tengah jeda atau libur: hari yang baru terjadwal ikut dilewati. */
export function keepSkips(id: string) {
  const h = getState().habits[id];
  if (!h || h.archived || isAvoid(h)) return;
  const t = today();
  if (isPaused(h, t)) setSkips(h, t, h.pausedUntil!, 0, SKIP_VALUE);
  const off = parseHoliday(getState().settings.holiday);
  if (off && off.to >= t) setSkips(h, off.from > t ? off.from : t, off.to, 0, SKIP_VALUE);
}

/** Lanjutkan lebih cepat: hari ini dan sesudahnya terjadwal lagi, yang sudah lewat tetap dilewati. */
export function resumeHabit(h: Habit) {
  const cur = getState().habits[h.id] ?? h;
  if (cur.pausedUntil) setSkips(cur, today(), cur.pausedUntil, SKIP_VALUE, 0);
  actions.updateHabit(h.id, { pausedUntil: undefined });
}

/** Kebiasaan terjadwal pada `date` yang belum diisi sama sekali (tanpa yang dihindari dan yang berkuota mingguan/bulanan). */
export function unfilledOn(date: string): Habit[] {
  const s = getState();
  const habits = Object.values(s.habits).filter((h) => !h.deleted && !h.archived);
  return dayItems(habits, indexOf(s.checkins), date, today()).items
    .filter((i) => !i.done && !i.skipped && !isAvoid(i.habit) && !['perWeek', 'perMonth', 'weeklyTotal'].includes(i.habit.frequency.kind))
    .map((i) => i.habit);
}
