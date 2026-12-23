import { type DateKey, type WeeklyRecap, fromKey, plantOf, weekday, weeklyRecap } from '@habit/core';
import { useCallback, useMemo } from 'react';
import { DAY_LONG, DAY_SHORT, MONTHS } from '../lib/format';
import { useData } from '../lib/hooks';
import { CountUp, Flame } from './Flame';
import { PlantArt } from './Garden';
import { HabitTile } from './Glyph';
import { Icon } from './Icon';
import { Story } from './Story';

const SEEN_KEY = 'habit-tracker:recap-seen';

export function recapRange(r: Pick<WeeklyRecap, 'from' | 'to'>) {
  const a = fromKey(r.from);
  const b = fromKey(r.to);
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()}–${b.getDate()} ${MONTHS[b.getMonth()]}`
    : `${a.getDate()} ${MONTHS[a.getMonth()]!.slice(0, 3)} – ${b.getDate()} ${MONTHS[b.getMonth()]!.slice(0, 3)}`;
}

/** Rekap minggu `from` sudah dilihat (atau ditutup) di perangkat ini. */
export const recapSeen = (from: DateKey) => {
  try {
    return localStorage.getItem(SEEN_KEY) === from;
  } catch {
    return false;
  }
};
export const markRecapSeen = (from: DateKey) => {
  try {
    localStorage.setItem(SEEN_KEY, from);
  } catch {
    /* abaikan */
  }
};

function closing(rate: number | null) {
  if (rate === null) return 'Minggu itu belum ada catatan.';
  if (rate >= 0.9) return 'Hampir semua jadwal terpenuhi.';
  if (rate >= 0.7) return 'Sebagian besar jadwal terpenuhi.';
  if (rate >= 0.4) return 'Sekitar separuh jadwal terpenuhi.';
  return 'Banyak yang terlewat. Minggu ini bisa mulai dari satu kebiasaan.';
}

/** Rekap minggu yang dimulai pada `from`. */
export function RecapStory({ from, onClose, onShare }: { from: DateKey; onClose: () => void; onShare?: () => void }) {
  const { habits, idx } = useData();
  const r = useMemo(() => weeklyRecap(habits, idx, from), [habits, idx, from]);
  const close = useCallback(() => {
    markRecapSeen(from);
    onClose();
  }, [from, onClose]);
  const slides = useMemo(() => buildSlides(r, habits, idx, close, onShare), [r, habits, idx, close, onShare]);
  return <Story title="Rekap mingguan" range={recapRange(r)} slides={slides} onClose={close} />;
}

function buildSlides(r: WeeklyRecap, habits: ReturnType<typeof useData>['habits'], idx: ReturnType<typeof useData>['idx'], close: () => void, onShare?: () => void) {
  const pctNum = r.rate === null ? 0 : Math.round(r.rate * 100);
  const delta = r.rate !== null && r.prevRate !== null ? Math.round((r.rate - r.prevRate) * 100) : null;
  const max = Math.max(1, ...r.days.map((d) => d.due));
  const slides = [
    <div className="st-center" key="a">
      <p className="st-eyebrow">Minggumu</p>
      <p className="st-big num"><CountUp value={pctNum} suffix="%" /></p>
      <p className="st-sub">kebiasaan terjadwal selesai</p>
      {delta !== null && <p className={`st-chip ${delta >= 0 ? 'up' : 'down'}`}>{delta >= 0 ? `Naik ${delta} poin` : `Turun ${-delta} poin`} dari minggu sebelumnya</p>}
    </div>,
    <div className="st-center" key="b">
      <p className="st-eyebrow">Ritme harian</p>
      <div className="st-bars" role="img" aria-label={r.days.map((d) => `${DAY_SHORT[weekday(d.date)]} ${d.done} dari ${d.due}`).join(', ')}>
        {r.days.map((d) => (
          <div key={d.date} className={r.bestDay?.date === d.date ? 'best' : ''}>
            <span className="track" style={{ height: `${(Math.max(d.due, 0.4) / max) * 100}%` }}><span className="fill" style={{ height: d.due ? `${(d.done / d.due) * 100}%` : 0 }} /></span>
            <small>{DAY_SHORT[weekday(d.date)]}</small>
          </div>
        ))}
      </div>
      {r.bestDay ? <p className="st-title">Hari terbaik: {DAY_LONG[weekday(r.bestDay.date)]}</p> : <p className="st-title">Belum ada jadwal minggu itu</p>}
      <p className="st-sub">{r.perfectDays > 0 ? `${r.perfectDays} hari sempurna` : r.bestDay ? `${r.bestDay.done} dari ${r.bestDay.due} kebiasaan selesai` : ''}</p>
    </div>,
  ];
  if (r.star) {
    slides.push(
      <div className="st-center" key="c">
        <p className="st-eyebrow">Paling konsisten</p>
        <span className="st-tile"><HabitTile icon={r.star.habit.icon} color={r.star.habit.color} size="lg" done /></span>
        <p className="st-title">{r.star.habit.name}</p>
        <p className="st-sub">{Math.round(r.star.rate * 100)}% selesai sepanjang minggu</p>
        {r.needs && (
          <p className="st-chip">Paling sering terlewat: {r.needs.habit.name} ({Math.round(r.needs.rate * 100)}%)</p>
        )}
      </div>,
    );
  }
  if (r.topStreak || r.grew.length) {
    slides.push(
      <div className="st-center" key="d">
        <p className="st-eyebrow">Streak dan kebun</p>
        {r.topStreak && (
          <>
            <Flame n={r.topStreak.current * (r.topStreak.unit === 'days' ? 1 : 7)} size={72} />
            <p className="st-title">{r.topStreak.current} {r.topStreak.unit === 'days' ? 'hari' : r.topStreak.unit === 'weeks' ? 'minggu' : 'bulan'} beruntun</p>
            <p className="st-sub">{r.topStreak.habit.name}</p>
          </>
        )}
        {r.grew.length > 0 && (
          <>
            <div className="st-plants">
              {r.grew.slice(0, 5).map((g) => {
                const p = plantOf(g.habit, idx, r.to);
                return <span key={g.habit.id} title={`${g.habit.name}: ${g.name}`}><PlantArt level={p.level} color={g.habit.color} size={48} /><small>{g.habit.name}</small></span>;
              })}
            </div>
            <p className="st-sub">{r.grew.length} tanaman naik tahap</p>
          </>
        )}
      </div>,
    );
  }
  slides.push(
    <div className="st-center" key="e">
      <p className="st-eyebrow">Total</p>
      <p className="st-big num"><CountUp value={r.completed} /></p>
      <p className="st-sub">kebiasaan diselesaikan dari {habits.filter((h) => !h.archived).length} kebiasaan aktif</p>
      <p className="st-title">{closing(r.rate)}</p>
      <div className="st-actions">
        {onShare && <button className="btn ghost light" onClick={() => { close(); onShare(); }}><Icon name="share" size={16} /> Bagikan</button>}
        <button className="btn primary light" onClick={close}>Selesai</button>
      </div>
    </div>,
  );
  return slides;
}
