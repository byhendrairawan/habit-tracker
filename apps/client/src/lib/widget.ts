import { addDays, isDoneOn, targetOn, today } from '@habit/core';
import { registerPlugin } from '@capacitor/core';
import { logOnce, progressOn, valueAfter } from './checkin';
import { indexOf } from './data';
import { isNative } from './platform';
import { actions, getState } from './store';
import type { Lang } from './i18n';

/**
 * Jembatan ke widget layar beranda Android (lihat android/.../HabitWidgetPlugin.java).
 * Aplikasi menulis ringkasan hari ini; widget menyimpan centangan yang dibuat dari layar
 * beranda sebagai antrean, lalu aplikasi menerapkannya saat dibuka atau kembali aktif.
 */
interface WidgetPlugin {
  update(o: { json: string }): Promise<void>;
  takePending(): Promise<{ items: { habitId: string; date: string; /** Satu tambahan atau satu langkah, bukan langsung penuh. */ one?: boolean }[] }>;
  /** Kebiasaan dari pintasan ikon yang baru ditekan; hanya sekali. */
  takeShortcut(): Promise<{ habitId?: string }>;
}
const Widget = registerPlugin<WidgetPlugin>('HabitWidget');

export interface WidgetSnapshot {
  lang: Lang;
  done: number;
  total: number;
  items: { id: string; label: string; done: boolean; /** Baru ikut dihitung setelah selesai. */ flexible?: boolean; step: boolean; now: number; goal: number; inc: number; unit: string }[];
  dayStart: number;
  /** Pilihan untuk widget satu kebiasaan. */
  habits: { id: string; label: string }[];
  /** Pintasan saat ikon aplikasi ditekan lama. */
  quick: { id: string; label: string }[];
}

export async function syncWidget(s: WidgetSnapshot) {
  if (!isNative()) return;
  await Widget.update({ json: JSON.stringify({ date: today(), ...s }) });
}

/** Terapkan centangan dari widget pada tanggal centangan dibuat (yang sudah selesai dilewati). */
export async function applyWidgetPending() {
  if (!isNative()) return 0;
  const { items } = await Widget.takePending();
  let n = 0;
  for (const it of items ?? []) {
    const s = getState();
    const h = s.habits[it.habitId];
    if (!h || h.deleted || h.archived || !(it.date <= today() && it.date >= addDays(today(), -30))) continue;
    const idx = indexOf(s.checkins);
    // Total mingguan "terisi" sejak angka pertama, padahal ketukan berikutnya masih menambah.
    if (h.frequency.kind === 'weeklyTotal' ? progressOn(h, it.date) >= targetOn(h, it.date) : isDoneOn(h, idx, it.date)) continue;
    if (it.one) logOnce(h, it.date, true);
    else actions.setValue(h.id, it.date, h.frequency.kind === 'weeklyTotal' ? valueAfter(h, it.date) : targetOn(h, it.date));
    n++;
  }
  return n;
}

async function applyShortcut() {
  const { habitId } = await Widget.takeShortcut();
  const h = habitId ? getState().habits[habitId] : undefined;
  if (h && !h.deleted && !h.archived) logOnce(h, today());
}

let started = false;
export function startWidgetBridge() {
  if (started || !isNative()) return;
  started = true;
  const run = () => void applyWidgetPending().then(applyShortcut).catch(() => undefined);
  run();
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && run());
}
