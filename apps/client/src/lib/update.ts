import { tr } from './i18n';
import { registerPlugin } from '@capacitor/core';
import { useSyncExternalStore } from 'react';
import { DEMO } from './demo';
import { type DesktopUpdateState, desktopBridge, isBusy, platformId } from './platform';
import { flush, getState } from './store';
import { toast } from './toast';

declare const __APP_VERSION__: string;
export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';

export interface LatestInfo {
  version: string;
  notes?: string;
  url?: string;
  downloads?: Partial<Record<'android' | 'windows' | 'linux' | 'web', string>>;
}
export type UpdateState =
  | { status: 'idle' | 'checking' | 'unavailable' }
  | { status: 'current'; checkedAt: number }
  | { status: 'available'; info: LatestInfo; checkedAt: number }
  | { status: 'downloading'; info: LatestInfo; progress: number }
  /** Sudah terunduh. auto = dipasang sendiri saat aplikasi tidak dipakai; selain itu menunggu tombol. */
  | { status: 'ready'; info: LatestInfo; auto: boolean }
  | { status: 'installing'; info: LatestInfo }
  | { status: 'error'; message: string };

/** Bandingkan versi semver sederhana (1.2.10 > 1.2.9). */
export function newer(a: string, b: string) {
  const pa = a.split(/[.-]/).map((x) => Number.parseInt(x, 10) || 0);
  const pb = b.split(/[.-]/).map((x) => Number.parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  return false;
}

let state: UpdateState = { status: 'idle' };
const subs = new Set<() => void>();
const set = (s: UpdateState) => {
  state = s;
  subs.forEach((f) => f());
};
export const useUpdate = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state);

/** Alamat server yang dipakai: akun yang masuk, lalu pengaturan, lalu server asal (versi web). */
function serverBase() {
  const s = getState();
  return (s.auth?.server ?? s.settings.server ?? '').replace(/\/+$/, '');
}

/** Tautan unduhan yang cocok dengan platform saat ini. */
export function downloadUrl(info: LatestInfo) {
  return info.downloads?.[platformId()] ?? info.url ?? null;
}

let seenVersion = '';
const once = (version: string) => {
  if (seenVersion === version) return false;
  seenVersion = version;
  try {
    if (localStorage.getItem('habit-tracker:update-seen') === version) return false;
    localStorage.setItem('habit-tracker:update-seen', version);
  } catch {
    /* penyimpanan penuh atau diblokir: cukup sekali per sesi */
  }
  return true;
};

async function getJson(url: string): Promise<unknown> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10_000);
  try {
    const res = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}
const failed = (e: unknown) =>
  set({ status: 'error', message: e instanceof Error && e.name !== 'AbortError' ? e.message : 'Server tidak menjawab' });

/* ---------- Windows & Linux (apps/desktop/updater.cjs) ---------- */
const desktopUpdate = () => desktopBridge()?.update;

export function applyDesktopState(d: DesktopUpdateState) {
  const info: LatestInfo = { version: d.version ?? '' };
  if (d.status === 'checking') set({ status: 'checking' });
  else if (d.status === 'current') set({ status: 'current', checkedAt: Date.now() });
  else if (d.status === 'downloading') set({ status: 'downloading', info, progress: d.progress ?? 0 });
  else if (d.status === 'installing') set({ status: 'installing', info });
  else if (d.status === 'error') set({ status: 'error', message: d.message ? tr(d.message) : 'Pembaruan gagal' });
  else if (d.status === 'ready') ready(info, d.mode === 'auto' && getState().settings.updateCheck);
}

function ready(info: LatestInfo, auto: boolean) {
  set({ status: 'ready', info, auto });
  if (!once(info.version)) return;
  toast({
    title: `Versi ${info.version} siap dipasang`,
    body: auto ? 'Dipasang sendiri saat aplikasi tidak dipakai.' : 'Pasang kapan saja. Data kamu tidak berubah.',
    icon: 'update', tone: 'green', ttl: 0,
    action: { label: 'Pasang sekarang', run: () => void applyUpdate(info) },
  });
}

/* ---------- Android (AppUpdatePlugin.java) ---------- */
interface AppUpdatePlugin {
  /** silent: Android 12+ bisa memasang tanpa dialog. allowed: izin "pasang aplikasi tidak dikenal" sudah diberikan. */
  status(): Promise<{ silent: boolean; allowed: boolean }>;
  openPermission(): Promise<void>;
  openNotifications(): Promise<void>;
  download(o: { version: string }): Promise<void>;
  /** Pasang sendiri saat aplikasi masuk latar belakang. */
  arm(o: { version: string }): Promise<void>;
  disarm(): Promise<void>;
  install(o: { version: string }): Promise<void>;
  addListener(event: 'progress', fn: (p: { percent: number }) => void): Promise<{ remove: () => Promise<void> }>;
}
const AppUpdate = registerPlugin<AppUpdatePlugin>('AppUpdate');

/** Layar notifikasi Habitku di pengaturan Android. */
export const openNotificationSettings = () => AppUpdate.openNotifications();

// Repo publik khusus berkas pemasang; repo kode privat, jadi aplikasi tidak bisa mengunduh dari sana.
const RELEASE_API = 'https://api.github.com/repos/byhendrairawan/habit-tracker-unduhan/releases/latest';
const APK = 'HabitTracker.apk';

async function checkAndroid() {
  const r = (await getJson(RELEASE_API)) as { tag_name?: string; assets?: { name: string }[] };
  const version = String(r.tag_name ?? '').replace(/^v/, '');
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Jawaban server tidak valid');
  // Rilis yang APK-nya belum selesai diunggah dianggap belum ada.
  if (!newer(version, APP_VERSION) || !r.assets?.some((a) => a.name === APK)) {
    set({ status: 'current', checkedAt: Date.now() });
    return;
  }
  const info: LatestInfo = { version };
  set({ status: 'downloading', info, progress: 0 });
  const sub = await AppUpdate.addListener('progress', (p) => set({ status: 'downloading', info, progress: p.percent }));
  try {
    await AppUpdate.download({ version });
  } finally {
    await sub.remove();
  }
  const s = await AppUpdate.status();
  const auto = s.silent && s.allowed && getState().settings.updateCheck;
  if (auto) await AppUpdate.arm({ version });
  ready(info, auto);
}

async function installAndroid(info: LatestInfo) {
  const { allowed } = await AppUpdate.status();
  if (!allowed) {
    toast({ title: 'Izinkan Habitku memasang pembaruan', body: 'Cukup sekali. Nyalakan izinnya, kembali ke sini, lalu ketuk Pasang.', icon: 'update', ttl: 0 });
    await AppUpdate.openPermission();
    return;
  }
  flush();
  await AppUpdate.install({ version: info.version });
}

/** Terapkan pembaruan: web dimuat ulang, aplikasi terpasang memasang versi yang sudah diunduh. */
export async function applyUpdate(info: LatestInfo) {
  const platform = platformId();
  if (platform === 'web') {
    const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
    await reg?.update().catch(() => undefined);
    location.reload();
    return;
  }
  if (state.status === 'ready') {
    if (platform === 'android') {
      await installAndroid(info).catch((e: Error) => toast({ title: 'Pembaruan belum terpasang', body: e.message, icon: 'alert', tone: 'red' }));
      return;
    }
    flush();
    await desktopUpdate()?.install();
    return;
  }
  const url = downloadUrl(info);
  if (url) window.open(url, '_blank', 'noopener');
}

export async function checkForUpdate({ silent = false } = {}): Promise<UpdateState> {
  if (['downloading', 'ready', 'installing'].includes(state.status)) return state;
  const platform = platformId();
  const desk = desktopUpdate();
  if (!DEMO && desk) {
    const d = await desk.get();
    if (d.supported) {
      desk.onState(applyDesktopState);
      desk.setAuto(getState().settings.updateCheck);
      applyDesktopState(await desk.check());
      return state;
    }
  }
  if (!DEMO && platform === 'android') {
    set({ status: 'checking' });
    await checkAndroid().catch(failed);
    return state;
  }
  const base = serverBase();
  const web = platform === 'web';
  if (DEMO || (!base && !web)) {
    set({ status: 'unavailable' });
    return state;
  }
  set({ status: 'checking' });
  try {
    const info = (await getJson(`${base}/api/app/latest`)) as LatestInfo;
    if (typeof info.version !== 'string') throw new Error('Jawaban server tidak valid');
    if (newer(info.version, APP_VERSION)) {
      set({ status: 'available', info, checkedAt: Date.now() });
      if (once(info.version) || !silent) {
        toast({
          title: `Versi ${info.version} tersedia`,
          body: web ? 'Muat ulang untuk memakai versi terbaru.' : 'Unduh pembaruan untuk perangkat ini.',
          icon: 'update', tone: 'green', ttl: 0,
          action: { label: web ? 'Muat ulang' : 'Unduh', run: () => void applyUpdate(info) },
        });
      }
    } else {
      set({ status: 'current', checkedAt: Date.now() });
    }
  } catch (e) {
    failed(e);
  }
  return state;
}

/** Sakelar "Perbarui otomatis" di Pengaturan. */
export function setAutoUpdate(on: boolean) {
  const desk = desktopUpdate();
  desk?.setAuto(on);
  if (state.status !== 'ready') return;
  const { info } = state;
  if (platformId() === 'android') {
    if (!on) void AppUpdate.disarm().catch(() => undefined);
    else {
      void AppUpdate.status()
        .then(async (s) => {
          if (!s.silent || !s.allowed) return;
          await AppUpdate.arm({ version: info.version });
          set({ status: 'ready', info, auto: true });
        })
        .catch(() => undefined);
      return;
    }
    set({ status: 'ready', info, auto: false });
  } else if (desk) void desk.get().then((d) => state.status === 'ready' && set({ status: 'ready', info, auto: on && d.mode === 'auto' }));
}

/** Beri tahu satu kali setelah versi berganti, karena pembaruan otomatis berjalan tanpa pertanyaan. */
export function announceUpdated() {
  const KEY = 'habit-tracker:last-version';
  let last: string | null = null;
  try {
    last = localStorage.getItem(KEY);
    if (last === APP_VERSION) return;
    localStorage.setItem(KEY, APP_VERSION);
  } catch {
    return; // penyimpanan penuh atau diblokir: tanpa pemberitahuan, aplikasi tetap harus terbuka
  }
  if (last && newer(APP_VERSION, last)) toast({ title: `Diperbarui ke versi ${APP_VERSION}`, icon: 'update', tone: 'green' });
}

/** Periksa otomatis saat aplikasi dibuka lalu setiap 6 jam. */
export function startUpdateChecks() {
  (window as unknown as { habitBusy?: () => boolean }).habitBusy = () => {
    flush(); // ditanya tepat sebelum aplikasi dimulai ulang: simpan perubahan yang tertunda
    return isBusy();
  };
  announceUpdated();
  const run = () => {
    if (getState().settings.updateCheck) void checkForUpdate({ silent: true });
  };
  const first = setTimeout(run, 4000);
  const every = setInterval(run, 6 * 60 * 60 * 1000);
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
}
