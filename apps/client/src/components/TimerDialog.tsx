import type { Habit } from '@habit/core';
import { useEffect, useRef, useState } from 'react';
import { haptic, notifyNow } from '../lib/platform';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { ProgressRing } from './ProgressRing';

/** Kebiasaan bersatuan waktu bisa memakai timer. */
export const isTimed = (h: Habit) => h.kind !== 'avoid' && /^(menit|mnt|min|jam)$/i.test(h.unit.trim());

const fmt = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(r).padStart(2, '0')}`;
};

/**
 * Hitung mundur sisa target. Waktu dihitung dari jam sistem (bukan jumlah tick),
 * jadi tetap akurat walau layar sempat redup. Hasil disimpan dalam menit.
 */
export function TimerDialog({ habit, already, onClose, onSave }: { habit: Habit; already: number; onClose: () => void; onSave: (minutes: number) => void }) {
  const perUnit = habit.unit.trim().toLowerCase() === 'jam' ? 60 : 1;
  const remainingMin = Math.max(1, Math.round((habit.target - already) * perUnit));
  const [goalMin, setGoalMin] = useState(remainingMin);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const startedAt = useRef<number | null>(null);
  const base = useRef(0);
  const finished = useRef(false);
  const total = goalMin * 60;

  useEffect(() => {
    if (!running) return;
    startedAt.current = Date.now();
    const id = setInterval(() => {
      const e = base.current + (Date.now() - startedAt.current!) / 1000;
      setElapsed(e);
      if (e >= total && !finished.current) {
        finished.current = true;
        setRunning(false);
        haptic('success');
        void notifyNow('Waktu habis', `${habit.name}: ${goalMin} menit selesai.`).catch(() => undefined);
      }
    }, 250);
    return () => {
      clearInterval(id);
      base.current += (Date.now() - (startedAt.current ?? Date.now())) / 1000;
      startedAt.current = null;
    };
  }, [running, total, goalMin, habit.name]);

  const done = elapsed >= total;
  const minutes = Math.round((Math.min(elapsed, total) / 60) * 10) / 10;
  const save = () => onSave(done ? goalMin : Math.floor(minutes));

  return (
    <Modal
      title={`Timer · ${habit.name}`}
      onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Tutup</button><button className="btn primary" onClick={save} disabled={elapsed < 60 && !done}>Simpan {done ? goalMin : Math.floor(minutes)} menit</button></>}
    >
      <div className="timer">
        <ProgressRing value={elapsed / total} size={188} stroke={10} color={habit.color} label={`${fmt(total - elapsed)} tersisa`}>
          <span className="timer-time num" aria-live="off">{done ? 'Selesai' : fmt(total - elapsed)}</span>
        </ProgressRing>
        {!running && elapsed === 0 && (
          <div className="chips-row">
            {[...new Set([remainingMin, 5, 10, 15, 25])].sort((a, b) => a - b).map((m) => (
              <button type="button" key={m} className={`chip${goalMin === m ? ' on' : ''}`} onClick={() => setGoalMin(m)}>{m} mnt</button>
            ))}
          </div>
        )}
        {!done && (
          <button className="btn primary big" onClick={() => setRunning((r) => !r)}>
            <Icon name={running ? 'pause' : 'play'} size={18} /> {running ? 'Jeda' : elapsed ? 'Lanjutkan' : 'Mulai'}
          </button>
        )}
        <p className="muted small center">Biarkan layar tetap terbuka. Waktu yang sudah berjalan bisa disimpan kapan saja (minimal 1 menit).</p>
      </div>
    </Modal>
  );
}
