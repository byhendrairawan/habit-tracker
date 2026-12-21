import type { Habit } from '@habit/core';
import { flushSync } from 'react-dom';
import { addDays, dayItems, indexCheckIns } from '@habit/core';
import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Logo } from './components/Art';
import { Glyph } from './components/Glyph';
import { HabitForm } from './components/HabitForm';
import { Icon } from './components/Icon';
import { Modal } from './components/Modal';
import { useMedia, useToday } from './lib/hooks';
import { desktopBridge, initReminderActions, scheduleNotifications } from './lib/platform';
import { startWidgetBridge, syncWidget } from './lib/widget';
import { actions, getState, setState, useStore } from './lib/store';
import { startAutoSync } from './lib/sync';
import { dismiss, useToasts } from './lib/toast';
import { applyUpdate, startUpdateChecks, useUpdate } from './lib/update';
import { LockScreen } from './components/Lock';
import { Onboarding } from './components/Onboarding';
import { claimPair } from './components/SettingsAccount';
import { startAutoBackup } from './lib/backup';
import { startHealthSync } from './lib/health';
import { startLockWatch, useLocked } from './lib/lock';
import { toast } from './lib/toast';
import { Today } from './screens/Today';

// Layar selain Hari Ini dimuat saat dibuka pertama kali (bundel awal lebih kecil).
const Habits = lazy(() => import('./screens/Habits').then((m) => ({ default: m.Habits })));
const Progress = lazy(() => import('./screens/Progress').then((m) => ({ default: m.Progress })));
const Settings = lazy(() => import('./screens/Settings').then((m) => ({ default: m.Settings })));

export type Route = 'today' | 'habits' | 'progress' | 'settings';
const ROUTES: { id: Route; hash: string; label: string; icon: string }[] = [
  { id: 'today', hash: 'hari-ini', label: 'Hari Ini', icon: 'today' },
  { id: 'habits', hash: 'kebiasaan', label: 'Kebiasaan', icon: 'habits' },
  { id: 'progress', hash: 'progres', label: 'Progres', icon: 'progress' },
  { id: 'settings', hash: 'pengaturan', label: 'Pengaturan', icon: 'settings' },
];

/** Hash sederhana (#progres) agar bisa di-bookmark di web dan aman di WebView/Electron. */
const readRoute = (): Route => {
  const h = location.hash.replace(/^#\/?/, '');
  return ROUTES.find((r) => r.hash === h || r.id === h)?.id ?? 'today';
};

export function App() {
  const [route, setRoute] = useState<Route>(readRoute);
  const [form, setForm] = useState<{ habit?: Habit } | null>(null);
  const [help, setHelp] = useState(false);
  const theme = useStore((s) => s.settings.theme);
  const habits = useStore((s) => s.habits);
  const checkins = useStore((s) => s.checkins);
  const settings = useStore((s) => s.settings);
  const update = useUpdate();
  const auth = useStore((s) => s.auth);
  const sync = useStore((s) => s.sync);
  const prefersDark = useMedia('(prefers-color-scheme: dark)');
  const todayKey = useToday();

  const go = useCallback((r: Route) => {
    // Transisi halus antar layar bila didukung (dan pengguna tidak memilih kurangi gerak).
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (doc.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) doc.startViewTransition(() => flushSync(() => setRoute(r)));
    else setRoute(r);
    const hash = `#${ROUTES.find((x) => x.id === r)!.hash}`;
    try {
      if (location.hash !== hash) history.pushState(null, '', hash);
    } catch {
      /* frame tersandbox: navigasi tetap jalan tanpa riwayat */
    }
    document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const on = () => setRoute(readRoute());
    window.addEventListener('popstate', on);
    window.addEventListener('hashchange', on);
    return () => {
      window.removeEventListener('popstate', on);
      window.removeEventListener('hashchange', on);
    };
  }, []);

  const accent = useStore((s) => s.settings.accent);
  const amoled = useStore((s) => s.settings.amoled);
  const fontStyle = useStore((s) => s.settings.fontStyle);
  const textSize = useStore((s) => s.settings.textSize);
  const locked = useLocked();
  const showOnboarding = !settings.onboarded && !Object.values(habits).some((h) => !h.deleted) && !auth;
  useEffect(() => {
    const el = document.documentElement;
    el.dataset.font = fontStyle;
    el.dataset.text = textSize;
  }, [fontStyle, textSize]);
  useEffect(() => {
    const el = document.documentElement;
    el.dataset.theme = theme === 'system' ? (prefersDark ? 'dark' : 'light') : theme;
    if (accent && accent !== 'evergreen') el.dataset.accent = accent;
    else delete el.dataset.accent;
    if (amoled) el.dataset.amoled = '1';
    else delete el.dataset.amoled;
    // Warna bilah status/judul (Android, PWA) mengikuti latar aktif.
    const bg = getComputedStyle(el).getPropertyValue('--bg').trim();
    if (bg) document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', bg));
  }, [theme, prefersDark, accent, amoled]);

  useEffect(() => startAutoSync(), []);
  useEffect(() => startAutoBackup(), []);
  useEffect(() => startHealthSync(), []);
  useEffect(() => startLockWatch(), []);
  // QR pemasangan dibuka dengan kamera HP: .../#pasang=KODE → langsung masuk (versi web di server yang sama).
  useEffect(() => {
    const tryPair = () => {
      const m = /^#pasang=([A-Za-z0-9-]{6,12})$/.exec(location.hash);
      if (!m) return;
      history.replaceState(null, '', location.pathname + location.search);
      setRoute('today');
      if (getState().auth) return void toast({ title: 'Perangkat ini sudah masuk', icon: 'check' });
      void claimPair('', m[1]!.replace(/-/g, '').toUpperCase())
        .then((r) => { actions.setSettings({ onboarded: true }); toast({ title: 'Perangkat terhubung', body: `Masuk sebagai ${r.user.email}`, icon: 'check' }); })
        .catch((e: Error) => toast({ title: 'Kode tidak valid', body: e.message, icon: 'alert', tone: 'red' }));
    };
    tryPair();
    window.addEventListener('hashchange', tryPair);
    return () => window.removeEventListener('hashchange', tryPair);
  }, []);
  useEffect(() => startUpdateChecks(), []);
  // Jadwal notifikasi dihitung ulang (ditunda sebentar) saat kebiasaan, check-in, atau setelan berubah.
  useEffect(() => {
    const t = setTimeout(() => void scheduleNotifications({ habits, checkins, settings }).catch(() => undefined), 800);
    return () => clearTimeout(t);
  }, [habits, checkins, settings.reminders, settings.dailySummary, settings.summaryTime]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setState({ selectedDate: todayKey }, false), [todayKey]);
  useEffect(() => {
    initReminderActions(actions);
    startWidgetBridge();
  }, []);
  // Menu tray (desktop) dan widget layar beranda (Android) menampilkan kebiasaan hari ini.
  useEffect(() => {
    const t = setTimeout(() => {
      const list = Object.values(habits).filter((h) => !h.deleted && !h.archived);
      const day = dayItems(list, indexCheckIns(Object.values(checkins)), todayKey);
      const items = day.items.filter((i) => !i.skipped && i.habit.kind !== 'avoid').map((i) => ({ id: i.habit.id, label: i.habit.name, done: i.done }));
      desktopBridge()?.setTray?.({ title: `Hari ini: ${day.done} dari ${day.total} selesai`, items });
      void syncWidget({ done: day.done, total: day.total, items }).catch(() => undefined);
    }, 400);
    return () => clearTimeout(t);
  }, [habits, checkins, todayKey]);

  // Pintasan keyboard untuk desktop.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || form || help) return;
      // Dialog lain (detail, timer, rekap) sedang terbuka: pintasan global tidak berlaku.
      if (document.querySelector('[aria-modal="true"]')) return;
      if (t instanceof Element && t.closest('input, textarea, select, [contenteditable="true"]')) return;
      const k = e.key.toLowerCase();
      const idx = ['1', '2', '3', '4'].indexOf(k);
      if (idx >= 0) return go(ROUTES[idx]!.id);
      if (k === 'n') { e.preventDefault(); return setForm({}); }
      if (k === '?') return setHelp(true);
      if (route === 'today') {
        const sel = getState().selectedDate;
        if (k === 't') setState({ selectedDate: todayKey }, false);
        if (k === 'arrowleft') setState({ selectedDate: addDays(sel, -1) }, false);
        if (k === 'arrowright') setState({ selectedDate: addDays(sel, 1) }, false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [route, form, help, go, todayKey]);

  const openAdd = () => setForm({});
  const openEdit = (habit: Habit) => setForm({ habit });

  return (
    <>
    <div className="app" inert={locked || undefined}>
      <a href="#main" className="skip">Lewati ke konten</a>
      <aside className="sidebar" aria-label="Navigasi utama">
        <div className="brand">
          <Logo size={40} />
          <div><strong>Habit Tracker</strong><span className="muted">Kebiasaan kecil, perubahan besar</span></div>
        </div>
        <button className="btn primary block" onClick={openAdd}><Icon name="plus" size={18} /> Kebiasaan baru <kbd>N</kbd></button>
        <p className="side-label">Menu</p>
        <nav className="side-nav">
          {ROUTES.map((r, i) => (
            <button key={r.id} className={route === r.id ? 'on' : ''} aria-current={route === r.id ? 'page' : undefined} onClick={() => go(r.id)}>
              <Glyph name={r.icon} size={20} solid={route === r.id} /> <span>{r.label}</span> <kbd>{i + 1}</kbd>
            </button>
          ))}
        </nav>
        <div className="side-foot">
          {update.status === 'available' && (
            <button className="update-badge" onClick={() => void applyUpdate(update.info)}><Glyph name="update" size={18} /> Versi {update.info.version} tersedia</button>
          )}
          <SyncBadge signedIn={!!auth} status={sync.status} onClick={() => go('settings')} />
        </div>
      </aside>

      <main id="main" tabIndex={-1}>
        <Suspense fallback={<ScreenSkeleton />}>
          {route === 'today' && <Today onAdd={openAdd} onEdit={openEdit} />}
          {route === 'habits' && <Habits onAdd={openAdd} onEdit={openEdit} />}
          {route === 'progress' && <Progress />}
          {route === 'settings' && <Settings onShortcuts={() => setHelp(true)} />}
        </Suspense>
      </main>

      <nav className="tabbar" aria-label="Navigasi">
        {ROUTES.slice(0, 2).map((r) => <Tab key={r.id} r={r} on={route === r.id} go={go} />)}
        <button className="tab-fab" onClick={openAdd} aria-label="Tambah kebiasaan"><Icon name="plus" size={26} /></button>
        {ROUTES.slice(2).map((r) => <Tab key={r.id} r={r} on={route === r.id} go={go} />)}
      </nav>

      {form && <HabitForm habit={form.habit} onClose={() => setForm(null)} />}
      <Toasts />
      {showOnboarding && !locked && <Onboarding onSignIn={() => go('settings')} />}
      {help && (
        <Modal title="Pintasan keyboard" onClose={() => setHelp(false)}>
          <dl className="shortcuts">
            {[['N', 'Kebiasaan baru'], ['1 – 4', 'Pindah menu'], ['← / →', 'Hari sebelumnya / berikutnya'], ['T', 'Kembali ke hari ini'], ['Tab / Shift+Tab', 'Pindah fokus'], ['Enter / Spasi', 'Centang kebiasaan yang difokus'], ['Esc', 'Tutup jendela'], ['?', 'Bantuan ini']].map(([k, d]) => (
              <div key={k}><dt><kbd>{k}</kbd></dt><dd>{d}</dd></div>
            ))}
          </dl>
        </Modal>
      )}
    </div>
    {locked && <LockScreen />}
    </>
  );
}

function Tab({ r, on, go }: { r: { id: Route; label: string; icon: string }; on: boolean; go: (r: Route) => void }) {
  return (
    <button className={`tab${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined} onClick={() => go(r.id)}>
      <Glyph name={r.icon} size={23} solid={on} />
      <span>{r.label}</span>
    </button>
  );
}

function SyncBadge({ signedIn, status, onClick }: { signedIn: boolean; status: string; onClick: () => void }) {
  const label = !signedIn ? 'Lokal saja · masuk untuk sinkron' : status === 'syncing' ? 'Menyinkronkan…' : status === 'offline' ? 'Offline' : status === 'error' ? 'Sinkron gagal' : 'Tersinkron';
  return (
    <button className={`sync-badge ${signedIn ? status : 'local'}`} onClick={onClick}>
      <i aria-hidden="true" /> {label}
    </button>
  );
}

function Toasts() {
  const list = useToasts();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast ${t.tone ?? 'green'}`}>
          <span className="ic"><Glyph name={t.icon ?? 'check'} size={20} /></span>
          <div><strong>{t.title}</strong>{t.body && <span>{t.body}</span>}</div>
          {t.action && <button className="btn primary" onClick={() => { t.action!.run(); dismiss(t.id); }}>{t.action.label}</button>}
          <button className="icon-btn small" onClick={() => dismiss(t.id)} aria-label="Tutup notifikasi"><Icon name="close" size={16} /></button>
        </div>
      ))}
    </div>
  );
}

/** Kerangka sementara saat layar sedang dimuat. */
function ScreenSkeleton() {
  return (
    <section className="screen" aria-busy="true" aria-label="Memuat">
      <div className="skel title-skel" />
      <div className="skel-grid">{[0, 1, 2, 3].map((i) => <div key={i} className="skel card-skel" />)}</div>
    </section>
  );
}
