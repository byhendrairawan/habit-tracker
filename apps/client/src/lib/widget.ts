import { addDays, isDoneOn, today } from '@habit/core';
import { registerPlugin } from '@capacitor/core';
import { indexOf } from './data';
import { handleReminderAction, isNative } from './platform';
import { getState } from './store';

/**
 * Jembatan ke widget layar beranda Android (lihat android/.../HabitWidgetPlugin.java).
 * Aplikasi menulis ringkasan hari ini; widget menyimpan centangan yang dibuat dari layar
 * beranda sebagai antrean, lalu aplikasi menerapkannya saat dibuka atau kembali aktif.
 */
interface WidgetPlugin {
  update(o: { json: string }): Promise<void>;
  takePending(): Promise<{ items: { habitId: string; date: string }[] }>;
}
const Widget = registerPlugin<WidgetPlugin>('HabitWidget');

export interface WidgetSnapshot {
  done: number;
  total: number;
  items: { id: string; label: string; done: boolean; /** Baru ikut dihitung setelah selesai. */ flexible?: boolean }[];
}

export async function syncWidget(s: WidgetSnapshot) {
  if (!isNative()) return;
  await Widget.update({ json: JSON.stringify({ date: today(), ...s, items: s.items.slice(0, 4) }) });
}

/** Terapkan centangan dari widget pada tanggal centangan dibuat (yang sudah selesai dilewati). */
export async function applyWidgetPending() {
  if (!isNative()) return 0;
  const { items } = await Widget.takePending();
  let n = 0;
  for (const it of items ?? []) {
    const s = getState();
    const h = s.habits[it.habitId];
    if (!h || h.deleted || !(it.date <= today() && it.date >= addDays(today(), -30))) continue;
    const idx = indexOf(s.checkins);
    if (isDoneOn(h, idx, it.date) && h.frequency.kind !== 'weeklyTotal') continue;
    handleReminderAction('done', h.id, it.date);
    n++;
  }
  return n;
}

let started = false;
export function startWidgetBridge() {
  if (started || !isNative()) return;
  started = true;
  const run = () => void applyWidgetPending().catch(() => undefined);
  run();
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && run());
}
