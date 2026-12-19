import { type Habit, checkInId, isDueOn, indexCheckIns, today } from '@habit/core';
import { Capacitor } from '@capacitor/core';
import { getState } from './store';

export const isNative = () => Capacitor.isNativePlatform();
export const isElectron = () => typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent);
export const isTouch = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

export function platformName() {
  if (isNative()) return Capacitor.getPlatform() === 'android' ? 'Android' : Capacitor.getPlatform();
  if (isElectron()) return /Windows/i.test(navigator.userAgent) ? 'Windows' : 'Linux';
  return 'Web';
}

/** Hash stabil id habit -> id notifikasi integer. */
function notifId(habitId: string, weekday = 0) {
  let h = 0;
  for (const ch of habitId) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return (Math.abs(h) % 1_000_000) * 10 + weekday;
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (isNative()) {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const r = await LocalNotifications.requestPermissions();
    return r.display === 'granted';
  }
  if (typeof Notification === 'undefined') return false;
  if (Notification.permission === 'granted') return true;
  return (await Notification.requestPermission()) === 'granted';
}

let webTimer: ReturnType<typeof setTimeout> | null = null;

/** Jadwalkan ulang semua pengingat. Android: notifikasi terjadwal OS; desktop/web: timer selama aplikasi terbuka. */
export async function scheduleReminders(habits: Habit[], enabled: boolean) {
  const withReminder = enabled ? habits.filter((h) => !h.deleted && !h.archived && h.reminder) : [];
  if (isNative()) {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
    const notifications = withReminder.flatMap((h) => {
      const [hour, minute] = h.reminder!.split(':').map(Number) as [number, number];
      const days = h.frequency.kind === 'weekdays' ? h.frequency.days : [-1];
      return days.map((d) => ({
        id: notifId(h.id, d + 1),
        title: `${h.icon} ${h.name}`,
        body: 'Waktunya menjalankan kebiasaanmu.',
        // Capacitor: weekday 1 = Minggu
        schedule: { on: d >= 0 ? { weekday: d + 1, hour, minute } : { hour, minute }, allowWhileIdle: true },
      }));
    });
    if (notifications.length) await LocalNotifications.schedule({ notifications });
    return;
  }
  if (webTimer) clearTimeout(webTimer);
  if (!withReminder.length || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const nowD = new Date();
  const mins = nowD.getHours() * 60 + nowD.getMinutes();
  const upcoming = withReminder
    .map((h) => {
      const [hh, mm] = h.reminder!.split(':').map(Number) as [number, number];
      return { h, at: hh * 60 + mm };
    })
    .filter((x) => x.at > mins)
    .sort((a, b) => a.at - b.at)[0];
  if (!upcoming) return;
  const delay = (upcoming.at - mins) * 60_000 - nowD.getSeconds() * 1000;
  webTimer = setTimeout(() => {
    const s = getState();
    const h = s.habits[upcoming.h.id];
    const idx = indexCheckIns(Object.values(s.checkins));
    const k = today();
    const c = s.checkins[checkInId(h?.id ?? '', k)];
    const done = !!h && !!c && !c.deleted && c.value >= h.target;
    if (h && isDueOn(h, idx, k) && !done)
      new Notification(`${h.icon} ${h.name}`, { body: 'Waktunya menjalankan kebiasaanmu.', icon: './icon.svg' });
    void scheduleReminders(Object.values(getState().habits), getState().settings.reminders);
  }, delay);
}
