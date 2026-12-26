import { DAY_NOTE_MAX, today } from '@habit/core';
import { useState } from 'react';
import { longDate } from '../lib/format';
import { actions, useStore } from '../lib/store';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { MOODS, MoodPick } from './NoteDialog';
import { PhotoField, PhotoThumb } from './Photo';

const useDay = (date: string) => useStore((s) => { const d = s.days[date]; return d && !d.deleted ? d : undefined; });

/** Suasana hati dan catatan untuk satu hari penuh. Suasana hati cukup satu ketukan. */
export function DayNoteCard({ date }: { date: string }) {
  const day = useDay(date);
  const [open, setOpen] = useState(false);
  return (
    <section className="card day-note" aria-label="Catatan hari">
      <div className="day-note-head">
        <h3 className="card-title">Catatan hari</h3>
        <div className="mood-row" role="radiogroup" aria-label={`Suasana hati ${date === today() ? 'hari ini' : longDate(date)}`}>
          {MOODS.map((m, i) => (
            <button key={m.label} role="radio" aria-checked={day?.mood === i + 1} aria-label={m.label} title={m.label} className={`mood-dot${day?.mood === i + 1 ? ' on' : ''}`}
              onClick={() => actions.saveDay(date, { mood: day?.mood === i + 1 ? null : i + 1 })}>
              <span className="mood-face">{m.face}</span>
            </button>
          ))}
        </div>
      </div>
      {day?.note && <p className="day-note-text">{day.note}</p>}
      {day?.photo && <PhotoThumb id={day.photo} label={`Foto ${longDate(date)}`} />}
      <button className="link small-link" onClick={() => setOpen(true)}><Icon name="edit" size={14} /> {day?.note || day?.photo ? 'Ubah catatan' : 'Tulis catatan'}</button>
      {open && <DayNoteDialog date={date} onClose={() => setOpen(false)} />}
    </section>
  );
}

export function DayNoteDialog({ date, onClose }: { date: string; onClose: () => void }) {
  const day = useDay(date);
  const [note, setNote] = useState(day?.note ?? '');
  const [mood, setMood] = useState<number | null>(day?.mood ?? null);
  const [photo, setPhoto] = useState<string | null>(day?.photo ?? null);
  const save = () => {
    actions.saveDay(date, { note, mood, photo });
    onClose();
  };
  return (
    <Modal title="Catatan hari" onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Batal</button><button className="btn primary" onClick={save}>Simpan</button></>}>
      <div className="form">
        <p className="muted small">{longDate(date)}</p>
        <MoodPick value={mood} onChange={setMood} />
        <label className="field">
          <span>Catatan (opsional)</span>
          <textarea rows={6} maxLength={DAY_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} placeholder={date === today() ? 'Apa yang terjadi hari ini?' : 'Apa yang terjadi hari itu?'} />
          <span className="muted small counter">{note.length}/{DAY_NOTE_MAX}</span>
        </label>
        <PhotoField value={photo} onChange={setPhoto} />
      </div>
    </Modal>
  );
}
