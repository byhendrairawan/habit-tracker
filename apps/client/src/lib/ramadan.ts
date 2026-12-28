import { type Habit, type HabitRole, MUSHAF_PAGES, type Ramadan, addDays, diffDays, fastDebt, khatamPages, nextRamadan, parseRamadan } from '@habit/core';
import { indexOf } from './data';
import { type HabitInput, actions, getState } from './store';

/** Tawaran muncul sejak sebulan sebelumnya; urusan setelahnya (utang, arsip) sampai dua bulan sesudahnya. */
const OFFER_DAYS = 30;
const AFTER_DAYS = 60;

const DAILY = { kind: 'daily' as const };
const BASE: Record<Exclude<HabitRole, 'qadha' | 'khatam'>, Pick<HabitInput, 'name' | 'icon' | 'color' | 'timeOfDay'>> = {
  puasa: { name: 'Puasa Ramadan', icon: 'meal', color: '#1e6b47', timeOfDay: 'anytime' },
  tarawih: { name: 'Tarawih', icon: 'mosque', color: '#6d55c7', timeOfDay: 'evening' },
};

/** Ramadan yang sebentar lagi datang atau sedang berjalan. */
const near = (t: string) => {
  const next = nextRamadan(t);
  return next && diffDays(next.start, t) <= OFFER_DAYS ? next : null;
};

/** Ramadan yang sedang diatur. Setelan tahun lalu tidak berlaku lagi begitu Ramadan berikutnya mendekat. */
export function currentRamadan(raw: string, t: string): Ramadan | null {
  const r = parseRamadan(raw);
  return r && t > addDays(r.end, AFTER_DAYS) && near(t) ? null : r;
}

/** Kebiasaan Ramadan yang masih dipakai, menurut perannya. */
export function ramadanHabits(habits: Record<string, Habit>, r: Ramadan | null): Partial<Record<HabitRole, Habit>> {
  const out: Partial<Record<HabitRole, Habit>> = {};
  if (r) for (const h of Object.values(habits)) if (!h.deleted && !h.archived && h.role && h.role !== 'qadha' && h.endDate && h.startDate <= r.end && h.endDate >= r.start) out[h.role] = h;
  return out;
}

export interface RamadanPlan { start: string; end: string; puasa: boolean; tarawih: boolean; /** 0 = tanpa target khatam. */ khatam: number }

/** Yang sudah berjalan diarsipkan supaya riwayat dan utang puasanya tetap ada. */
const drop = (h: Habit, t: string) => (h.startDate > t ? actions.deleteHabit(h.id) : actions.updateHabit(h.id, { archived: true }));

/** Buat atau sesuaikan kebiasaan Ramadan, lalu nyalakan modenya. */
export function saveRamadan(p: RamadanPlan, t: string) {
  const r = { start: p.start, end: p.end };
  const s = getState();
  const last = parseRamadan(s.settings.ramadan);
  const cur = currentRamadan(s.settings.ramadan, t);
  // Kebiasaan tahun lalu yang belum diarsipkan tidak ikut digeser: riwayat dan utang puasanya milik tahun itu.
  if (last && !cur) for (const h of Object.values(ramadanHabits(s.habits, last))) drop(h, t);
  const mine = ramadanHabits(s.habits, cur ?? r);
  const cat = s.categories['cat-rohani'];
  const common = { frequency: DAILY, unit: 'kali', target: 1, reminder: null, startDate: p.start, endDate: p.end, ...(cat && !cat.deleted && { category: cat.name }) };
  const put = (role: 'puasa' | 'tarawih' | 'khatam', on: boolean, make: () => HabitInput, patch: Partial<Habit> = {}) => {
    const cur = mine[role];
    if (!on) return void (cur && drop(cur, t));
    if (cur) actions.updateHabit(cur.id, { startDate: p.start, endDate: p.end, ...patch });
    else actions.addHabit(make());
  };
  for (const role of ['puasa', 'tarawih'] as const) put(role, p[role], () => ({ ...common, ...BASE[role], role }));
  const pages = khatamPages(r, p.khatam || 1);
  const aim = { total: MUSHAF_PAGES * (p.khatam || 1), from: p.start, by: p.end };
  put('khatam', p.khatam > 0, () => ({ ...common, name: 'Khatam Al-Quran', icon: 'read', color: '#14857a', timeOfDay: 'anytime', unit: 'halaman', target: pages, role: 'khatam', aim }), { target: pages, aim });
  actions.setSettings({ ramadan: `${p.start}/${p.end}` });
}

/** Matikan mode Ramadan. Kebiasaannya ikut disimpan atau dihapus, lihat drop(). */
export function endRamadan(t: string) {
  const s = getState();
  for (const h of Object.values(ramadanHabits(s.habits, parseRamadan(s.settings.ramadan)))) drop(h, t);
  actions.setSettings({ ramadan: '' });
}

export const debtNow = (t: string) => {
  const s = getState();
  return fastDebt(Object.values(s.habits), indexOf(s.checkins), t, s.settings.fastBefore);
};

/** Kebiasaan mencicil utang puasa sampai lunas; yang sudah ada cukup disesuaikan jumlahnya. */
export function saveQadha(t: string) {
  const s = getState();
  const d = debtNow(t);
  const cur = Object.values(s.habits).find((h) => h.role === 'qadha' && !h.deleted);
  if (!d.left) return;
  if (cur) return actions.updateHabit(cur.id, { archived: false, aim: { total: d.owed, from: cur.aim?.from ?? t } });
  const cat = s.categories['cat-rohani'];
  actions.addHabit({
    name: 'Bayar utang puasa', icon: 'meal', color: '#b7802f', timeOfDay: 'anytime', frequency: { kind: 'perWeek', times: 1 }, target: 1, unit: 'hari', reminder: null, startDate: t, role: 'qadha',
    aim: { total: d.left, from: t }, ...(cat && !cat.deleted && { category: cat.name }),
  });
}

/** Tahap mode Ramadan untuk layar Hari Ini. */
export function ramadanStage(raw: string, t: string): { stage: 'soon' | 'on' | 'before' | 'after'; r: Ramadan } | null {
  const set = currentRamadan(raw, t);
  if (set) {
    if (t < set.start) return { stage: 'before', r: set };
    if (t <= set.end) return { stage: 'on', r: set };
    return t <= addDays(set.end, AFTER_DAYS) ? { stage: 'after', r: set } : null;
  }
  const next = near(t);
  return next && t <= addDays(next.start, 9) ? { stage: 'soon', r: next } : null;
}
