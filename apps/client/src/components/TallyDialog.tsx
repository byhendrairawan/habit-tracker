import type { Habit } from '@habit/core';
import { useEffect, useRef, useState } from 'react';
import { fmtNum } from '../lib/format';
import { haptic } from '../lib/platform';
import { actions, useStore } from '../lib/store';
import { useWakeLock } from '../lib/wake';
import { HabitTile } from './Glyph';
import { Icon } from './Icon';
import { useFocusTrap } from './Modal';
import { ProgressRing } from './ProgressRing';

/** Pilihan getar yang lebih kuat: 0 = hanya saat target tercapai. */
export const TALLY_ROUNDS = [0, 10, 33, 100];
/** Hitungan disimpan setelah jeda sebentar, supaya seratus ketukan tidak menjadi seratus perubahan. */
const SAVE_MS = 700;
const ADD_KEYS = new Set([' ', 'Enter', 'ArrowUp', '+', '=']);
const LESS_KEYS = new Set(['Backspace', 'ArrowDown', '-']);

/**
 * Penghitung layar penuh untuk kebiasaan berhitungan (zikir, push-up, gelas air): satu ketukan satu hitungan,
 * getar kecil tiap ketukan dan lebih kuat tiap putaran. Hitungan tersimpan sendiri, juga bila dialog ditutup.
 */
export function TallyDialog({ habit, start, onSave, onReach, onClose }: {
  habit: Habit;
  /** Hitungan hari itu saat dibuka. */
  start: number;
  /** Simpan hitungan terbaru. */
  onSave: (value: number) => void;
  /** Target baru saja tercapai. */
  onReach: () => void;
  /** Ditutup dengan hitungan terakhir. */
  onClose: (value: number) => void;
}) {
  const [count, setCount] = useState(Math.max(0, Math.round(start)));
  const round = useStore((s) => s.settings.tallyRound);
  const ref = useRef<HTMLDivElement>(null);
  const pad = useRef<HTMLButtonElement>(null);
  const saved = useRef(count);
  const latest = useRef(count);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const target = habit.target;

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (latest.current !== saved.current) {
      saved.current = latest.current;
      onSave(latest.current);
    }
  };
  const close = () => {
    flush();
    onClose(latest.current);
  };
  useFocusTrap(ref, close);
  useWakeLock(true);
  useEffect(() => {
    pad.current?.focus();
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, []);

  const set = (next: number) => {
    const prev = latest.current;
    next = Math.max(0, Math.min(1_000_000, next));
    if (next === prev) return;
    latest.current = next;
    setCount(next);
    if (next > prev && prev < target && next >= target) {
      flush();
      haptic('success');
      onReach();
      return;
    }
    if (next > prev) haptic(round > 0 && next % round === 0 ? 'medium' : 'light');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_MS);
  };
  const add = () => set(latest.current + 1);
  const less = () => set(latest.current - 1);

  const onKey = (e: React.KeyboardEvent) => {
    const el = e.target as HTMLElement;
    const onPad = el === pad.current;
    const other = !onPad && el.closest('button, select, input');
    if (ADD_KEYS.has(e.key) && !other) {
      e.preventDefault();
      if (!e.repeat) add();
    } else if (LESS_KEYS.has(e.key) && !other) {
      e.preventDefault();
      less();
    }
  };

  // Spasi mengklik tombol saat dilepas: hitungannya sudah ditambahkan saat ditekan.
  const onKeyUp = (e: React.KeyboardEvent) => {
    if (e.key === ' ' && e.target === pad.current) e.preventDefault();
  };

  const done = count >= target;
  const lap = round > 0 ? Math.floor(count / round) : 0;
  const inLap = round > 0 ? count % round : 0;
  return (
    <div className={`focus tally${done ? ' done' : ''}`} style={{ ['--habit' as string]: habit.color }} role="dialog" aria-modal="true" aria-label={`Penghitung · ${habit.name}`} ref={ref} onKeyDown={onKey} onKeyUp={onKeyUp}>
      <div className="focus-bg" aria-hidden="true" />
      <header className="focus-head">
        <HabitTile icon={habit.icon} color={habit.color} size="sm" />
        <strong className="grow">{habit.name}</strong>
        <button className="icon-btn" onClick={close} aria-label="Tutup penghitung"><Icon name="close" size={20} /></button>
      </header>
      <div className="focus-center">
        <button ref={pad} className="tally-pad" onClick={add} aria-label={`Tambah satu. ${fmtNum(count)} dari ${fmtNum(target)} ${habit.unit}`}>
          <ProgressRing value={count / target} size={272} stroke={8} color="rgb(255 255 255 / 0.95)" track="rgb(255 255 255 / 0.16)" label={`${fmtNum(count)} dari ${fmtNum(target)} ${habit.unit}`}>
            <span className="focus-time">
              <span className="num tally-num" aria-live="polite">{fmtNum(count)}</span>
              <small>{done ? `Target ${fmtNum(target)} ${habit.unit} tercapai` : `dari ${fmtNum(target)} ${habit.unit}`}</small>
              {round > 0 && count > 0 && <small className="tally-lap">{`Putaran ${lap + (inLap ? 1 : 0)} · ${inLap || round}/${round}`}</small>}
            </span>
          </ProgressRing>
        </button>
      </div>
      <div className="focus-controls">
        <div className="chips-row" role="group" aria-label="Getar lebih kuat">
          {TALLY_ROUNDS.map((n) => (
            <button type="button" key={n} className={`chip${round === n ? ' on' : ''}`} aria-pressed={round === n} onClick={() => actions.setSettings({ tallyRound: n })}>
              {n ? `Tiap ${n}` : 'Saat target'}
            </button>
          ))}
        </div>
        <div className="btn-row center-row">
          <button className="btn ghost big focus-save" onClick={less} disabled={count <= 0} aria-label="Kurangi satu"><Icon name="minus" size={18} /> 1</button>
          <button className="btn primary big focus-go" onClick={close}>Selesai</button>
        </div>
        <p className="focus-hint">Ketuk lingkaran untuk menghitung.<span className="desktop-only"> Spasi atau Enter menambah, Backspace mengurangi.</span></p>
      </div>
    </div>
  );
}
