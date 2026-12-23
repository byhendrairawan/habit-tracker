import { type Habit, addDays, diffDays, isValidKey } from '@habit/core';
import { useState } from 'react';
import { MAX_PAUSE_DAYS, isPaused, pauseHabit, resumeHabit } from '../lib/checkin';
import { longDate, shortDate } from '../lib/format';
import { useToday } from '../lib/hooks';
import { toast } from '../lib/toast';
import { Icon } from './Icon';
import type { MenuItem } from './Menu';
import { Modal } from './Modal';

const PRESETS: [number, string][] = [[3, '3 hari'], [7, '1 minggu'], [14, '2 minggu'], [30, '1 bulan']];

/** Jeda satu kebiasaan sampai tanggal tertentu, tanpa memutus streak dan tanpa pengingat. */
export function PauseDialog({ habit, onClose }: { habit: Habit; onClose: () => void }) {
  const t = useToday();
  const [to, setTo] = useState(addDays(t, 6));
  const days = isValidKey(to) ? diffDays(to, t) + 1 : 0;
  const error = days < 1 ? 'Pilih hari ini atau sesudahnya.' : days > MAX_PAUSE_DAYS ? `Paling lama ${MAX_PAUSE_DAYS} hari. Untuk berhenti lebih lama, arsipkan.` : null;
  const save = () => {
    if (error) return;
    pauseHabit(habit, to);
    toast({ title: `${habit.name} dijeda sampai ${shortDate(to)}`, icon: 'pause', action: { label: 'Urungkan', run: () => resumeHabit(habit) } });
    onClose();
  };
  return (
    <Modal title={`Jeda ${habit.name}`} onClose={onClose} footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Batal</button><button type="submit" form="pause-form" className="btn primary" disabled={!!error}>Jeda</button></>}>
      <form id="pause-form" className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <p className="muted">Selama jeda tidak ada pengingat, dan streak tidak terputus. Kebiasaan lain berjalan seperti biasa.</p>
        <div className="chips-row" role="group" aria-label="Lama jeda">
          {PRESETS.map(([n, l]) => <button type="button" key={n} className={`chip${days === n ? ' on' : ''}`} aria-pressed={days === n} onClick={() => setTo(addDays(t, n - 1))}>{l}</button>)}
        </div>
        <label className="field"><span>Jeda sampai</span><input type="date" value={to} min={t} max={addDays(t, MAX_PAUSE_DAYS - 1)} onChange={(e) => setTo(e.target.value)} /></label>
        {error ? <p className="form-error" role="alert">{error}</p> : <p className="muted small">{days} hari, kembali {longDate(addDays(to, 1))}.</p>}
      </form>
    </Modal>
  );
}

/** Butir menu "Jeda…" atau "Lanjutkan sekarang". */
export const pauseItem = (h: Habit, ask: () => void): MenuItem =>
  isPaused(h)
    ? { label: 'Lanjutkan sekarang', icon: <Icon name="play" size={16} />, run: () => { resumeHabit(h); toast({ title: `${h.name} dilanjutkan`, icon: 'check' }); } }
    : { label: 'Jeda…', icon: <Icon name="pause" size={16} />, run: ask };
