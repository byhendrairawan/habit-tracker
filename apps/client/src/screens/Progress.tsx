import { type Insight, activeDayStreak, addDays, badges, weekStart, bestActiveDayStreak, completionRate, habitStreak, insights, series, totalCheckIns } from '@habit/core';
import { useMemo, useState } from 'react';
import { Heatmap, TrendLine, WeekBars } from '../components/Charts';
import { Glyph, HabitTile } from '../components/Glyph';
import { DAY_LONG, pct } from '../lib/format';
import { ShareDialog } from '../components/ShareDialog';
import { Icon } from '../components/Icon';
import { useData, useToday } from '../lib/hooks';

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

export function Progress() {
  const { habits, idx } = useData();
  const t = useToday();
  const [range, setRange] = useState<30 | 90>(30);
  const [cat, setCat] = useState('');
  const [sharing, setSharing] = useState(false);
  const cats = useMemo(() => [...new Set(habits.filter((h) => !h.archived).map((h) => h.category).filter((c): c is string => !!c))].sort(), [habits]);
  const activeCat = cats.includes(cat) ? cat : '';
  const active = useMemo(() => habits.filter((h) => !h.archived && (!activeCat || h.category === activeCat)), [habits, activeCat]);
  const byCat = useMemo(() => {
    if (!cats.length) return [];
    const from = addDays(t, -(range - 1));
    const live = habits.filter((h) => !h.archived);
    const rows = cats.map((c) => ({ c, n: live.filter((h) => h.category === c).length, r: completionRate(live.filter((h) => h.category === c), idx, from, t) }));
    const none = live.filter((h) => !h.category);
    if (none.length) rows.push({ c: 'Tanpa kategori', n: none.length, r: completionRate(none, idx, from, t) });
    return rows;
  }, [cats, habits, idx, t, range]);
  const earned = useMemo(() => badges(habits, idx, t), [habits, idx, t]);
  const s = useMemo(() => {
    const rate = completionRate(active, idx, addDays(t, -(range - 1)), t);
    const streaks = active.map((h) => ({ h, s: habitStreak(h, idx, t) }));
    return {
      rate, streaks,
      activeDays: activeDayStreak(active, idx, t),
      bestActiveDays: bestActiveDayStreak(active, idx, t),
      total: totalCheckIns(habits, idx),
      week: series(active, idx, addDays(t, -6), t),
      trend: series(active, idx, addDays(t, -(range - 1)), t),
      heat: series(active, idx, weekStart(addDays(t, -7 * 52)), t),
    };
  }, [active, habits, idx, t, range]);

  return (
    <section className="screen progress">
      <header className="screen-head">
        <div>
          <p className="eyebrow">Statistik</p>
          <h1 className="title">Progres</h1>
        </div>
        <div className="head-actions">
        <button className="btn ghost" onClick={() => setSharing(true)} disabled={!habits.length}><Icon name="share" size={16} /> Bagikan</button>
        <div className="segmented small" role="group" aria-label="Rentang">
          {([30, 90] as const).map((r) => <button key={r} className={range === r ? 'on' : ''} aria-pressed={range === r} onClick={() => setRange(r)}>{r} hari</button>)}
        </div>
        </div>
      </header>
      {cats.length > 0 && (
        <div className="filter-row" role="group" aria-label="Kategori">
          <button className={`chip${!activeCat ? ' on' : ''}`} aria-pressed={!activeCat} onClick={() => setCat('')}>Semua</button>
          {cats.map((c) => <button key={c} className={`chip${activeCat === c ? ' on' : ''}`} aria-pressed={activeCat === c} onClick={() => setCat(c)}>{c}</button>)}
        </div>
      )}
      <div className="stats-grid">
        <Stat icon="target" value={pct(s.rate)} label={`Penyelesaian ${range} hari`} />
        <Stat icon="flame" value={`${s.activeDays}`} label="Hari aktif beruntun" hint="Hari berturut-turut dengan minimal 75% kebiasaan selesai" />
        <Stat icon="trophy" value={`${s.bestActiveDays}`} label="Rekor hari aktif" hint="Rekor hari aktif beruntun terpanjang" />
        <Stat icon="check" value={`${s.total}`} label="Total check-in" />
      </div>
      <div className="charts-grid">
        <div className="card">
          <h3 className="card-title"><Glyph name="progress" size={18} /> 7 hari terakhir</h3>
          <WeekBars data={s.week} />
        </div>
        <div className="card">
          <h3 className="card-title"><Glyph name="trendUp" size={18} /> Tren {range} hari</h3>
          <TrendLine data={s.trend} />
        </div>
        <div className="card span-2">
          <h3 className="card-title"><Glyph name="today" size={18} /> Kalender aktivitas</h3>
          <Heatmap data={s.heat} />
        </div>
        <div className="card">
          <h3 className="card-title"><Glyph name="flame" size={18} /> Streak per kebiasaan</h3>
          {s.streaks.length === 0 ? <p className="muted small">Belum ada kebiasaan aktif.</p> : (
            <ul className="streak-list">
              {s.streaks.map(({ h, s: st }) => (
                <li key={h.id}>
                  <HabitTile icon={h.icon} color={h.color} size="sm" />
                  <span className="grow">{h.name}</span>
                  <span className="streak-num"><Glyph name="flame" size={16} /> {st.current}</span>
                  <span className="muted small">terbaik {st.best} {st.unit === 'days' ? 'hr' : st.unit === 'weeks' ? 'mg' : 'bln'}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card">
          <h3 className="card-title"><Glyph name="star" size={18} /> Insight</h3>
          <InsightList />
        </div>
        {byCat.length > 0 && (
          <div className="card">
            <h3 className="card-title"><Glyph name="tag" size={18} /> Per kategori · {range} hari</h3>
            <ul className="cat-list">
              {byCat.map((r) => (
                <li key={r.c}>
                  <span className="grow">{r.c} <span className="muted small">· {r.n}</span></span>
                  <span className="cat-bar" aria-hidden="true"><i style={{ width: `${Math.round((r.r ?? 0) * 100)}%` }} /></span>
                  <strong className="num">{pct(r.r)}</strong>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className={`card${byCat.length ? '' : ' span-2'}`}>
          <h3 className="card-title"><Glyph name="trophy" size={18} /> Lencana · {earned.filter((b) => b.earned).length}/{earned.length}</h3>
          <ul className="badges">
            {earned.map((b) => (
              <li key={b.id} className={b.earned ? 'earned' : ''} title={b.desc}>
                <span className="badge-ic"><Glyph name={b.icon} size={22} solid={b.earned} /></span>
                <strong>{b.title}</strong>
                <span className="muted small">{b.earned ? b.desc : `${Math.round(b.progress * 100)}% · ${b.desc}`}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      {sharing && <ShareDialog onClose={() => setSharing(false)} />}
    </section>
  );
}

function Stat({ icon, value, label, hint }: { icon: string; value: string; label: string; hint?: string }) {
  return (
    <div className="card stat" title={hint}>
      <span className={`stat-icon${icon === 'flame' || icon === 'trophy' ? ' gold' : ''}`}><Glyph name={icon} size={20} /></span>
      <strong className="stat-value num">{value}</strong>
      <span className="muted small">{label}</span>
    </div>
  );
}
