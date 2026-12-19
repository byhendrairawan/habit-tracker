import { type Insight, addDays, completionRate, habitStreak, insights, perfectDayStreak, series, totalCheckIns } from '@habit/core';
import { useMemo, useState } from 'react';
import { Heatmap, TrendLine, WeekBars } from '../components/Charts';
import { Icon } from '../components/Icon';
import { DAY_LONG, pct } from '../lib/format';
import { useData, useToday } from '../lib/hooks';

function insightText(i: Insight): { icon: string; title: string; body: string } {
  switch (i.kind) {
    case 'trend': {
      const d = Math.round((i.thisWeek - i.lastWeek) * 100);
      return d >= 0
        ? { icon: '📈', title: d === 0 ? 'Stabil' : `Naik ${d} poin`, body: `Penyelesaian 7 hari terakhir ${pct(i.thisWeek)} dibanding ${pct(i.lastWeek)} minggu sebelumnya.` }
        : { icon: '📉', title: `Turun ${-d} poin`, body: `Minggu ini ${pct(i.thisWeek)} dari sebelumnya ${pct(i.lastWeek)}. Coba kecilkan targetnya dulu.` };
    }
    case 'bestWeekday':
      return { icon: '⭐', title: `Hari paling produktif: ${DAY_LONG[i.weekday]}`, body: `Rata-rata ${pct(i.rate)} kebiasaan selesai pada hari ${DAY_LONG[i.weekday]}.` };
    case 'topStreak':
      return { icon: '🔥', title: `Pertahankan "${i.name}"`, body: `Streak ${i.streak.current} ${i.streak.unit === 'days' ? 'hari' : 'minggu'} berturut-turut. Jangan putus!` };
    case 'needsAttention':
      return { icon: '🎯', title: `"${i.name}" perlu perhatian`, body: `Baru ${pct(i.rate)} dalam 30 hari. Pertimbangkan jadwal atau target yang lebih ringan.` };
  }
}

export function InsightList({ compact }: { compact?: boolean }) {
  const { habits, idx } = useData();
  const t = useToday();
  const list = useMemo(() => insights(habits, idx, t), [habits, idx, t]);
  if (!list.length) return <p className="muted small">Insight akan muncul setelah beberapa hari pencatatan.</p>;
  return (
    <ul className={`insights${compact ? ' compact' : ''}`}>
      {list.map((i, n) => {
        const x = insightText(i);
        return (
          <li key={n}>
            <span className="ins-icon" aria-hidden="true">{x.icon}</span>
            <div><strong>{x.title}</strong><p className="muted small">{x.body}</p></div>
          </li>
        );
      })}
    </ul>
  );
}

export function Progress() {
  const { habits, idx } = useData();
  const t = useToday();
  const [range, setRange] = useState<30 | 90>(30);
  const active = useMemo(() => habits.filter((h) => !h.archived), [habits]);
  const s = useMemo(() => {
    const rate = completionRate(active, idx, addDays(t, -(range - 1)), t);
    const streaks = active.map((h) => ({ h, s: habitStreak(h, idx, t) }));
    const best = streaks.reduce((m, x) => Math.max(m, x.s.unit === 'days' ? x.s.best : 0), 0);
    return {
      rate, best, streaks,
      perfect: perfectDayStreak(active, idx, t),
      total: totalCheckIns(habits, idx),
      week: series(active, idx, addDays(t, -6), t),
      trend: series(active, idx, addDays(t, -(range - 1)), t),
      heat: series(active, idx, addDays(t, -7 * 26 + 1), t),
    };
  }, [active, habits, idx, t, range]);

  return (
    <section className="screen progress">
      <header className="screen-head">
        <div>
          <p className="eyebrow">Statistik</p>
          <h1 className="title">Progres</h1>
        </div>
        <div className="segmented small" role="group" aria-label="Rentang">
          {([30, 90] as const).map((r) => <button key={r} className={range === r ? 'on' : ''} aria-pressed={range === r} onClick={() => setRange(r)}>{r} hari</button>)}
        </div>
      </header>
      <div className="stats-grid">
        <Stat icon="target" value={pct(s.rate)} label={`Penyelesaian ${range} hari`} />
        <Stat icon="flame" value={`${s.perfect}`} label="Streak hari sempurna" />
        <Stat icon="trophy" value={`${s.best}`} label="Streak terbaik (hari)" />
        <Stat icon="check" value={`${s.total}`} label="Total check-in" />
      </div>
      <div className="charts-grid">
        <div className="card">
          <h3 className="card-title">7 hari terakhir</h3>
          <WeekBars data={s.week} />
        </div>
        <div className="card">
          <h3 className="card-title">Tren {range} hari</h3>
          <TrendLine data={s.trend} />
        </div>
        <div className="card span-2">
          <h3 className="card-title">Kalender aktivitas</h3>
          <Heatmap data={s.heat} />
        </div>
        <div className="card">
          <h3 className="card-title">Streak per kebiasaan</h3>
          {s.streaks.length === 0 ? <p className="muted small">Belum ada kebiasaan aktif.</p> : (
            <ul className="streak-list">
              {s.streaks.map(({ h, s: st }) => (
                <li key={h.id}>
                  <span className="habit-icon sm" style={{ ['--habit' as string]: h.color }} aria-hidden="true">{h.icon}</span>
                  <span className="grow">{h.name}</span>
                  <span className="streak-num"><Icon name="flame" size={14} /> {st.current}</span>
                  <span className="muted small">terbaik {st.best} {st.unit === 'days' ? 'hr' : 'mg'}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card">
          <h3 className="card-title"><Icon name="spark" size={16} /> Insight</h3>
          <InsightList />
        </div>
      </div>
    </section>
  );
}

function Stat({ icon, value, label }: { icon: string; value: string; label: string }) {
  return (
    <div className="card stat">
      <span className="stat-icon"><Icon name={icon} size={18} /></span>
      <strong className="stat-value">{value}</strong>
      <span className="muted small">{label}</span>
    </div>
  );
}
