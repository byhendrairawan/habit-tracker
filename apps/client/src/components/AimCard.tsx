import { type AimProgress, type Habit, aimOf } from '@habit/core';
import { fmtNum, fullDate, shortDate } from '../lib/format';
import { useData, useToday } from '../lib/hooks';
import { HabitTile } from './Glyph';

const one = (n: number) => fmtNum(n >= 10 ? Math.round(n) : Math.round(n * 10) / 10);

/** Satu kalimat: apa yang dibutuhkan untuk sampai, dibanding laju empat minggu terakhir. */
export function aimLine(h: Habit, p: AimProgress): string {
  const by = h.aim!.by;
  if (p.reached) return `Tercapai, terkumpul ${fmtNum(p.sum)} ${h.unit}.`;
  if (p.over) return `Tenggat ${fullDate(by!)} sudah lewat, kurang ${fmtNum(p.left)} ${h.unit}.`;
  const usual = p.pace > 0 ? `rata-rata sekarang ${one(p.pace)}` : 'belum ada catatan';
  if (p.need !== null) return `Butuh ${one(p.need)} ${h.unit} per hari sampai ${shortDate(by!)}, ${usual}.`;
  return p.eta ? `Dengan ${usual} ${h.unit} per hari, tercapai sekitar ${fullDate(p.eta)}.` : `Kurang ${fmtNum(p.left)} ${h.unit}, ${usual}.`;
}

export function AimBar({ habit: h, p }: { habit: Habit; p: AimProgress }) {
  return (
    <>
      <div className="aim-num"><span><strong className="num">{fmtNum(p.sum)}</strong> dari {fmtNum(p.total)} {h.unit}</span><span className="num">{Math.floor(p.ratio * 100)}%</span></div>
      <div className="aim-bar" role="progressbar" aria-label={`Sasaran ${h.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(p.ratio * 100)}><i style={{ width: `${p.ratio * 100}%` }} /></div>
      <p className="muted small">{aimLine(h, p)}</p>
    </>
  );
}

/** Semua sasaran total yang sedang dikejar. Tidak digambar bila belum ada. */
export function AimCard({ habits }: { habits: Habit[] }) {
  const { idx } = useData();
  const t = useToday();
  const rows = habits.map((h) => ({ h, p: aimOf(h, idx, t) })).filter((r): r is { h: Habit; p: AimProgress } => !!r.p);
  if (!rows.length) return null;
  return (
    <div className="card">
      <h2 className="card-title">Sasaran</h2>
      <ul className="aim-list">
        {rows.map(({ h, p }) => (
          <li key={h.id} style={{ ['--habit' as string]: h.color }}>
            <HabitTile icon={h.icon} color={h.color} size="sm" />
            <div className="grow"><strong>{h.name}</strong><AimBar habit={h} p={p} /></div>
          </li>
        ))}
      </ul>
    </div>
  );
}
