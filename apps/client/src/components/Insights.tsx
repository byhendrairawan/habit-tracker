import { type Insight, insights } from '@habit/core';
import { useMemo } from 'react';
import { DAY_LONG, pct } from '../lib/format';
import { useData, useToday } from '../lib/hooks';
import { Glyph } from './Glyph';

function insightText(i: Insight): { icon: string; tone: string; title: string; body: string } {
  switch (i.kind) {
    case 'trend': {
      const d = Math.round((i.thisWeek - i.lastWeek) * 100);
      return d >= 0
        ? { icon: 'trendUp', tone: 'var(--primary)', title: d === 0 ? 'Stabil' : `Naik ${d} poin`, body: `Penyelesaian 7 hari terakhir ${pct(i.thisWeek)} dibanding ${pct(i.lastWeek)} minggu sebelumnya.` }
        : { icon: 'trendDown', tone: 'var(--danger)', title: `Turun ${-d} poin`, body: `Minggu ini ${pct(i.thisWeek)} dari sebelumnya ${pct(i.lastWeek)}. Coba kecilkan targetnya dulu.` };
    }
    case 'bestWeekday':
      return { icon: 'star', tone: 'var(--accent)', title: `Hari paling produktif: ${DAY_LONG[i.weekday]}`, body: `Rata-rata ${pct(i.rate)} kebiasaan selesai pada hari ${DAY_LONG[i.weekday]}.` };
    case 'topStreak':
      return { icon: 'flame', tone: '#d0662b', title: `Pertahankan "${i.name}"`, body: `Streak ${i.streak.current} ${i.streak.unit === 'days' ? 'hari' : i.streak.unit === 'weeks' ? 'minggu' : 'bulan'} berturut-turut. Jangan putus!` };
    case 'needsAttention':
      return { icon: 'target', tone: 'var(--muted)', title: `"${i.name}" perlu perhatian`, body: `Baru ${pct(i.rate)} dalam 30 hari. Pertimbangkan jadwal atau target yang lebih ringan.` };
  }
}

export function InsightList({ compact, strip }: { compact?: boolean; strip?: boolean }) {
  const { habits, idx } = useData();
  const t = useToday();
  const list = useMemo(() => insights(habits, idx, t), [habits, idx, t]);
  if (!list.length) return strip ? null : <p className="muted small">Insight akan muncul setelah beberapa hari pencatatan.</p>;
  return (
    <ul className={`insights${compact ? ' compact' : ''}${strip ? ' strip' : ''}`} aria-label={strip ? 'Insight minggu ini' : undefined}>
      {list.map((i, n) => {
        const x = insightText(i);
        return (
          <li key={n}>
            <span className="ins-icon" style={{ ['--tone' as string]: x.tone }} aria-hidden="true"><Glyph name={x.icon} size={18} /></span>
            <div><strong>{x.title}</strong><p className="muted small">{x.body}</p></div>
          </li>
        );
      })}
    </ul>
  );
}

