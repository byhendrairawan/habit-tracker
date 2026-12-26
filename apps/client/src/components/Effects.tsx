import { dayItems } from '@habit/core';
import { useEffect } from 'react';
import { indexOf } from '../lib/data';
import { desktopBridge, scheduleNotifications } from '../lib/platform';
import { useStore } from '../lib/store';
import { syncWidget } from '../lib/widget';

/**
 * Efek samping yang mengikuti data (notifikasi, menu tray, widget). Dipisah dari App agar
 * setiap centang tidak menggambar ulang seluruh aplikasi.
 */
export function Effects({ todayKey }: { todayKey: string }) {
  const habits = useStore((s) => s.habits);
  const checkins = useStore((s) => s.checkins);
  const settings = useStore((s) => s.settings);
  const tasks = useStore((s) => s.tasks);
  useEffect(() => {
    const t = setTimeout(() => void scheduleNotifications({ habits, checkins, settings, tasks }).catch(() => undefined), 800);
    return () => clearTimeout(t);
  }, [habits, checkins, tasks, todayKey, settings.reminders, settings.dailySummary, settings.summaryTime, settings.dayStart, settings.city, settings.salatMethod, settings.salatAdjust, settings.salatLead, settings.ramadan, settings.sahurLead, settings.buka]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const t = setTimeout(() => {
      const list = Object.values(habits).filter((h) => !h.deleted && !h.archived);
      const day = dayItems(list, indexOf(checkins), todayKey);
      const items = day.items.filter((i) => !i.skipped && i.habit.kind !== 'avoid').map((i) => ({ id: i.habit.id, label: i.habit.name, done: i.done, flexible: i.flexible }))
        // Widget hanya memuat 4 baris dan menu tray 12: yang belum selesai didahulukan supaya tetap terjangkau.
        .sort((a, b) => Number(a.done) - Number(b.done));
      desktopBridge()?.setTray?.({ title: day.total ? `Hari ini: ${day.done} dari ${day.total} selesai` : 'Hari ini: tidak ada yang wajib', items });
      void syncWidget({ done: day.done, total: day.total, items }).catch(() => undefined);
    }, 400);
    return () => clearTimeout(t);
  }, [habits, checkins, todayKey, settings.dayStart]);
  return null;
}
