import { type Habit, addDays, moodByDay, moodLinks, moodStats } from '@habit/core';
import { useMemo, useState } from 'react';
import { fmtNum, longDate, pct, shortDate } from '../lib/format';
import { useData, useToday } from '../lib/hooks';
import { useStore } from '../lib/store';
import { DayNoteDialog } from './DayNote';
import { HabitTile } from './Glyph';
import { Icon } from './Icon';
import { MOODS } from './NoteDialog';
import { PhotoThumb } from './Photo';

const PAGE = 5;

/** Suasana hati 30 hari dan semua catatan, bisa dicari. `dayNotes`: ikutkan catatan hari (tidak saat disaring per kategori). */
export function Journal({ habits, dayNotes = true }: { habits: Habit[]; dayNotes?: boolean }) {
  const { idx } = useData();
  const t = useToday();
  const checkins = useStore((s) => s.checkins);
  const days = useStore((s) => s.days);
  const [editing, setEditing] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const from = addDays(t, -29);
  const m = useMemo(() => moodStats(habits, idx, from, t, days), [habits, idx, from, t, days]);
  const byId = useMemo(() => new Map(habits.map((h) => [h.id, h])), [habits]);
  const notes = useMemo(
    () => [
      ...Object.values(checkins).filter((c) => !c.deleted && (c.note || c.mood || c.photo) && byId.has(c.habitId)).map((c) => ({ id: c.id, date: c.date, note: c.note, mood: c.mood, photo: c.photo, at: c.updatedAt, habit: byId.get(c.habitId) })),
      ...(dayNotes ? Object.values(days).filter((d) => !d.deleted).map((d) => ({ id: d.id, date: d.id, note: d.note, mood: d.mood, photo: d.photo, at: Infinity, habit: undefined })) : []),
    ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.at > a.at ? 1 : -1)),
    [checkins, days, dayNotes, byId],
  );
  const needle = q.trim().toLowerCase();
  const found = needle ? notes.filter((c) => c.note?.toLowerCase().includes(needle) || (c.habit?.name ?? 'Catatan hari').toLowerCase().includes(needle)) : notes;
  if (!notes.length) return <p className="muted small">Belum ada catatan. Pilih suasana hati di kartu Catatan hari pada layar Hari Ini, atau tulis catatan lewat menu ⋯ di samping kebiasaan.</p>;
  return (
    <div className="journal">
      {m.days.length > 0 && (
        <div className="mood-chart">
          <div className="mood-scale" aria-hidden="true">{[...MOODS].reverse().map((x) => <span key={x.label}>{x.face}</span>)}</div>
          <div className="mood-plot" role="img" aria-label={`Suasana hati 30 hari, rata-rata ${MOODS[Math.round(m.average!) - 1]!.label.toLowerCase()} dari ${m.days.length} hari`}>
            {m.days.map((d) => {
              const i = Math.round((new Date(d.date).getTime() - new Date(from).getTime()) / 86_400_000);
              return <i key={d.date} title={`${shortDate(d.date)}: ${MOODS[Math.round(d.mood) - 1]!.label}`} style={{ left: `${((i + 0.5) / 30) * 100}%`, bottom: `${((d.mood - 0.5) / 5) * 100}%` }} />;
            })}
          </div>
          <div className="mood-axis" aria-hidden="true"><span>{shortDate(from)}</span><span>{shortDate(t)}</span></div>
          {m.goodRate !== null && m.lowRate !== null && (
            <p className="muted small">Pada hari bersuasana baik {pct(m.goodRate)} kebiasaan selesai, pada hari yang kurang baik {pct(m.lowRate)}.</p>
          )}
        </div>
      )}
      <div className="journal-notes">
        {notes.length > 4 && <SearchField value={q} onChange={(v) => { setQ(v); setLimit(PAGE); }} label="Cari catatan" />}
        {found.length === 0 ? <p className="muted small">Tidak ada catatan yang cocok.</p> : (
          <ul className="notes-list">
            {found.slice(0, limit).map((c) => {
              return (
                <li key={c.id}>
                  {c.habit ? <HabitTile icon={c.habit.icon} color={c.habit.color} size="sm" /> : <HabitTile icon="note" color="#56657a" size="sm" />}
                  <div className="grow"><strong className="small">{c.habit?.name ?? 'Catatan hari'}</strong> <span className="muted small">{longDate(c.date)}</span>{c.note && <p>{c.note}</p>}{c.photo && <PhotoThumb id={c.photo} label={`Foto ${longDate(c.date)}`} />}</div>
                  {c.mood ? <span className="mood-face" role="img" aria-label={MOODS[c.mood - 1]!.label} title={MOODS[c.mood - 1]!.label}>{MOODS[c.mood - 1]!.face}</span> : null}
                  {!c.habit && <button className="icon-btn note-edit" onClick={() => setEditing(c.date)} aria-label={`Ubah catatan ${longDate(c.date)}`} title="Ubah"><Icon name="edit" size={16} /></button>}
                </li>
              );
            })}
          </ul>
        )}
        {found.length > limit && <button className="btn ghost" onClick={() => setLimit((l) => l + 20)}>Tampilkan lebih banyak</button>}
      </div>
      {editing && <DayNoteDialog date={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** Kebiasaan yang harinya terasa berbeda antara dilakukan dan tidak, dari 90 hari terakhir. */
export function MoodLinks({ habits }: { habits: Habit[] }) {
  const { habits: all, idx } = useData();
  const t = useToday();
  const days = useStore((s) => s.days);
  const { links, n } = useMemo(() => {
    const moods = moodByDay(all, idx, days, addDays(t, -90), addDays(t, -1));
    return { links: moodLinks(habits, idx, moods, t).slice(0, 5), n: moods.size };
  }, [all, habits, idx, days, t]);
  const one = (x: number) => fmtNum(Math.round(x * 10) / 10);
  return (
    <div className="card">
      <h2 className="card-title">Kebiasaan dan suasana hati</h2>
      {links.length === 0 ? (
        <p className="muted small">{n < 10 ? `Terisi setelah suasana hati dicatat sekitar 10 hari. Sejauh ini ${n} hari.` : 'Belum ada kebiasaan yang harinya terasa berbeda antara dilakukan dan tidak.'}</p>
      ) : (
        <>
          <p className="muted small">Rata-rata suasana hati (1 sampai 5) pada hari kebiasaan dilakukan dan tidak, 90 hari terakhir. Ini keterkaitan, belum tentu sebabnya.</p>
          <ul className="mood-links">
            {links.map((l) => (
              <li key={l.habit.id}>
                <HabitTile icon={l.habit.icon} color={l.habit.color} size="sm" />
                <span className="grow">
                  <strong>{l.habit.name}</strong>
                  {([['Dilakukan', l.done, l.doneDays, true], ['Tidak', l.missed, l.missedDays, false]] as const).map(([k, v, d, on]) => (
                    <span key={k} className="mood-bar"><span className="muted small">{k}</span><i aria-hidden="true"><b className={on ? 'on' : ''} style={{ width: `${(v / 5) * 100}%` }} /></i><span className="num small">{one(v)} <span className="muted">({d} hari)</span></span></span>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function SearchField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div className="search-field">
      <Icon name="search" size={18} />
      <input type="search" value={value} placeholder={label} aria-label={label} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
