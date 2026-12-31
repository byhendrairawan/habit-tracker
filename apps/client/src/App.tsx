import type { Habit, Task } from '@habit/core';
import { addDays } from '@habit/core';
import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { AttentionPage, useAttention } from './components/Attention';
import { Logo } from './components/Art';
import { Glyph } from './components/Glyph';
import type { HabitPreset } from './components/HabitForm';
import { TaskDialog } from './components/Tasks';
import { Icon } from './components/Icon';
import { HabitPage } from './components/HabitDetail';
import { Modal, closeTopLayer } from './components/Modal';
import { Effects } from './components/Effects';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SIDE_PANE, useMedia, useToday } from './lib/hooks';
import { useRise } from './lib/motion';
import { Shell, type ShellApi } from './lib/shell';
import { desktopBridge, initReminderActions } from './lib/platform';
import { startWidgetBridge } from './lib/widget';
import { actions, getState, setState, useStore } from './lib/store';
import { startAutoSync } from './lib/sync';
import { dismiss, useToasts } from './lib/toast';
import { applyUpdate, startUpdateChecks, useUpdate } from './lib/update';
import { LockScreen } from './components/Lock';
import { alsoPreload, lazyPart, preloadWhenIdle } from './lib/parts';
import { startAutoBackup } from './lib/backup';
import { startBuddies } from './lib/buddies';
import { startHealthSync } from './lib/health';
import { startLockWatch, useLocked } from './lib/lock';
import { toast } from './lib/toast';
import { Today } from './screens/Today';

// Layar selain Hari Ini dimuat saat dibuka pertama kali (bundel awal lebih kecil).
const loadMonth = () => import('./screens/Month').then((m) => ({ default: m.Month }));
const loadHabits = () => import('./screens/Habits').then((m) => ({ default: m.Habits }));
const loadProgress = () => import('./screens/Progress').then((m) => ({ default: m.Progress }));
const loadSettings = () => import('./screens/Settings').then((m) => ({ default: m.Settings }));
const Month = lazy(loadMonth);
const Habits = lazy(loadHabits);
const Progress = lazy(loadProgress);
const Settings = lazy(loadSettings);
alsoPreload(loadMonth, loadHabits, loadProgress, loadSettings);

const HabitForm = lazyPart(() => import('./components/HabitForm').then((m) => m.HabitForm));
const ExploreDialog = lazyPart(() => import('./components/ExploreDialog').then((m) => m.ExploreDialog));
const Onboarding = lazyPart(() => import('./components/Onboarding').then((m) => m.Onboarding));
const Search = lazyPart(() => import('./components/Search').then((m) => m.Search));

export type Route = 'today' | 'month' | 'habits' | 'progress' | 'settings';
const ROUTES: { id: Route; hash: string; label: string; icon: string }[] = [
  { id: 'today', hash: 'hari-ini', label: 'Hari Ini', icon: 'today' },
  { id: 'month', hash: 'bulan', label: 'Bulan', icon: 'month' },
  { id: 'habits', hash: 'kebiasaan', label: 'Kebiasaan', icon: 'habits' },
  { id: 'progress', hash: 'progres', label: 'Progres', icon: 'progress' },
  { id: 'settings', hash: 'pengaturan', label: 'Pengaturan', icon: 'settings' },
];

/** Empat layar utama; Pengaturan dibuka dari roda gigi (HP) atau kaki menu samping. */
const MAIN = ROUTES.slice(0, 4);

/** Hash sederhana (#progres) agar bisa di-bookmark di web dan aman di WebView/Electron. */
const readRoute = (): Route => {
  const h = location.hash.replace(/^#\/?/, '').split('/')[0];
  return ROUTES.find((r) => r.hash === h || r.id === h)?.id ?? 'today';
};

export function App() {
  const [route, setRoute] = useState<Route>(readRoute);
  // Dibuka di sini, bukan di layar: layar kosong berganti begitu kebiasaan pertama ditambahkan.
  const [exploring, setExploring] = useState(false);
  const [form, setForm] = useState<{ habit?: Habit; preset?: HabitPreset } | null>(null);
  const [task, setTask] = useState<{ task?: Task; text?: string } | null>(null);
  const [searching, setSearching] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  // Kebiasaan yang rinciannya terbuka: halaman sendiri, atau panel kanan bila layarnya cukup lebar.
  const [detail, setDetail] = useState<{ id: string; from: DOMRect | null } | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const wide = useMedia(SIDE_PANE);
  const selected = useStore((s) => s.selectedDate);
  const [help, setHelp] = useState(false);
  const theme = useStore((s) => s.settings.theme);
  const onboarded = useStore((s) => s.settings.onboarded);
  const hasHabits = useStore((s) => Object.values(s.habits).some((h) => !h.deleted));
  const update = useUpdate();
  const auth = useStore((s) => !!s.auth);
  const ended = useStore((s) => !!s.ended);
  const syncStatus = useStore((s) => s.sync.status);
  const prefersDark = useMedia('(prefers-color-scheme: dark)');
  const todayKey = useToday();

  /** Pindah layar; `sub` membuka tab di dalamnya (#pengaturan/akun). */
  const go = useCallback((r: Route, sub?: string) => {
    const hash = `#${ROUTES.find((x) => x.id === r)!.hash}${sub ? `/${sub}` : ''}`;
    try {
      // Alamat diganti lebih dulu karena layar tujuan membaca tabnya dari sana.
      if (location.hash !== hash) {
        const same = readRoute() === r;
        history.pushState(null, '', hash);
        if (same) window.dispatchEvent(new PopStateEvent('popstate'));
      }
    } catch {
      /* frame tersandbox: navigasi tetap jalan tanpa riwayat */
    }
    setRoute(r);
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
  const look = useStore((s) => s.settings.look);
  const amoled = useStore((s) => s.settings.amoled);
  const fontStyle = useStore((s) => s.settings.fontStyle);
  const textSize = useStore((s) => s.settings.textSize);
  const locked = useLocked();
  const showOnboarding = !onboarded && !hasHabits && !auth;
  useEffect(() => {
    const el = document.documentElement;
    el.dataset.font = fontStyle;
    el.dataset.text = textSize;
  }, [fontStyle, textSize]);
  useEffect(() => {
    const el = document.documentElement;
    el.dataset.theme = theme === 'system' ? (prefersDark ? 'dark' : 'light') : theme;
    if (look === 'ceria') el.dataset.look = look;
    else delete el.dataset.look;
    // Ceria punya palet sendiri; aksen tersimpan dan berlaku lagi saat kembali ke Tenang.
    if (accent && accent !== 'evergreen' && look !== 'ceria') el.dataset.accent = accent;
    else delete el.dataset.accent;
    if (amoled) el.dataset.amoled = '1';
    else delete el.dataset.amoled;
    // Warna bilah status/judul (Android, PWA) mengikuti latar aktif.
    const main = document.querySelector('main');
    const bg = (main && getComputedStyle(main).getPropertyValue('--band').trim()) || getComputedStyle(el).getPropertyValue('--bg').trim();
    if (bg) document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', bg));
    // Windows & Linux: warna jendela sebelum isinya tergambar, supaya tema gelap tidak berkedip terang saat dibuka.
    desktopBridge()?.setTheme?.(getComputedStyle(document.body).backgroundColor);
  }, [theme, prefersDark, look, accent, amoled, route]);

  useEffect(() => startAutoSync(), []);
  useEffect(() => startAutoBackup(), []);
  useEffect(() => startHealthSync(), []);
  useEffect(() => startBuddies(), []);
  useEffect(() => startLockWatch(), []);
  // QR pemasangan dibuka dengan kamera HP: .../#pasang=KODE → langsung masuk (versi web di server yang sama).
  useEffect(() => {
    const tryPair = () => {
      const m = /^#pasang=([A-Za-z0-9-]{6,12})$/.exec(location.hash);
      if (!m) return;
      history.replaceState(null, '', location.pathname + location.search);
      setRoute('today');
      if (getState().auth) return void toast({ title: 'Perangkat ini sudah masuk', icon: 'check' });
      void import('./components/SettingsAccount')
        .then((x) => x.claimPair('', m[1]!.replace(/-/g, '').toUpperCase()))
        .then((r) => { actions.setSettings({ onboarded: true }); toast({ title: 'Perangkat terhubung', body: `Masuk sebagai ${r.user.email}`, icon: 'check' }); })
        .catch((e: Error) => toast({ title: 'Kode tidak valid', body: e.message, icon: 'alert', tone: 'red' }));
    };
    tryPair();
    window.addEventListener('hashchange', tryPair);
    return () => window.removeEventListener('hashchange', tryPair);
  }, []);
  useEffect(() => startUpdateChecks(), []);
  useEffect(() => preloadWhenIdle(), []);
  useEffect(() => setState({ selectedDate: todayKey }, false), [todayKey]);
  useEffect(() => {
    initReminderActions(actions);
    startWidgetBridge();
  }, []);
  // Menu Bantuan di aplikasi Windows & Linux.
  useEffect(() => {
    const on = () => setHelp(true);
    window.addEventListener('habit:shortcuts', on);
    return () => window.removeEventListener('habit:shortcuts', on);
  }, []);
  // Tombol Kembali Android (lihat MainActivity.java): tutup lapisan teratas, lalu pulang ke Hari Ini, lalu keluar.
  useEffect(() => {
    const w = window as unknown as { habitBack?: () => boolean };
    w.habitBack = () => {
      if (closeTopLayer()) return true;
      if (readRoute() === 'today') return false;
      go('today');
      return true;
    };
    return () => { delete w.habitBack; };
  }, [go]);

  // Pintasan keyboard untuk desktop.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      // Pencarian juga terbuka saat kursor ada di isian, tetapi tidak di atas dialog lain atau layar kunci.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!locked && !document.querySelector('[aria-modal="true"]')) setSearching(true);
        return;
      }
      // Ctrl+, membuka Pengaturan, seperti aplikasi desktop lain.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key === ',') {
        e.preventDefault();
        if (!locked && !document.querySelector('[aria-modal="true"]')) go('settings');
        return;
      }
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || form || help) return;
      // Dialog lain (detail, timer, rekap) sedang terbuka: pintasan global tidak berlaku.
      if (document.querySelector('[aria-modal="true"]')) return;
      if (t instanceof Element && t.closest('input, textarea, select, [contenteditable="true"]')) return;
      const k = e.key.toLowerCase();
      const idx = ['1', '2', '3', '4'].indexOf(k);
      if (idx >= 0) return go(MAIN[idx]!.id);
      if (k === '/') { e.preventDefault(); return setSearching(true); }
      if (k === 'n') { e.preventDefault(); return setForm({}); }
      if (k === 'g') { e.preventDefault(); return setTask({}); }
      if (k === '?') return setHelp(true);
      if (route === 'today') {
        const sel = getState().selectedDate;
        if (k === 't') setState({ selectedDate: todayKey }, false);
        // Panah menggeser sebesar yang sedang tampil: satu hari atau satu minggu.
        const dir = k === 'arrowleft' ? -1 : k === 'arrowright' ? 1 : 0;
        const view = getState().settings.todayView;
        if (dir) setState({ selectedDate: addDays(sel, view === 'week' ? dir * 7 : dir) }, false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [route, form, help, go, todayKey, locked]);

  const openAdd = useCallback(() => setForm({}), []);
  const openExplore = useCallback(() => setExploring(true), []);
  const openEdit = useCallback((habit: Habit) => setForm({ habit }), []);
  const openSearch = useCallback(() => setSearching(true), []);
  const openTask = useCallback((t: Task | 'new') => setTask(t === 'new' ? {} : { task: t }), []);
  const openHelp = useCallback(() => setHelp(true), []);
  const openAlerts = useCallback(() => setAlertsOpen(true), []);
  const pane = wide && (route === 'today' || route === 'habits');
  const openHabit = useCallback((id: string, from?: Element | null) => {
    if (pane) setPicked(id);
    else setDetail({ id, from: from?.getBoundingClientRect() ?? null });
  }, [pane]);
  const closeDetail = useCallback(() => setDetail(null), []);
  const attention = useAttention(todayKey, update);
  const alerts = attention.length;
  const shell = useMemo<ShellApi>(() => ({ openHabit, picked: pane ? picked : null, editHabit: openEdit, openAdd: openExplore, openSearch, openAlerts, alerts, go }), [openHabit, pane, picked, openEdit, openExplore, openSearch, openAlerts, alerts, go]);
  const at = MAIN.findIndex((r) => r.id === route);

  return (
    <Shell.Provider value={shell}>
    <div className="app" inert={locked || undefined}>
      <a href="#main" className="skip-link">Lewati ke konten</a>
      <aside className="sidebar" aria-label="Navigasi utama">
        <div className="brand">
          <Logo size={32} />
          <strong>Habitku</strong>
        </div>
        <nav className="side-nav" aria-label="Layar">
          <i className={`nav-pill${at < 0 ? ' off' : ''}`} style={{ ['--at' as string]: Math.max(0, at) }} aria-hidden="true" />
          {MAIN.map((r, i) => (
            <button key={r.id} className={route === r.id ? 'on' : ''} aria-current={route === r.id ? 'page' : undefined} onClick={() => go(r.id)} title={r.label}>
              <Glyph name={r.icon} size={21} strokeWidth={1.7} /> <span>{r.label}</span> <kbd>{i + 1}</kbd>
            </button>
          ))}
        </nav>
        <div className="side-foot">
          {(update.status === 'available' || update.status === 'ready') && (
            <button className="update-badge" onClick={() => void applyUpdate(update.info)}><Glyph name="update" size={18} /> <span>{update.status === 'ready' ? `Pasang versi ${update.info.version}` : `Versi ${update.info.version} tersedia`}</span></button>
          )}
          <button className="side-item" onClick={openAlerts} aria-label={alerts ? `Perlu perhatian, ${alerts} hal` : 'Perlu perhatian'} title="Perlu perhatian"><Glyph name="bell" size={21} strokeWidth={1.7} /> <span>Perlu perhatian</span>{alerts > 0 && <b className="badge num" aria-hidden="true">{alerts}</b>}</button>
          <button className={`side-item${route === 'settings' ? ' on' : ''}`} aria-current={route === 'settings' ? 'page' : undefined} onClick={() => go('settings')} title="Pengaturan"><Glyph name="settings" size={21} strokeWidth={1.7} /> <span>Pengaturan</span></button>
          <SyncBadge signedIn={auth} ended={ended} status={syncStatus} onClick={() => go('settings', 'akun')} />
        </div>
      </aside>

      <main id="main" tabIndex={-1} data-route={route}>
        {ended && route !== 'settings' && (
          <div className="strip ended" role="status">
            <Icon name="cloudOff" size={18} />
            <span className="grow"><strong>Sesi akun berakhir.</strong> Sinkron berhenti.</span>
            <button className="btn small" onClick={() => go('settings', 'akun')}>Masuk lagi</button>
            <button className="icon-btn small" onClick={() => setState({ ended: null })} aria-label="Tutup, tetap tanpa akun"><Icon name="close" size={16} /></button>
          </div>
        )}
        <ErrorBoundary resetKey={route}>
        <Suspense fallback={<ScreenSkeleton />}>
          {route === 'today' && <Today onAdd={openAdd} onExplore={openExplore} onEdit={openEdit} onTask={openTask} />}
          {route === 'month' && <Month />}
          {route === 'habits' && <Habits onAdd={openAdd} onExplore={openExplore} onEdit={openEdit} />}
          {route === 'progress' && <Progress onAdd={openAdd} onToday={() => go('today')} />}
          {route === 'settings' && <Settings onShortcuts={openHelp} />}
          <Rise key={route} />
        </Suspense>
        </ErrorBoundary>
      </main>

      <nav className="tabbar" aria-label="Navigasi">
        <i className={`nav-pill${at < 0 ? ' off' : ''}`} style={{ ['--at' as string]: at < 2 ? Math.max(0, at) : at + 1 }} aria-hidden="true" />
        {MAIN.slice(0, 2).map((r) => <Tab key={r.id} r={r} on={route === r.id} go={go} />)}
        <button className="tab-fab" onClick={openExplore} aria-label="Tambah"><Icon name="plus" size={24} strokeWidth={2.2} /></button>
        {MAIN.slice(2).map((r) => <Tab key={r.id} r={r} on={route === r.id} go={go} />)}
      </nav>

      {detail && <HabitPage id={detail.id} from={detail.from} onClose={closeDetail} />}
      <AttentionPage open={alertsOpen} items={attention} onClose={() => setAlertsOpen(false)} />
      {exploring && <ExploreDialog onClose={() => setExploring(false)} onTask={() => { setExploring(false); openTask('new'); }} />}
      {form && <HabitForm habit={form.habit} preset={form.preset} onClose={() => setForm(null)} />}
      {task && <TaskDialog task={task.task} text={task.text} date={route === 'today' ? selected : todayKey} onClose={() => setTask(null)} />}
      {searching && (
        <Search
          onClose={() => setSearching(false)}
          onHabit={(h) => openHabit(h.id)}
          onDay={(d) => { setState({ selectedDate: d }, false); actions.setSettings({ todayView: 'day' }); go('today'); }}
          onGo={go}
          onNewHabit={(name) => setForm({ preset: { name } })}
          onNewTask={(text) => setTask({ text })}
        />
      )}
      <Effects todayKey={todayKey} />
      <Toasts />
      {showOnboarding && !locked && <Onboarding onSignIn={() => go('settings', 'akun')} />}
      {help && (
        <Modal title="Pintasan keyboard" onClose={() => setHelp(false)}>
          <dl className="shortcuts">
            {[['N', 'Kebiasaan baru'], ['G', 'Tugas baru'], ['/', 'Cari'], ['Ctrl K', 'Cari, juga saat mengetik'], ['1 – 4', 'Pindah menu'], ['Ctrl ,', 'Pengaturan'], ['← / →', 'Hari, minggu, atau bulan sebelumnya / berikutnya'], ['T', 'Kembali ke hari ini atau bulan ini'], ['Tab / Shift+Tab', 'Pindah fokus'], ['Enter / Spasi', 'Centang kebiasaan yang difokus'], ['Esc', 'Tutup jendela'], ['?', 'Bantuan ini']].map(([k, d]) => (
              <div key={k}><dt><kbd>{k}</kbd></dt><dd>{d}</dd></div>
            ))}
          </dl>
        </Modal>
      )}
    </div>
    {locked && <LockScreen />}
    </Shell.Provider>
  );
}

/** Gerak masuk isi layar; dipasang ulang tiap pindah layar, setelah layarnya selesai dimuat. */
function Rise() {
  return <span ref={useRise()} hidden />;
}

function Tab({ r, on, go }: { r: { id: Route; label: string; icon: string }; on: boolean; go: (r: Route) => void }) {
  return (
    <button className={`tab${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined} onClick={() => go(r.id)}>
      <span className="tab-ic"><Glyph name={r.icon} size={23} strokeWidth={1.7} /></span>
      <span>{r.label}</span>
    </button>
  );
}

function SyncBadge({ signedIn, ended, status, onClick }: { signedIn: boolean; ended: boolean; status: string; onClick: () => void }) {
  const label = ended ? 'Masuk lagi untuk sinkron' : !signedIn ? 'Hanya di perangkat ini' : status === 'syncing' ? 'Menyinkronkan…' : status === 'offline' ? 'Offline' : status === 'error' ? 'Sinkron gagal' : 'Tersinkron';
  return (
    <button className={`sync-badge ${ended ? 'error' : signedIn ? status : 'local'}`} onClick={onClick}>
      <i aria-hidden="true" /> <span>{label}</span>
    </button>
  );
}

function Toasts() {
  const list = useToasts();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast ${t.tone ?? 'green'}`}>
          <Glyph name={t.icon ?? 'check'} size={20} />
          <div><strong>{t.title}</strong>{t.body && <span>{t.body}</span>}</div>
          {t.action && <button className="btn" onClick={() => { t.action!.run(); dismiss(t.id); }}>{t.action.label}</button>}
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
