import { type Habit, targetOn, today } from '@habit/core';
import { useState } from 'react';
import { stepFor } from '../lib/checkin';
import { fmtNum, shortDate } from '../lib/format';
import { Modal } from './Modal';

/** Isi jumlah untuk satu tanggal. */
export function ValueDialog({ habit, value, date, weekly, onClose, onSave }: { habit: Habit; value: number; date: string; weekly?: boolean; onClose: () => void; onSave: (v: number) => void }) {
  const [v, setV] = useState(String(value || ''));
  const n = Number(v);
  const target = targetOn(habit, date);
  const step = stepFor(habit);
  const ok = v !== '' && Number.isFinite(n) && n >= 0 && n <= 1_000_000;
  return (
    <Modal
      title={habit.name}
      onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Batal</button><button type="submit" form="value-form" className="btn primary" disabled={!ok}>Simpan</button></>}
    >
      <form id="value-form" className="form" onSubmit={(e) => { e.preventDefault(); if (ok) onSave(n); }}>
        <label className="field">
          <span>Jumlah {date === today() ? 'hari ini' : shortDate(date)} (target {fmtNum(target)} {habit.unit}{weekly ? ' per minggu' : ''})</span>
          <input type="number" inputMode="decimal" min={0} step="any" value={v} onChange={(e) => setV(e.target.value)} />
        </label>
        <div className="chips-row">
          <button type="button" className="chip" onClick={() => setV(String(Math.round(((Number.isFinite(n) ? n : 0) + step) * 1000) / 1000))}>+{fmtNum(step)}</button>
          {[0.25, 0.5, 1].map((f) => {
            const x = f === 1 ? target : Math.round(target * f * 100) / 100;
            return <button type="button" key={f} className="chip" onClick={() => setV(String(x))}>{fmtNum(x)} {habit.unit}</button>;
          })}
        </div>
      </form>
    </Modal>
  );
}
