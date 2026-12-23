import { type Habit, addDays, moodStats } from '@habit/core';
import { useMemo, useState } from 'react';
import { longDate, pct, shortDate } from '../lib/format';
import { useData, useToday } from '../lib/hooks';
import { useStore } from '../lib/store';
import { HabitTile } from './Glyph';
import { Icon } from './Icon';
import { MOODS } from './NoteDialog';

const PAGE = 5;

/** Suasana hati 30 hari dan semua catatan, bisa dicari. */
export function Journal({ habits }: { habits: Habit[] }) {
  const { idx } = useData();
  const t = useToday();
  const checkins = useStore((s) => s.checkins);
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const from = addDays(t, -29);
  const m = useMemo(() => moodStats(habits, idx, from, t), [habits, idx, from, t]);
  const byId = useMemo(() => new Map(habits.map((h) => [h.id, h])), [habits]);
  const notes = useMemo(
    () => Object.values(checkins).filter((c) => !c.deleted && (c.note || c.mood) && byId.has(c.habitId)).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.updatedAt - a.updatedAt)),
    [checkins, byId],
  );
  const needle = q.trim().toLowerCase();
  const found = needle ? notes.filter((c) => c.note?.toLowerCase().includes(needle) || byId.get(c.habitId)!.name.toLowerCase().includes(needle)) : notes;
  if (!notes.length) return <p className="muted small">Belum ada catatan. Tambahkan catatan atau suasana hati lewat menu ⋯ di samping kebiasaan pada layar Hari Ini.</p>;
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
              const h = byId.get(c.habitId)!;
              return (
                <li key={c.id}>
                  <HabitTile icon={h.icon} color={h.color} size="sm" />
                  <div className="grow"><strong className="small">{h.name}</strong> <span className="muted small">{longDate(c.date)}</span>{c.note && <p>{c.note}</p>}</div>
                  {c.mood ? <span className="mood-face" role="img" aria-label={MOODS[c.mood - 1]!.label} title={MOODS[c.mood - 1]!.label}>{MOODS[c.mood - 1]!.face}</span> : null}
                </li>
              );
            })}
          </ul>
        )}
        {found.length > limit && <button className="btn ghost" onClick={() => setLimit((l) => l + 20)}>Tampilkan lebih banyak</button>}
      </div>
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
