import { useSyncExternalStore } from 'react';
import { DEMO } from './demo';
import { platformId } from './platform';
import { getState } from './store';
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

/** Terapkan pembaruan: versi web dimuat ulang, aplikasi terpasang membuka halaman unduhan. */
export async function applyUpdate(info: LatestInfo) {
  if (platformId() === 'web') {
    const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
    await reg?.update().catch(() => undefined);
    location.reload();
    return;
  }
  const url = downloadUrl(info);
  if (url) window.open(url, '_blank', 'noopener');
}

export async function checkForUpdate({ silent = false } = {}): Promise<UpdateState> {
  const base = serverBase();
  const web = platformId() === 'web';
  if (DEMO || (!base && !web)) {
    set({ status: 'unavailable' });
    return state;
  }
  set({ status: 'checking' });
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 10_000);
    const res = await fetch(`${base}/api/app/latest`, { signal: ctl.signal, cache: 'no-store' });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const info = (await res.json()) as LatestInfo;
    if (typeof info.version !== 'string') throw new Error('Jawaban server tidak valid');
    if (newer(info.version, APP_VERSION)) {
      set({ status: 'available', info, checkedAt: Date.now() });
      if (!silent || localStorage.getItem('habit-tracker:update-seen') !== info.version) {
        localStorage.setItem('habit-tracker:update-seen', info.version);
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
    set({ status: 'error', message: e instanceof Error && e.name !== 'AbortError' ? e.message : 'Server tidak menjawab' });
  }
  return state;
}

/** Periksa otomatis saat aplikasi dibuka lalu setiap 12 jam. */
export function startUpdateChecks() {
  const run = () => {
    if (getState().settings.updateCheck) void checkForUpdate({ silent: true });
  };
  const first = setTimeout(run, 4000);
  const every = setInterval(run, 12 * 60 * 60 * 1000);
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
}
