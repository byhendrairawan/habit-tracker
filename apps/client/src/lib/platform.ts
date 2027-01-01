import { type Habit, type Task, addDays, aimOf, checkInId, dayScore, habitStreak, type CheckInIndex, countsOn, dayOf, getDayStart, hasSteps, hasTick, isAvoid, isDoneOn, isDueOn, isScheduled, openTasks, parseRamadan, periodMet, periodOf, plantOf, stageOf, periodProgressUntil, ramadanDay, remindersOf, targetOn, ticksOf, today, valueOn, weekday, stepsOf } from '@habit/core';
import { Capacitor } from '@capacitor/core';
import type { LocalNotificationSchema } from '@capacitor/local-notifications';
import { HABIT_GLYPHS, habitGlyphKey } from '../components/Glyph';
import { indexOf } from './data';
import { fmtNum, pairLabel, shortDate, whereLabel } from './format';
import { type PlaceSettings, clock, prayerAt, prayerName, timesFor } from './salat';
import { type Settings, type State, getState } from './store';
import { toast } from './toast';

export const isNative = () => Capacitor.isNativePlatform();
export const isElectron = () => typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent);
export const isTouch = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

export type PlatformId = 'android' | 'windows' | 'linux' | 'web';
export function platformId(): PlatformId {
  if (isNative()) return 'android';
  if (isElectron()) return /Windows/i.test(navigator.userAgent) ? 'windows' : 'linux';
  return 'web';
}
export function platformName() {
  return { android: 'Android', windows: 'Windows', linux: 'Linux', web: 'Web' }[platformId()];
}

/**
 * Hash stabil id habit -> id notifikasi integer.
 * slot: 0..9 untuk pengingat berulang per hari (0 = harian, 1..7 = Minggu..Sabtu),
 * 10..23 untuk pengingat sekali jalan 14 hari ke depan (jadwal fleksibel). r = urutan jam pengingat (0..4).
 * Waktu salat memakai PRAYER_ID + notifId(kebiasaan, waktu, hari), dengan hari 0..39.
 */
export function notifId(habitId: string, r = 0, slot = 0) {
  let h = 0;
  for (const ch of habitId) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return (Math.abs(h) % 100_000) * 200 + r * 40 + slot;
}
const SUMMARY_ID = 99_000_000;
const TEST_ID = 99_100_000;
const SNOOZE_ID = 99_200_000;
/** Pengingat tugas: 99.300.000 + 0..99.999. */
const TASK_ID = 99_300_000;
/** Pengingat sahur (99.400.000 + hari) dan berbuka (99.400.100 + hari). */
const FAST_ID = 99_400_000;
const BUKA_OFFSET = 100;
/** Pengingat waktu salat: 30.000.000 + notifId(kebiasaan, waktu, hari). */
const PRAYER_ID = 30_000_000;
/** Pengingat untuk membuka aplikasi sebelum jadwal sekali jalan habis. */
const RENEW_ID = 99_500_000;
const ACTION_TYPE = 'HABIT_REMINDER';
/** Awalan id di tombol notifikasi desktop yang menandakan tugas, bukan kebiasaan. */
const TASK_PREFIX = 'task:';
const SNOOZE_MIN = 15;
/** Pengingat satu langkah (waktu salat) menyebut kebiasaan dan langkahnya: 'id#k'. */
export const stepRef = (habitId: string, k: number) => `${habitId}#${k}`;
function splitRef(ref: string): { id: string; k?: number } {
  const i = ref.indexOf('#');
  return i < 0 ? { id: ref } : { id: ref.slice(0, i), k: Number(ref.slice(i + 1)) };
}
/** Jadwal yang bisa diulang oleh sistem tanpa membuka aplikasi. */
const repeatable = (h: Habit) => h.frequency.kind === 'daily' || h.frequency.kind === 'weekdays';

export async function notificationPermission(): Promise<'granted' | 'denied' | 'default' | 'unsupported'> {
  if (isNative()) {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const r = await LocalNotifications.checkPermissions();
    return r.display === 'granted' ? 'granted' : r.display === 'denied' ? 'denied' : 'default';
  }
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (isNative()) {
    lastPlan = '';
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const r = await LocalNotifications.requestPermissions();
    return r.display === 'granted';
  }
  if (typeof Notification === 'undefined') return false;
  if (Notification.permission === 'granted') return true;
  return (await Notification.requestPermission()) === 'granted';
}

/**
 * Izin "Alarm & pengingat" (Android 12 ke atas). Tanpa izin ini pengingat tetap muncul, tetapi bisa terlambat.
 * Diminta hanya lewat tombol: bawaan plugin membuka layar izin itu setiap kali notifikasi dijadwalkan.
 */
export async function exactAlarms(): Promise<boolean> {
  if (!isNative()) return true;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  return LocalNotifications.checkExactNotificationSetting().then((r) => r.exact_alarm === 'granted', () => false);
}
export async function requestExactAlarms(): Promise<boolean> {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  await LocalNotifications.changeExactNotificationSetting();
  const ok = await exactAlarms();
  // Pasang ulang agar pengingat yang sudah terjadwal ikut tepat waktu.
  await scheduleNotifications(getState());
  return ok;
}
async function scheduleNative(notifications: LocalNotificationSchema[], exact?: boolean) {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const isExactNotification = exact ?? (await exactAlarms());
  await LocalNotifications.schedule({ notifications: notifications.map((n) => ({ ...n, isExactNotification })) });
}

const label = (h: Habit) => HABIT_GLYPHS[habitGlyphKey(h.icon) ?? '']?.label ?? '';
export const reminderBody = (h: Habit) => [whereLabel(h), pairLabel(h), reminderDetail(h)].filter(Boolean).join('. ');
const reminderDetail = (h: Habit) =>
  isAvoid(h) ? 'Hari ini tetap dihindari.'
  : h.frequency.kind === 'weeklyTotal' ? `Target minggu ini: ${fmtNum(h.target)} ${h.unit}.`
  : hasSteps(h) ? stepsOf(h).map((x) => x.text).join(', ')
  : h.target > 1 ? `Target hari ini: ${fmtNum(h.target)} ${h.unit}.` : 'Belum dicentang hari ini.';

/** Perlu diingatkan sekarang? Belum selesai, tidak dilewati, dan masih terjadwal hari ini. */
function needsReminder(s: Pick<State, 'habits' | 'checkins'>, ref: string, k: string) {
  const { id: habitId, k: step } = splitRef(ref);
  const cur = s.habits[habitId];
  if (!cur || cur.deleted || cur.archived) return false;
  const idx = indexOf(s.checkins);
  if (!isDueOn(cur, idx, k)) return false;
  const c = s.checkins[checkInId(cur.id, k)];
  if (c && !c.deleted && c.value < 0) return false; // dilewati
  if (step !== undefined) return hasSteps(cur) && !hasTick(ticksOf(cur, c), step);
  if (isAvoid(cur)) return true;
  if (cur.frequency.kind === 'weeklyTotal') return !periodMet(cur, idx, k);
  return !isDoneOn(cur, idx, k);
}
const hm = (s: string) => s.split(':').map(Number) as [number, number];

function summaryText(state: Pick<State, 'habits' | 'checkins' | 'tasks'>, date: string) {
  const habits = Object.values(state.habits).filter((h) => !h.deleted && !h.archived);
  const idx = indexOf(state.checkins);
  const s = dayScore(habits, idx, date);
  const left = s.due - s.done;
  const tasks = openTasks(Object.values(state.tasks), date).length;
  const body = left > 0 ? `Masih ada ${left} dari ${s.due} kebiasaan${tasks ? ` dan ${tasks} tugas` : ''} yang belum dicentang hari ini.` : tasks ? `Masih ada ${tasks} tugas yang belum selesai hari ini.` : '';
  return { left: left + tasks, due: s.due, tasks, body };
}

/** Kirim notifikasi sistem sekarang (desktop/web) atau beberapa detik lagi (Android). */
export async function notifyNow(title: string, body: string, habitId?: string) {
  if (isNative()) {
    await scheduleNative([{ id: TEST_ID, title, body, schedule: { at: new Date(Date.now() + 1500), allowWhileIdle: true } }]);
    return;
  }
  const desk = desktopBridge();
  if (desk?.notify) {
    // Electron: notifikasi native (lihat apps/desktop/main.cjs).
    desk.notify({ title, body, habitId });
    return;
  }
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    const n = new Notification(title, { body, icon: './icon-192.png' });
    n.onclick = () => window.focus();
  }
}

/** Keadaan pembaruan dari proses utama Electron (apps/desktop/updater.cjs). */
export interface DesktopUpdateState {
  supported: boolean;
  mode?: 'auto' | 'manual';
  status?: 'idle' | 'checking' | 'current' | 'downloading' | 'ready' | 'installing' | 'error';
  version?: string;
  progress?: number;
  message?: string;
}

/** Jembatan Electron (preload.cjs). */
interface DesktopBridge {
  notify?: (o: { title: string; body: string; habitId?: string }) => void;
  onAction?: (fn: (a: { action: string; habitId?: string }) => void) => void;
  setTray?: (o: { title: string; labels: Record<string, string>; items: { id: string; label: string; done: boolean }[] }) => void;
  setAutostart?: (on: boolean) => void;
  /** Warna latar jendela sebelum halaman tergambar (warna CSS dari tema aktif). */
  setTheme?: (bg: string) => void;
  getAutostart?: () => Promise<boolean>;
  update?: {
    get: () => Promise<DesktopUpdateState>;
    check: () => Promise<DesktopUpdateState>;
    install: () => Promise<boolean>;
    setAuto: (on: boolean) => void;
    onState: (fn: (s: DesktopUpdateState) => void) => void;
  };
  backup?: {
    list: () => Promise<{ name: string; size: number; mtime: number }[]>;
    write: (name: string, data: string) => Promise<boolean>;
    read: (name: string) => Promise<string>;
    remove: (name: string) => Promise<boolean>;
    open: () => Promise<string>;
    dir: () => Promise<string>;
  };
}
export const desktopBridge = (): DesktopBridge | undefined => (typeof window !== 'undefined' ? (window as unknown as { habitDesktop?: DesktopBridge }).habitDesktop : undefined);

/** Jalankan aksi dari tombol notifikasi / menu tray / widget: selesai pada `k` (bawaan hari ini) atau tunda 15 menit. */
export function handleReminderAction(action: string, habitId: string | undefined, k = today()) {
  if (!habitId) return;
  const s = getState();
  if (habitId.startsWith(TASK_PREFIX)) {
    const x = s.tasks[habitId.slice(TASK_PREFIX.length)];
    if (!x || x.deleted || x.doneOn) return;
    if (action === 'snooze') return void snooze(habitId, x.text, TASK_BODY, k);
    if (action !== 'done') return;
    actionsRef?.updateTask(x.id, { doneOn: k });
    toast({ title: `${x.text} selesai`, icon: 'check' });
    return;
  }
  const { id, k: step } = splitRef(habitId);
  const h = s.habits[id];
  if (!h || h.deleted || h.archived) return;
  if (step !== undefined) {
    const text = stepsOf(h).find((x) => x.k === step)?.text;
    if (!text) return;
    if (action === 'snooze') return void snooze(habitId, text, h.name, k);
    if (action !== 'done') return;
    actionsRef?.tickStep(h.id, k, step, true);
    toast({ title: `${text} selesai`, body: h.name, icon: 'check' });
    celebrate(h.id, k);
    return;
  }
  if (action === 'done') {
    if (isAvoid(h)) return;
    const idx = indexOf(s.checkins);
    if (h.frequency.kind === 'weeklyTotal') {
      if (!periodMet(h, idx, k)) actionsRef?.setValue(h.id, k, valueOn(idx, h.id, k) + Math.max(0, targetOn(h, k) - periodProgressUntil(h, idx, k)));
    } else if (!isDoneOn(h, idx, k)) actionsRef?.setValue(h.id, k, targetOn(h, k));
    toast({ title: `${h.name} selesai`, icon: 'check' });
    celebrate(h.id, k);
  } else if (action === 'snooze') {
    void snooze(h.id, h.name, reminderBody(h), k);
  }
}

const TASK_BODY = 'Tugas hari ini.';

/** Masih perlu diingatkan? `id` milik kebiasaan, atau tugas bila berawalan TASK_PREFIX. */
function stillOpen(s: Pick<State, 'habits' | 'checkins' | 'tasks'>, id: string) {
  if (!id.startsWith(TASK_PREFIX)) return needsReminder(s, id, today());
  const x = s.tasks[id.slice(TASK_PREFIX.length)];
  return !!x && !x.deleted && !x.doneOn;
}

/** Id yang ditunda di Android; null berarti belum diperiksa sejak aplikasi dibuka. */
let snoozedIds: Set<string> | null = null;
const snoozeNotifId = (id: string) => SNOOZE_ID + ((notifId(id) / 200) % 100_000);

async function snooze(id: string, title: string, body: string, date: string) {
  const at = new Date(Date.now() + SNOOZE_MIN * 60_000);
  if (isNative()) {
    await scheduleNative([{ id: snoozeNotifId(id), title, body, actionTypeId: ACTION_TYPE, extra: { habitId: id, date }, schedule: { at, allowWhileIdle: true } }]);
    snoozedIds?.add(id);
    return;
  }
  snoozed++;
  setTimeout(() => {
    snoozed--;
    if (stillOpen(getState(), id)) void notifyNow(title, body, id);
  }, SNOOZE_MIN * 60_000);
  toast({ title: `Diingatkan lagi ${SNOOZE_MIN} menit`, body: title, icon: 'bell' });
}

/** Batalkan pengingat yang ditunda bila kebiasaan atau tugasnya sudah selesai, dilewati, atau dihapus. */
async function dropStaleSnoozes(state: Pick<State, 'habits' | 'checkins' | 'tasks'>) {
  if (snoozedIds && !snoozedIds.size) return;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  if (!snoozedIds) {
    const { notifications } = await LocalNotifications.getPending();
    snoozedIds = new Set(notifications.filter((n) => n.id >= SNOOZE_ID && n.id < SNOOZE_ID + 100_000).map((n) => (n.extra as { habitId?: string } | undefined)?.habitId ?? '').filter(Boolean));
  }
  const stale = [...snoozedIds].filter((id) => !stillOpen(state, id));
  if (!stale.length) return;
  await LocalNotifications.cancel({ notifications: stale.map((id) => ({ id: snoozeNotifId(id) })) });
  for (const id of stale) snoozedIds.delete(id);
}

interface ReminderActions {
  setValue: (habitId: string, date: string, value: number) => void;
  tickStep: (habitId: string, date: string, k: number, on?: boolean) => void;
  updateTask: (id: string, patch: { doneOn: string }) => unknown;
}
let actionsRef: ReminderActions | null = null;
let registered = false;
async function registerActions() {
  if (registered) return;
  registered = true;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  await LocalNotifications.registerActionTypes({
    types: [{ id: ACTION_TYPE, actions: [{ id: 'done', title: 'Selesai' }, { id: 'snooze', title: `Tunda ${SNOOZE_MIN} menit` }] }],
  });
}

/** Pasang pendengar tombol notifikasi (Android & desktop). Panggil sekali saat aplikasi mulai. */
export function initReminderActions(actions: ReminderActions) {
  actionsRef = actions;
  if (isNative()) {
    void registerActions().catch(() => undefined);
    void import('@capacitor/local-notifications').then(({ LocalNotifications }) =>
      LocalNotifications.addListener('localNotificationActionPerformed', (a) => {
        const extra = a.notification.extra as { habitId?: string; date?: string; time?: string } | undefined;
        if (a.actionId === 'done' || a.actionId === 'snooze') handleReminderAction(a.actionId, extra?.habitId, reminderDay(extra));
      }),
    ).catch(() => undefined);
  }
  desktopBridge()?.onAction?.((a) => {
    // Menu aplikasi (Bantuan > Pintasan keyboard) memakai jalur yang sama dengan menu tray.
    if (a.action === 'shortcuts') return void window.dispatchEvent(new Event('habit:shortcuts'));
    handleReminderAction(a.action, a.habitId);
  });
}


/** Hari yang dimaksud sebuah pengingat Android. Pengingat berulang hanya membawa jam: yang dimaksud kemunculan terakhirnya. */
export function reminderDay(extra: { date?: string; time?: string } | undefined, nowD = new Date()) {
  const T = dayOf(nowD);
  if (extra?.date) return extra.date < T ? extra.date : T;
  if (!extra?.time) return T;
  const last = new Date(nowD);
  last.setHours(...hm(extra.time), 0, 0);
  if (last > nowD) last.setDate(last.getDate() - 1);
  return dayOf(last);
}

/** Pengingat jatuh tempo diperiksa sesering ini: penghitung waktu berhenti saat komputer tidur, jam sistem tidak. */
const CHECK_MS = 30_000;
/** Pengingat sampai saat ini sudah ditampilkan; yang terlewat selama tidur ditampilkan begitu komputer bangun. */
let firedUntil = 0;
/** Pengingat pada jadwal terakhir; hanya ini yang boleh menyusul, bukan jam lampau yang baru saja ditambahkan. */
let planned = new Set<string>();
let webTimer: ReturnType<typeof setTimeout> | null = null;
/** Waktu pengingat desktop berikutnya dan jumlah pengingat yang ditunda; keduanya hilang bila aplikasi dimulai ulang. */
let nextFireAt = 0;
let snoozed = 0;

/** Sedang ada pekerjaan yang akan terputus bila aplikasi dimulai ulang untuk pembaruan? */
export function isBusy(now = Date.now()) {
  if (snoozed > 0 || (nextFireAt >= now - 5_000 && nextFireAt - now < 2 * 60_000)) return true;
  if ([...document.querySelectorAll('[role="dialog"]')].some((el) => !el.matches('.lock-screen, .onboard'))) return true;
  const el = document.activeElement;
  return (el instanceof HTMLInputElement && !['checkbox', 'radio', 'button'].includes(el.type) && el.value !== '') || (el instanceof HTMLTextAreaElement && el.value !== '');
}

/** Jadwal terakhir yang dipasang di Android; jadwal yang sama tidak dipasang ulang. */
let lastPlan = '';
/** Android membatasi alarm per aplikasi (500); sisakan ruang untuk ringkasan dan tunda. */
const MAX_ALARMS = 370;

/** Saat jam itu tiba pada hari `d`. Jam sebelum pergantian hari jatuh pada tanggal berikutnya. */
const at = (d: string, hour: number, minute: number) => {
  const x = new Date(`${hour < getDayStart() ? addDays(d, 1) : d}T00:00:00`);
  x.setHours(hour, minute, 0, 0);
  return x;
};

/**
 * Pengingat yang dipasang ke sistem Android. Hari yang sudah selesai atau dilewati (termasuk libur) tidak
 * diingatkan: pengingat berulang untuk hari itu diganti pengingat sekali jalan pada minggu berikutnya.
 */
export function planReminders(habits: Habit[], idx: CheckInIndex, T: string, nowMs: number, simple = false): LocalNotificationSchema[] {
  const out = habits.flatMap((h) =>
    remindersOf(h).flatMap((time, r): LocalNotificationSchema[] => {
      const [hour, minute] = hm(time);
      const base = { title: h.name, body: reminderBody(h), actionTypeId: ACTION_TYPE, extra: { habitId: h.id, time }, ...(label(h) ? { summaryText: label(h) } : {}) };
      const once = (d: string, slot: number) => ({ ...base, extra: { habitId: h.id, date: d }, id: notifId(h.id, r, slot), schedule: { at: at(d, hour, minute), allowWhileIdle: true } });
      if (!repeatable(h)) {
        // Jadwal fleksibel: kirim sekali per hari yang benar-benar terjadwal, 14 hari ke depan.
        return Array.from({ length: 14 }, (_, i) => i)
          .filter((i) => {
            const d = addDays(T, i);
            if (at(d, hour, minute).getTime() <= nowMs || !isDueOn(h, idx, d) || !countsOn(h, idx, d)) return false;
            return i > 0 || isAvoid(h) || (h.frequency.kind === 'weeklyTotal' ? !periodMet(h, idx, d) : !isDoneOn(h, idx, d));
          })
          .map((i) => once(addDays(T, i), 10 + i));
      }
      // Capacitor: weekday 1 = Minggu. Jam sebelum pergantian hari berbunyi pada hari kalender berikutnya.
      const shift = hour < getDayStart() ? 1 : 0;
      const weekly = (wd: number) => ({ ...base, id: notifId(h.id, r, wd + 1), schedule: { on: { weekday: ((wd + shift) % 7) + 1, hour, minute }, allowWhileIdle: true } });
      const daily = { ...base, id: notifId(h.id, r, 0), schedule: { on: { hour, minute }, allowWhileIdle: true } };
      const usual = h.frequency.kind === 'weekdays' ? h.frequency.days.map(weekly) : [daily];
      if (simple) return usual;
      const needed = (d: string) => countsOn(h, idx, d) && (isAvoid(h) || !isDoneOn(h, idx, d));
      const week = Array.from({ length: 7 }, (_, i) => addDays(T, i))
        .filter((d) => h.frequency.kind !== 'weekdays' || h.frequency.days.includes(weekday(d)))
        // Jam yang sudah lewat hari ini berarti kemunculan berikutnya minggu depan.
        .map((d) => (at(d, hour, minute).getTime() <= nowMs ? addDays(d, 7) : d));
      if (week.every(needed)) return usual;
      return week.flatMap((d): LocalNotificationSchema[] => {
        if (needed(d)) return [weekly(weekday(d))];
        for (let k = addDays(d, 7), n = 0; n < 8; n++, k = addDays(k, 7)) if (isScheduled(h, k) && needed(k)) return [once(k, 10 + weekday(d))];
        return [];
      });
    }),
  );
  return !simple && out.length > MAX_ALARMS ? planReminders(habits, idx, T, nowMs, true) : out;
}

type FastSettings = PlaceSettings & Pick<Settings, 'salatLead' | 'ramadan' | 'sahurLead' | 'buka'>;
interface TimedReminder { id: number; ref: string; /** Penanda jadwal: jamnya bergeser tiap hari. */ tag: string; date: string; /** Urutan hari mulai `T` (0 = hari ini). */ day: number; when: number; title: string; body: string; open: (s: Pick<State, 'habits' | 'checkins'>) => boolean }

/**
 * Android membatasi alarm per aplikasi sampai 500; sisakan ruang untuk tunda, uji, dan pengingat buka aplikasi.
 * Pengingat sekali jalan (salat, sahur, berbuka, ringkasan) dipasang sampai PLAN_DAYS hari ke depan selama
 * masih muat, paling sedikit MIN_DAYS. Pengingat kebiasaan berjadwal fleksibel dipasang FLEX_DAYS hari.
 */
const ALARM_LIMIT = 480;
export const PLAN_DAYS = 35;
const MIN_DAYS = 7;
const FLEX_DAYS = 14;
/** Jam pengingat untuk membuka aplikasi, sehari sebelum jadwal sekali jalan habis. */
const RENEW_HOUR = 20;

/** Pengingat waktu salat, sahur, dan berbuka untuk `days` hari mulai `T`, dari jadwal kota yang dipilih. */
export function prayerReminders(habits: Habit[], idx: CheckInIndex, T: string, s: FastSettings, days = PLAN_DAYS): TimedReminder[] {
  const salat = s.salatLead >= 0 ? habits.filter((h) => h.salat && hasSteps(h)) : [];
  const fast = parseRamadan(s.ramadan);
  const puasa = fast && habits.find((h) => h.role === 'puasa' && h.startDate === fast.start);
  if (!salat.length && !puasa) return [];
  const out: TimedReminder[] = [];
  for (let i = 0; i < days; i++) {
    const d = addDays(T, i);
    const t = timesFor(s, d);
    if (!t) continue;
    for (const h of salat) {
      if (!countsOn(h, idx, d)) continue;
      const ticks = ticksOf(h, idx.get(h.id)?.get(d));
      for (const { k, text } of stepsOf(h)) {
        if (!prayerName(k) || hasTick(ticks, k)) continue;
        const ref = stepRef(h.id, k);
        out.push({
          id: PRAYER_ID + notifId(h.id, k, i), ref, tag: ref, date: d, day: i, when: prayerAt(t, k) - s.salatLead * 60_000,
          title: `${text}, ${clock(prayerAt(t, k))}`, body: s.salatLead > 0 ? `${s.salatLead} menit lagi di ${t.place.name}.` : `Sudah masuk waktunya di ${t.place.name}.`,
          open: (st) => needsReminder(st, ref, d),
        });
      }
    }
    const n = fast && puasa ? ramadanDay(fast, d) : null;
    if (!n || !puasa || !countsOn(puasa, idx, d)) continue;
    // Yang dilewati (haid, sakit, bepergian) tidak perlu dibangunkan sahur.
    const open = (st: Pick<State, 'habits' | 'checkins'>) => { const c = st.checkins[checkInId(puasa.id, d)]; return !c || c.deleted || c.value >= 0; };
    if (s.sahurLead >= 0) out.push({ id: FAST_ID + i, ref: '', tag: 'sahur', date: d, day: i, when: t.subuh - s.sahurLead * 60_000, title: `Sahur, imsak ${clock(t.imsak)}`, body: `Hari ke-${n} Ramadan. Subuh ${clock(t.subuh)} di ${t.place.name}.`, open });
    if (s.buka) out.push({ id: FAST_ID + BUKA_OFFSET + i, ref: puasa.id, tag: 'buka', date: d, day: i, when: t.magrib, title: `Berbuka, ${clock(t.magrib)}`, body: `Sudah masuk waktu Magrib di ${t.place.name}.`, open });
  }
  return out;
}

const planPrayers = (list: TimedReminder[], nowMs: number): { day: number; notification: LocalNotificationSchema }[] =>
  list.filter((x) => x.when > nowMs).map((x) => ({
    day: x.day,
    notification: {
      id: x.id, title: x.title, body: x.body, schedule: { at: new Date(x.when), allowWhileIdle: true },
      ...(x.ref && { actionTypeId: ACTION_TYPE, extra: { habitId: x.ref, date: x.date } }),
    },
  }));

/** Tugas belum selesai yang jamnya belum lewat, paling banyak 30 yang terdekat (batas alarm Android). */
const timedTasks = (tasks: Task[], nowMs: number) =>
  tasks.filter((t) => !t.deleted && !t.doneOn && t.time)
    .map((t) => ({ task: t, when: at(t.date, ...hm(t.time!)) }))
    .filter((x) => x.when.getTime() > nowMs)
    .sort((a, b) => a.when.getTime() - b.when.getTime())
    .slice(0, 30);

export const planTasks = (tasks: Task[], nowMs: number): LocalNotificationSchema[] =>
  timedTasks(tasks, nowMs).map(({ task, when }) => ({ id: TASK_ID + ((notifId(task.id) / 200) % 100_000), title: task.text, body: TASK_BODY, actionTypeId: ACTION_TYPE, extra: { habitId: TASK_PREFIX + task.id }, schedule: { at: when, allowWhileIdle: true } }));

/** Ringkasan harian untuk hari ke-`i` mulai `T`, atau null bila tidak perlu dikirim. */
function summaryOn(state: Pick<State, 'habits' | 'checkins' | 'tasks' | 'settings'>, T: string, i: number, nowMs: number): LocalNotificationSchema | null {
  const [hour, minute] = hm(state.settings.summaryTime);
  const d = addDays(T, i);
  const when = at(d, hour, minute);
  if (when.getTime() <= nowMs) return null;
  const s = summaryText(state, d);
  if ((s.due === 0 && !s.tasks) || (i === 0 && s.left === 0)) return null;
  return {
    id: SUMMARY_ID + i, title: 'Ringkasan hari ini',
    body: i === 0 || s.due === 0 ? s.body : `${s.due} kebiasaan terjadwal hari ini. Sudah dicentang semua?`,
    schedule: { at: when, allowWhileIdle: true },
  };
}

/**
 * Pengingat sekali jalan di Android: waktu salat, sahur, berbuka, dan ringkasan harian. Jamnya bergeser tiap hari,
 * jadi sistem tidak bisa mengulangnya sendiri. Dipasang sebanyak mungkin hari (sampai PLAN_DAYS) yang muat di
 * `room` alarm, paling sedikit MIN_DAYS. `more`: masih ada pengingat sesudah hari terakhir yang dipasang.
 */
export function planAhead(state: Pick<State, 'habits' | 'checkins' | 'tasks' | 'settings'>, T: string, nowMs: number, room = ALARM_LIMIT) {
  const { reminders, dailySummary } = state.settings;
  const active = Object.values(state.habits).filter((h) => !h.deleted && !h.archived);
  const prayers: LocalNotificationSchema[][] = Array.from({ length: PLAN_DAYS + 1 }, () => []);
  const summary: (LocalNotificationSchema | null)[] = Array.from({ length: PLAN_DAYS + 1 }, (_, i) => (dailySummary ? summaryOn(state, T, i, nowMs) : null));
  if (reminders) for (const n of planPrayers(prayerReminders(active, indexOf(state.checkins), T, state.settings, PLAN_DAYS + 1), nowMs)) prayers[n.day]!.push(n.notification);
  const count = (i: number) => prayers[i]!.length + (summary[i] ? 1 : 0);
  let days = PLAN_DAYS;
  let total = 0;
  for (let i = 0; i < days; i++) total += count(i);
  while (days > MIN_DAYS && total > room) total -= count(--days);
  // Ringkasan dihitung dari jadwal kebiasaan, jadi selalu berlanjut selama dinyalakan.
  const more = dailySummary || prayers.slice(days).some((x) => x.length > 0);
  return {
    prayers: prayers.slice(0, days).flat(),
    summary: summary.slice(0, days).filter((x): x is LocalNotificationSchema => !!x),
    days,
    more,
  };
}

/**
 * Pengingat untuk membuka aplikasi pada malam sebelum hari terakhir yang dipasang (`until` = jumlah hari yang
 * dipasang mulai `T`). Membuka aplikasi memasang jadwal baru dan menggeser pengingat ini, jadi ia hanya muncul
 * bila aplikasi lama tidak dibuka. Tanpa ini pengingat salat berhenti tanpa tanda.
 */
export function renewReminder(T: string, until: number, nowMs: number): LocalNotificationSchema | null {
  const last = addDays(T, until - 1);
  const when = at(addDays(T, Math.max(0, until - 2)), RENEW_HOUR, 0);
  if (when.getTime() <= nowMs) return null;
  return {
    id: RENEW_ID, title: 'Buka Habitku sebentar',
    body: `Pengingat salat, sahur, dan lainnya terpasang sampai ${shortDate(last)}. Buka aplikasinya supaya jadwalnya diperpanjang.`,
    schedule: { at: when, allowWhileIdle: true },
  };
}

/**
 * Jadwalkan ulang semua notifikasi.
 * Android: dijadwalkan sistem (tetap muncul saat aplikasi tertutup).
 * Desktop/web: timer selama aplikasi terbuka; isi dihitung saat waktunya tiba.
 */
export async function scheduleNotifications(state: Pick<State, 'habits' | 'checkins' | 'settings' | 'tasks'>) {
  const { reminders, dailySummary, summaryTime } = state.settings;
  const active = Object.values(state.habits).filter((h) => !h.deleted && !h.archived);
  const withReminder = reminders ? active.filter((h) => remindersOf(h).length) : [];
  const T = today();

  if (isNative()) {
    await dropStaleSnoozes(state).catch(() => undefined);
    const now = Date.now();
    const habitPlan = planReminders(withReminder, indexOf(state.checkins), T, now);
    const taskPlan = reminders ? planTasks(Object.values(state.tasks), now) : [];
    // Satu alarm disisakan untuk pengingat membuka aplikasi.
    const ahead = planAhead(state, T, now, ALARM_LIMIT - habitPlan.length - taskPlan.length - 1);
    // Hari terakhir yang terpasang untuk pengingat yang perlu aplikasi dibuka agar berlanjut.
    const until = Math.min(ahead.more ? ahead.days : Infinity, withReminder.some((h) => !repeatable(h)) ? FLEX_DAYS : Infinity);
    const renew = Number.isFinite(until) ? renewReminder(T, until, now) : null;
    const notifications = [...habitPlan, ...ahead.prayers, ...taskPlan, ...ahead.summary, ...(renew ? [renew] : [])];
    const exact = await exactAlarms();
    const plan = JSON.stringify([exact, notifications]);
    if (plan === lastPlan) return;
    lastPlan = plan;
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const pending = await LocalNotifications.getPending();
      const ours = pending.notifications.filter((n) => n.id !== TEST_ID && !(n.id >= SNOOZE_ID && n.id < SNOOZE_ID + 100_000));
      if (ours.length) await LocalNotifications.cancel({ notifications: ours.map((n) => ({ id: n.id })) });
      await registerActions();
      if (notifications.length) await scheduleNative(notifications, exact);
    } catch (e) {
      lastPlan = ''; // belum terpasang: coba lagi pada perubahan berikutnya
      throw e;
    }
    return;
  }

  if (webTimer) clearTimeout(webTimer);
  nextFireAt = 0;
  const nowD = new Date();
  const since = firedUntil;
  const before = planned;
  firedUntil = nowD.getTime();
  planned = new Set();
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  /** `key`: satu pemberitahuan per kebiasaan bila beberapa terlewat; `tag`: penanda jadwalnya. */
  type Ev = { key: string; tag: string; at: number; fire: () => void };
  const events: Ev[] = withReminder.flatMap((h) =>
    remindersOf(h).map((time) => {
      const [hh, mm] = hm(time);
      return {
        key: h.id,
        tag: `${h.id}@${time}`,
        at: at(T, hh, mm).getTime(),
        fire: () => {
          const s = getState();
          if (needsReminder(s, h.id, today())) void notifyNow(s.habits[h.id]!.name, reminderBody(s.habits[h.id]!), h.id);
        },
      };
    }),
  );
  const timed = reminders ? timedTasks(Object.values(state.tasks), since || nowD.getTime()) : [];
  for (const { task, when } of timed) {
    if (task.date !== T) continue;
    events.push({
      key: task.id,
      tag: `${task.id}@${task.time}`,
      at: when.getTime(),
      fire: () => {
        const cur = getState().tasks[task.id];
        if (cur && !cur.deleted && !cur.doneOn) void notifyNow(cur.text, TASK_BODY, TASK_PREFIX + cur.id);
      },
    });
  }
  if (dailySummary) {
    const [hh, mm] = hm(summaryTime);
    events.push({
      key: '',
      tag: `@${summaryTime}`,
      at: at(T, hh, mm).getTime(),
      fire: () => {
        const s = summaryText(getState(), today());
        if (s.left > 0) void notifyNow('Ringkasan hari ini', s.body);
      },
    });
  }
  // Dua hari: sahur sebelum jam pergantian hari jatuh pada hari berikutnya, sebelum jadwal hari itu terpasang.
  for (const x of reminders ? prayerReminders(active, indexOf(state.checkins), T, state.settings, 2) : [])
    events.push({ key: x.ref ? splitRef(x.ref).id : x.tag, tag: x.tag, at: x.when, fire: () => { if (x.open(getState())) void notifyNow(x.title, x.body, x.ref || undefined); } });
  events.sort((a, b) => a.at - b.at);
  // Yang jatuh tempo sejak pemeriksaan terakhir, satu kali per kebiasaan.
  const dawn = at(T, getDayStart(), 0).getTime();
  const due = events.filter((e) => before.has(e.tag) && e.at > Math.max(since, dawn - 1) && e.at <= nowD.getTime());
  planned = new Set(events.map((e) => e.tag));
  new Map(due.map((e) => [e.key, e])).forEach((e) => e.fire());
  if (!events.length && !timed.length) return;
  const next = events.find((e) => e.at > nowD.getTime());
  // Tidak ada lagi hari ini: bangun lagi setelah harinya berganti agar jadwal besok terpasang
  // (penting untuk aplikasi desktop yang tetap berjalan di system tray).
  const wakeAt = next ? next.at : at(addDays(T, 1), getDayStart(), 0).getTime() + 30_000;
  if (next) nextFireAt = wakeAt;
  const wait = () => {
    const left = wakeAt - Date.now();
    if (left <= 0) return void scheduleNotifications(getState());
    webTimer = setTimeout(wait, Math.min(left, CHECK_MS));
  };
  wait();
}

const MILESTONES = [3, 7, 14, 21, 30, 50, 100, 200, 365];
const celebrated = new Set<string>();

/** Panggil setelah kebiasaan dicentang: rayakan streak penting dan hari sempurna. */
export function celebrate(habitId: string, date: string) {
  const s = getState();
  if (!s.settings.milestones || date !== today()) return;
  const h = s.habits[habitId];
  if (!h) return;
  const idx = indexOf(s.checkins);
  const st = habitStreak(h, idx, date);
  const key = `${habitId}:${date}:${st.current}`;
  if (MILESTONES.includes(st.current) && !celebrated.has(key)) {
    celebrated.add(key);
    const unit = { days: 'hari', weeks: 'minggu', months: 'bulan' }[st.unit];
    chime();
    toast({ title: `${h.name}: ${st.current} ${unit} beruntun`, icon: 'flame', tone: 'gold' });
    return;
  }
  const aim = aimOf(h, idx, date);
  if (aim?.reached && !celebrated.has(`aim:${habitId}:${aim.total}`) && aim.sum - valueOn(idx, h.id, date) < aim.total) {
    celebrated.add(`aim:${habitId}:${aim.total}`);
    chime();
    toast({ title: `Sasaran ${h.name} tercapai`, body: `${fmtNum(aim.sum)} ${h.unit} terkumpul.`, icon: 'trophy', tone: 'gold' });
    return;
  }
  const active = Object.values(s.habits).filter((x) => !x.deleted && !x.archived);
  const sc = dayScore(active, idx, date);
  if (sc.due > 0 && sc.done === sc.due && !celebrated.has(`perfect:${date}`)) {
    celebrated.add(`perfect:${date}`);
    chime();
    toast({ title: 'Hari sempurna', body: `Semua ${sc.due} kebiasaan hari ini selesai.`, icon: 'trophy', tone: 'gold' });
    return;
  }
  // Tanaman di Kebun naik tahap karena centang ini.
  const pl = plantOf(h, idx, date);
  const p = periodOf(h);
  const gain = p ? (p.unit === 'weeks' ? 7 : 30) : 1;
  if (pl.level >= 2 && pl.level > stageOf(pl.points - gain) && !celebrated.has(`grow:${habitId}:${pl.level}:${date}`)) {
    celebrated.add(`grow:${habitId}:${pl.level}:${date}`);
    chime();
    toast({ title: `${h.name} tumbuh jadi ${pl.name.toLowerCase()}`, body: 'Lihat kebunmu di layar Hari Ini.', icon: 'grow', tone: 'green' });
    return;
  }
}

let audio: AudioContext | null = null;

/** Akor naik tiga nada untuk momen istimewa (hari sempurna, capaian, tanaman tumbuh). */
export function chime() {
  try {
    if (!getState().settings.sound) return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audio ??= new Ctx();
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const t = audio!.currentTime + 0.12 + i * 0.09;
      const o = audio!.createOscillator();
      const g = audio!.createGain();
      o.type = 'triangle';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.08, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
      o.connect(g).connect(audio!.destination);
      o.start(t);
      o.stop(t + 0.62);
    });
  } catch {
    /* audio tidak tersedia: abaikan */
  }
}
/** Bunyi "tik" lembut (dua nada pendek untuk selesai) lewat Web Audio; tanpa file suara. */
export function tick(kind: 'light' | 'medium' | 'success' = 'light') {
  try {
    if (!getState().settings.sound) return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audio ??= new Ctx();
    const notes = kind === 'success' ? [880, 1320] : kind === 'medium' ? [740, 740] : [660];
    notes.forEach((f, i) => {
      const t = audio!.currentTime + i * 0.07;
      const o = audio!.createOscillator();
      const g = audio!.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      o.connect(g).connect(audio!.destination);
      o.start(t);
      o.stop(t + 0.13);
    });
  } catch {
    /* audio tidak tersedia: abaikan */
  }
}

/** Getar singkat saat mencentang (Android native via Capacitor; web via Vibration API bila ada). */
export function haptic(kind: 'light' | 'medium' | 'success' = 'light') {
  tick(kind);
  try {
    if (isNative()) {
      void import('@capacitor/haptics')
        .then(({ Haptics, ImpactStyle, NotificationType }) =>
          kind === 'success' ? Haptics.notification({ type: NotificationType.Success }) : Haptics.impact({ style: kind === 'medium' ? ImpactStyle.Heavy : ImpactStyle.Light }),
        )
        .catch(() => undefined);
      return;
    }
    if (isTouch() && typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(kind === 'success' ? [12, 40, 18] : kind === 'medium' ? 45 : 10);
  } catch {
    /* tidak didukung: abaikan */
  }
}
