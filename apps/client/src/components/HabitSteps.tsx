import { type Habit, HABIT_STEPS_MAX, STEP_TEXT_MAX, hasTick, ticksOf, checkInId, stepsOf } from '@habit/core';
import { type KeyboardEvent, useRef } from 'react';
import { tickStep } from '../lib/checkin';
import { clock, prayerAt, prayerName, timesFor } from '../lib/salat';
import { useStore } from '../lib/store';
import { Icon } from './Icon';

/** Daftar langkah satu kebiasaan pada `date`, masing-masing bisa dicentang. Salat menampilkan jamnya. */
export function StepList({ habit: h, date, locked, onTick }: { habit: Habit; date: string; locked?: boolean; onTick?: () => void }) {
  const ticks = useStore((s) => ticksOf(h, s.checkins[checkInId(h.id, date)]));
  const settings = useStore((s) => s.settings);
  const times = h.salat ? timesFor(settings, date) : null;
  return (
    <ul className="task-steps" aria-label={`Langkah ${h.name}`}>
      {stepsOf(h).map((s) => {
        const on = hasTick(ticks, s.k);
        return (
          <li key={s.k}>
            <label className={on ? 'on' : ''}>
              <input type="checkbox" checked={on} disabled={locked} onChange={() => { tickStep(h, date, s.k); onTick?.(); }} />
              <span className="grow">{s.text}</span>
              {times && prayerName(s.k) && <span className="step-time num">{clock(prayerAt(times, s.k))}</span>}
            </label>
          </li>
        );
      })}
    </ul>
  );
}

export interface StepRow { k?: number; text: string }

/** Isian daftar langkah di formulir kebiasaan: ubah teks, geser naik, hapus, atau tambah di bawah. */
export function StepEditor({ rows, onChange, draft, onDraft }: { rows: StepRow[]; onChange: (r: StepRow[]) => void; draft: string; onDraft: (s: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const add = () => {
    if (!draft.trim() || rows.length >= HABIT_STEPS_MAX) return;
    onChange([...rows, { text: draft.trim() }]);
    onDraft('');
    ref.current?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || !draft.trim()) return;
    e.preventDefault(); // Enter menambah langkah, bukan menyimpan kebiasaan
    add();
  };
  const up = (i: number) => onChange(rows.map((r, j) => (j === i - 1 ? rows[i]! : j === i ? rows[i - 1]! : r)));
  return (
    <>
      {rows.length > 0 && (
        <ul className="step-edit">
          {rows.map((s, i) => (
            <li key={s.k ?? `baru-${i}`}>
              <input value={s.text} maxLength={STEP_TEXT_MAX} aria-label={`Langkah ${i + 1}`} onChange={(e) => onChange(rows.map((y, j) => (j === i ? { ...y, text: e.target.value } : y)))} />
              <button type="button" className="icon-btn" disabled={i === 0} aria-label={`Naikkan langkah ${i + 1}`} onClick={() => up(i)}><Icon name="up" size={16} /></button>
              <button type="button" className="icon-btn" aria-label={`Hapus langkah ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}><Icon name="close" size={16} /></button>
            </li>
          ))}
        </ul>
      )}
      {rows.length < HABIT_STEPS_MAX && (
        <div className="step-add">
          <input ref={ref} value={draft} maxLength={STEP_TEXT_MAX} aria-label="Langkah baru" placeholder={rows.length ? 'Langkah berikutnya' : 'mis. cuci muka'} onChange={(e) => onDraft(e.target.value)} onKeyDown={onKey} enterKeyHint="next" />
          <button type="button" className="btn ghost" onClick={add} disabled={!draft.trim()}>Tambah langkah</button>
        </div>
      )}
      <small className="muted">Tiap langkah dicentang sendiri. Kebiasaannya selesai setelah semua langkah dicentang.</small>
    </>
  );
}

/** Tombol "2/5" yang membuka daftar langkah di baris kebiasaan. */
export function StepsButton({ habit: h, value, open, onClick }: { habit: Habit; value: number; open: boolean; onClick: () => void }) {
  const n = Math.max(0, value);
  const total = h.steps!.length;
  return (
    <button className="steps-btn" aria-expanded={open} onClick={onClick} aria-label={`${n} dari ${total} langkah ${h.name}`}>
      <span className="num">{n}/{total}</span><Icon name={open ? 'up' : 'down'} size={14} />
    </button>
  );
}
