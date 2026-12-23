import { type CheckInIndex, type Habit, addDays, diffDays, strengthOf } from '@habit/core';
import { shortDate } from '../lib/format';

const DAYS = 90;
const W = 600;
const H = 96;

/** Kekuatan hari ini dan 30 hari lalu, dalam skala 0 sampai 100. */
export function strengthNow(h: Habit, idx: CheckInIndex, today: string) {
  const s = strengthOf(h, idx, today);
  const ref = addDays(today, -30);
  let before: number | null = null;
  for (const p of s.history) if (p.date <= ref) before = p.score;
  return { value: Math.round(s.score * 100), delta: before === null ? null : Math.round(s.score * 100) - Math.round(before * 100), history: s.history };
}

/** Garis kekuatan 90 hari terakhir. */
export function StrengthCard({ habit, idx, today }: { habit: Habit; idx: CheckInIndex; today: string }) {
  const s = strengthNow(habit, idx, today);
  const from = addDays(today, -(DAYS - 1));
  const start = habit.startDate > from ? habit.startDate : from;
  const span = Math.max(1, diffDays(today, start));
  const pts = s.history.filter((p) => p.date >= start).map((p) => `${((diffDays(p.date, start) / span) * W).toFixed(1)},${(H - 4 - p.score * (H - 8)).toFixed(1)}`);
  return (
    <section className="strength" aria-label="Kekuatan kebiasaan" style={{ ['--habit' as string]: habit.color }}>
      <div className="strength-head">
        <h3 className="card-title">Kekuatan</h3>
        <strong className="num">{s.value}<small> dari 100</small></strong>
      </div>
      {pts.length > 1 && (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Kekuatan sejak ${shortDate(start)}: sekarang ${s.value} dari 100`}>
            <line x1="0" x2={W} y1="4" y2="4" /><line x1="0" x2={W} y1={H / 2} y2={H / 2} /><line x1="0" x2={W} y1={H - 4} y2={H - 4} />
            <polyline points={pts.join(' ')} />
          </svg>
          <div className="mood-axis"><span>{shortDate(start)}</span><span>Hari ini</span></div>
        </>
      )}
      <p className="muted small">
        {s.delta === null ? '' : s.delta === 0 ? 'Sama dengan 30 hari lalu. ' : `${s.delta > 0 ? 'Naik' : 'Turun'} ${Math.abs(s.delta)} dibanding 30 hari lalu. `}
        Naik setiap kali dilakukan. Satu hari terlewat hanya mengurangi sedikit, tidak kembali ke nol seperti streak.
      </p>
    </section>
  );
}
