import { useState } from 'react';
import { requestNotificationPermission } from '../lib/platform';
import { actions, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import { Icon } from './Icon';

/** Minta izin notifikasi, lalu nyalakan pengingat di perangkat ini. */
export async function enableReminders() {
  if (await requestNotificationPermission().catch(() => false)) actions.setSettings({ reminders: true });
  else toast({ title: 'Izin notifikasi ditolak', body: 'Aktifkan lewat pengaturan sistem atau browser.', icon: 'alert', tone: 'red' });
}

/** Di bawah isian jam: jam itu tidak akan berbunyi selama pengingat mati. */
export function ReminderOff() {
  const on = useStore((s) => s.settings.reminders);
  if (on) return null;
  return <p className="muted small">Pengingat sedang mati di perangkat ini. <button type="button" className="link small-link" onClick={() => void enableReminders()}>Nyalakan</button></p>;
}

const HIDE_KEY = 'habit-tracker:reminders-off-seen';

/** Satu baris di atas daftar Hari Ini, menggantikan lonceng dicoret di tiap baris. Bisa disembunyikan bila memang sengaja mati. */
export function RemindersOffLine() {
  const on = useStore((s) => s.settings.reminders);
  const timed = useStore((s) => Object.values(s.habits).some((h) => !h.deleted && !h.archived && !!h.reminder) || Object.values(s.tasks).some((x) => !x.deleted && !x.doneOn && !!x.time));
  const [seen, setSeen] = useState(() => { try { return !!localStorage.getItem(HIDE_KEY); } catch { return false; } });
  if (on || !timed || seen) return null;
  const hide = () => {
    try { localStorage.setItem(HIDE_KEY, '1'); } catch { /* abaikan */ }
    setSeen(true);
  };
  return (
    <p className="rem-off">
      <span>Pengingat mati di perangkat ini. <button className="link small-link" onClick={() => void enableReminders()}>Nyalakan</button></span>
      <button className="icon-btn small" onClick={hide} aria-label="Sembunyikan keterangan pengingat"><Icon name="close" size={16} /></button>
    </p>
  );
}

/** Jam pengingat di sebuah baris; tanpa lonceng bila pengingat mati di perangkat ini. */
export function ReminderTime({ time }: { time: string }) {
  const on = useStore((s) => s.settings.reminders);
  const label = on ? `Pengingat ${time}` : `Pengingat ${time}, mati di perangkat ini`;
  return <span className="rem" title={label}>{on && <Icon name="bell" size={13} />} {time}</span>;
}
