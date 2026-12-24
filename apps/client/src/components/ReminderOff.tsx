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

/** Jam pengingat di sebuah baris; lonceng dicoret bila pengingat mati di perangkat ini. */
export function ReminderTime({ time }: { time: string }) {
  const on = useStore((s) => s.settings.reminders);
  const label = on ? `Pengingat ${time}` : `Pengingat ${time}, mati di perangkat ini`;
  return <span className={`rem${on ? '' : ' off'}`} title={label}><Icon name={on ? 'bell' : 'bellOff'} size={13} /> {time}</span>;
}
