import type { Habit } from '@habit/core';
import { addDays } from '@habit/core';
import { useCallback, useEffect, useState } from 'react';
import { HabitForm } from './components/HabitForm';
import { Icon } from './components/Icon';
import { Modal } from './components/Modal';
import { useMedia, useToday } from './lib/hooks';
import { scheduleReminders } from './lib/platform';
import { getState, setState, useStore } from './lib/store';
import { startAutoSync } from './lib/sync';
import { Habits } from './screens/Habits';
import { Progress } from './screens/Progress';
import { Settings } from './screens/Settings';
import { Today } from './screens/Today';

export type Route = 'today' | 'habits' | 'progress' | 'settings';
const ROUTES: { id: Route; hash: string; label: string; icon: string }[] = [
  { id: 'today', hash: 'hari-ini', label: 'Hari Ini', icon: 'today' },
  { id: 'habits', hash: 'kebiasaan', label: 'Kebiasaan', icon: 'list' },
  { id: 'progress', hash: 'progres', label: 'Progres', icon: 'chart' },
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
  const reminders = useStore((s) => s.settings.reminders);
  const auth = useStore((s) => s.auth);
  const sync = useStore((s) => s.sync);
  const prefersDark = useMedia('(prefers-color-scheme: dark)');
  const todayKey = useToday();

  const go = useCallback((r: Route) => {
    setRoute(r);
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

  useEffect(() => {
    document.documentElement.dataset.theme = theme === 'system' ? (prefersDark ? 'dark' : 'light') : theme;
  }, [theme, prefersDark]);

  useEffect(() => startAutoSync(), []);
  useEffect(() => { void scheduleReminders(Object.values(habits), reminders).catch(() => undefined); }, [habits, reminders]);
  useEffect(() => setState({ selectedDate: todayKey }, false), [todayKey]);

  // Pintasan keyboard untuk desktop.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || form || help) return;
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
    <div className="app">
      <a href="#main" className="skip">Lewati ke konten</a>
      <aside className="sidebar" aria-label="Navigasi utama">
        <div className="brand">
          <img src="./icon.svg" alt="" width={36} height={36} />
          <div><strong>Habit Tracker</strong><span className="muted small">Kebiasaan kecil, perubahan besar</span></div>
        </div>
        <button className="btn primary block" onClick={openAdd}><Icon name="plus" size={18} /> Kebiasaan baru <kbd>N</kbd></button>
        <nav className="side-nav">
          {ROUTES.map((r, i) => (
            <button key={r.id} className={route === r.id ? 'on' : ''} aria-current={route === r.id ? 'page' : undefined} onClick={() => go(r.id)}>
              <Icon name={r.icon} /> <span>{r.label}</span> <kbd>{i + 1}</kbd>
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <SyncBadge signedIn={!!auth} status={sync.status} onClick={() => go('settings')} />
        </div>
      </aside>

      <main id="main" tabIndex={-1}>
        {route === 'today' && <Today onAdd={openAdd} onEdit={openEdit} />}
        {route === 'habits' && <Habits onAdd={openAdd} onEdit={openEdit} />}
        {route === 'progress' && <Progress />}
        {route === 'settings' && <Settings onShortcuts={() => setHelp(true)} />}
      </main>

      <nav className="tabbar" aria-label="Navigasi">
        {ROUTES.slice(0, 2).map((r) => <Tab key={r.id} r={r} on={route === r.id} go={go} />)}
        <button className="tab-fab" onClick={openAdd} aria-label="Tambah kebiasaan"><Icon name="plus" size={26} /></button>
        {ROUTES.slice(2).map((r) => <Tab key={r.id} r={r} on={route === r.id} go={go} />)}
      </nav>

      {form && <HabitForm habit={form.habit} onClose={() => setForm(null)} />}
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
  );
}

function Tab({ r, on, go }: { r: { id: Route; label: string; icon: string }; on: boolean; go: (r: Route) => void }) {
  return (
    <button className={`tab${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined} onClick={() => go(r.id)}>
      <Icon name={r.icon} size={22} />
      <span>{r.label}</span>
    </button>
  );
}

function SyncBadge({ signedIn, status, onClick }: { signedIn: boolean; status: string; onClick: () => void }) {
  const label = !signedIn ? 'Lokal saja · masuk untuk sinkron' : status === 'syncing' ? 'Menyinkronkan…' : status === 'offline' ? 'Offline' : status === 'error' ? 'Sinkron gagal' : 'Tersinkron';
  return (
    <button className={`sync-badge ${signedIn ? status : 'local'}`} onClick={onClick}>
      <Icon name={!signedIn || status === 'offline' ? 'cloudOff' : 'cloud'} size={16} /> {label}
    </button>
  );
}
