import type { Habit } from '@habit/core';
import { useState } from 'react';
import { longDate } from '../lib/format';
import { actions } from '../lib/store';
import { Modal } from './Modal';
import { PhotoField } from './Photo';

/** Skala suasana hati 1–5. Wajah digambar dengan SVG kecil agar konsisten di semua platform. */
export const MOODS = [
  { label: 'Buruk', face: <Face mouth="M8.5 16c1-1.3 2.2-2 3.5-2s2.5.7 3.5 2" /> },
  { label: 'Kurang', face: <Face mouth="M8.5 15.5c1-.6 2.2-.9 3.5-.9s2.5.3 3.5.9" /> },
  { label: 'Biasa', face: <Face mouth="M8.5 15h7" /> },
  { label: 'Baik', face: <Face mouth="M8.5 14.5c1 .8 2.2 1.2 3.5 1.2s2.5-.4 3.5-1.2" /> },
  { label: 'Hebat', face: <Face mouth="M8 14c1 1.7 2.4 2.6 4 2.6s3-.9 4-2.6z" fill /> },
];

function Face({ mouth, fill }: { mouth: string; fill?: boolean }) {
  return (
    <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M9 10h.01M15 10h.01" strokeWidth="2.6" />
      <path d={mouth} fill={fill ? 'currentColor' : 'none'} />
    </svg>
  );
}

export function MoodPick({ value: m, onChange }: { value: number | null; onChange: (m: number | null) => void }) {
  return (
    <fieldset className="field">
      <legend>Suasana hati</legend>
      <div className="mood-pick" role="radiogroup" aria-label="Suasana hati">
        {MOODS.map((x, i) => (
          <button type="button" key={i} role="radio" aria-checked={m === i + 1} className={`mood${m === i + 1 ? ' on' : ''}`} onClick={() => onChange(m === i + 1 ? null : i + 1)}>
            <span className="mood-face">{x.face}</span>
            <span className="small">{x.label}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function NoteDialog({ habit, date, note, mood, photo = null, onClose }: { habit: Habit; date: string; note: string; mood: number | null; photo?: string | null; onClose: () => void }) {
  const [text, setText] = useState(note);
  const [m, setM] = useState<number | null>(mood);
  const [pic, setPic] = useState<string | null>(photo);
  const save = () => {
    actions.setNote(habit.id, date, text, m, pic);
    onClose();
  };
  return (
    <Modal
      title={`Catatan · ${habit.name}`}
      onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Batal</button><button className="btn primary" onClick={save}>Simpan</button></>}
    >
      <div className="form">
        <p className="muted small">{longDate(date)}</p>
        <MoodPick value={m} onChange={setM} />
        <label className="field">
          <span>Catatan (opsional)</span>
          <textarea rows={4} maxLength={280} value={text} onChange={(e) => setText(e.target.value)} placeholder="Apa yang membantu atau menghambat hari ini?" />
          <span className="muted small counter">{text.length}/280</span>
        </label>
        <PhotoField value={pic} onChange={setPic} />
      </div>
    </Modal>
  );
}
