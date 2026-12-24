import { useEffect, useState } from 'react';
import { exactAlarms, requestExactAlarms } from '../lib/platform';
import { useStore } from '../lib/store';
import { Icon } from './Icon';

const SEEN_KEY = 'habit-tracker:exact-seen';

/** true bila pengingat menyala tetapi Android belum mengizinkan alarm tepat waktu. */
export function useLateAlarms(): [boolean, () => Promise<void>] {
  const on = useStore((s) => s.settings.reminders || s.settings.dailySummary);
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) return setLate(false);
    let live = true;
    const check = () => void exactAlarms().then((ok) => live && setLate(!ok));
    // Izinnya diubah di pengaturan Android: periksa lagi begitu aplikasi terlihat.
    const onVis = () => document.visibilityState === 'visible' && check();
    check();
    document.addEventListener('visibilitychange', onVis);
    return () => { live = false; document.removeEventListener('visibilitychange', onVis); };
  }, [on]);
  return [late, async () => setLate(!(await requestExactAlarms().catch(() => false)))];
}

/** Tawaran sekali di Hari Ini; sesudahnya izin ini tetap ada di Pengaturan, bagian Notifikasi. */
export function useExactOffer() {
  const [late, ask] = useLateAlarms();
  const [seen, setSeen] = useState(() => { try { return !!localStorage.getItem(SEEN_KEY); } catch { return true; } });
  const hide = () => {
    try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* abaikan */ }
    setSeen(true);
  };
  return { offer: late && !seen, ask: () => { hide(); void ask(); }, hide };
}

export function ExactStrip({ ask, hide }: { ask: () => void; hide: () => void }) {
  return (
    <div className="strip">
      <Icon name="bell" size={18} />
      <span className="grow"><strong>Pengingat bisa terlambat</strong> sampai Android mengizinkan alarm tepat waktu</span>
      <button className="btn small" onClick={ask}>Izinkan</button>
      <button className="icon-btn small" onClick={hide} aria-label="Sembunyikan izin alarm"><Icon name="close" size={16} /></button>
    </div>
  );
}
