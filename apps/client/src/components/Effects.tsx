import { dayItems, hasSteps, nextStep, targetOn } from '@habit/core';
import { useEffect } from 'react';
import { indexOf } from '../lib/data';
import { progressOn, stepFor, ticksAt } from '../lib/checkin';
import { fmtNum } from '../lib/format';
import { desktopBridge, scheduleNotifications, stepRef } from '../lib/platform';
import { useStore } from '../lib/store';
import { syncWidget } from '../lib/widget';
import { lang } from '../lib/i18n';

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
      const plain = day.items.filter((i) => !i.skipped && i.habit.kind !== 'avoid');
      const items = plain.map(({ habit: h, done, flexible }) => ({ id: h.id, label: h.name, done, flexible, step: hasSteps(h), now: progressOn(h, todayKey), goal: targetOn(h, todayKey), inc: stepFor(h), unit: h.unit }))
        // Widget hanya memuat 4 baris dan menu tray 12: yang belum selesai didahulukan supaya tetap terjangkau.
        .sort((a, b) => Number(a.done) - Number(b.done));
      desktopBridge()?.setTray?.({ title: day.total ? `Hari ini: ${day.done} dari ${day.total} selesai` : 'Hari ini: tidak ada yang wajib',
        labels: { open: 'Buka Habitku', autostart: 'Jalankan saat komputer menyala', quit: 'Keluar dari Habitku', none: 'Tidak ada kebiasaan tersisa hari ini', keep: 'Habitku tetap berjalan', keepBody: 'Pengingat tetap aktif. Buka atau keluar lewat ikon di system tray.', install: 'Pasang pembaruan', app: 'Aplikasi', reload: 'Muat ulang', full: 'Layar penuh', view: 'Tampilan', zoomIn: 'Perbesar', zoomOut: 'Perkecil', zoomReset: 'Ukuran normal', cut: 'Potong', copy: 'Salin', paste: 'Tempel', selectAll: 'Pilih semua', help: 'Bantuan', shortcuts: 'Pintasan keyboard' },
        // Kebiasaan berlangkah: satu klik di tray mencentang langkah berikutnya, bukan semuanya.
        items: items.map(({ id, label, done, flexible, step, now, goal }) => {
          const next = step && !done ? nextStep(habits[id]!, ticksAt(habits[id]!, todayKey)) : null;
          return { id: next ? stepRef(id, next.k) : id, label: next ? `${label}: ${next.text} (${fmtNum(now)} dari ${fmtNum(goal)})` : label, done, flexible };
        }),
      });
      void syncWidget({
        lang, done: day.done, total: day.total, items, dayStart: settings.dayStart,
        habits: list.filter((h) => h.kind !== 'avoid').map((h) => ({ id: h.id, label: h.name })),
        quick: plain.slice(0, 4).map((i) => ({ id: i.habit.id, label: i.habit.name })),
      }).catch(() => undefined);
    }, 400);
    return () => clearTimeout(t);
  }, [habits, checkins, todayKey, settings.dayStart]);
  return null;
}
