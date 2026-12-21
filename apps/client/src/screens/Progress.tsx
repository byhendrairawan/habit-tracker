import { activeDayStreak, addDays, badges, weekStart, bestActiveDayStreak, completionRate, habitStreak, lastWeekStart, series, totalCheckIns, weeklyRecap } from '@habit/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityCalendar, TrendLine, WeekBars } from '../components/Charts';
import { DayDetail } from '../components/DayDetail';
import { CountUp, Flame } from '../components/Flame';
import { Garden } from '../components/Garden';
import { Medal, TIER_LABEL, tierOf } from '../components/Medal';
import { RecapStory } from '../components/Recap';
import { toast } from '../lib/toast';
import { Glyph, HabitTile } from '../components/Glyph';
import { DAY_LONG, pct } from '../lib/format';
import { ShareDialog } from '../components/ShareDialog';
import { Icon } from '../components/Icon';
import { useData, useToday } from '../lib/hooks';
import { CatFilter, CatTile, useUsedCategories } from '../components/Categories';
import { InsightList } from '../components/Insights';
import { ProgressRing } from '../components/ProgressRing';
import { Sparkline } from '../components/Charts';
import { catKey } from '@habit/core';

export { InsightList };

const TABS = [
  { id: 'ringkasan', label: 'Ringkasan' },
  { id: 'grafik', label: 'Grafik' },
  { id: 'kebiasaan', label: 'Kebiasaan' },
  { id: 'lencana', label: 'Lencana' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const BADGES_KEY = 'habit-tracker:badges-seen';

/**
 * Lencana yang baru diraih sejak terakhir dilihat di perangkat ini. Saat pertama kali
 * (belum ada catatan), semua lencana yang sudah ada dianggap lama agar tidak membanjiri toast.
 */
function useFreshBadges(earnedIds: string[], titles: Record<string, string>) {
  const [fresh, setFresh] = useState<string[]>([]);
  const key = earnedIds.join(',');
  useEffect(() => {
    let seen: string[] | null = null;
    try {
      seen = JSON.parse(localStorage.getItem(BADGES_KEY) ?? 'null') as string[] | null;
    } catch {
      seen = null;
    }
    const nw = seen ? earnedIds.filter((id) => !seen!.includes(id)) : [];
    try {
      localStorage.setItem(BADGES_KEY, JSON.stringify([...new Set([...(seen ?? []), ...earnedIds])]));
    } catch {
      /* abaikan */
    }
    if (!nw.length) return;
    setFresh(nw);
    for (const id of nw) toast({ title: `Lencana baru: ${titles[id]}`, body: `Medali ${TIER_LABEL[tierOf(id)].toLowerCase()} untukmu.`, icon: 'trophy', tone: 'gold' });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return fresh;
}

export function Progress() {
  const { habits, idx } = useData();
  const t = useToday();
  const [range, setRange] = useState<30 | 90>(30);
  const [cat, setCat] = useState('');
  const [sharing, setSharing] = useState(false);
  const [recap, setRecap] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('ringkasan');
  const liveHabits = useMemo(() => habits.filter((h) => !h.archived), [habits]);
  const cats = useUsedCategories(liveHabits);
  const activeCat = cats.some((c) => catKey(c.name) === catKey(cat)) ? cat : '';
  const inCat = (name: string) => (h: { category?: string }) => !!h.category && catKey(h.category) === catKey(name);
  const active = useMemo(() => liveHabits.filter((h) => !activeCat || inCat(activeCat)(h)), [liveHabits, activeCat]);
  const byCat = useMemo(() => {
    if (!cats.length) return [];
    const from = addDays(t, -(range - 1));
    const rows = cats.map((c) => {
      const hs = liveHabits.filter(inCat(c.name));
      const r = completionRate(hs, idx, from, t);
      // Tren: 7 hari terakhir dibanding 7 hari sebelumnya.
      const now7 = completionRate(hs, idx, addDays(t, -6), t);
      const prev7 = completionRate(hs, idx, addDays(t, -13), addDays(t, -7));
      const spark = series(hs, idx, addDays(t, -29), t).map((d) => (d.due ? d.done / d.due : null));
      return { cat: c, n: hs.length, r, delta: now7 !== null && prev7 !== null ? Math.round((now7 - prev7) * 100) : null, spark };
    });
    return rows;
  }, [cats, liveHabits, idx, t, range]);
  const catInsight = useMemo(() => {
    const withDelta = byCat.filter((r) => r.delta !== null && r.delta !== 0);
    if (!withDelta.length) return null;
    const best = [...withDelta].sort((a, b) => b.delta! - a.delta!)[0]!;
    return best.delta! > 0 ? `${best.cat.name} naik ${best.delta} poin minggu ini` : `${best.cat.name} turun ${-best.delta!} poin minggu ini`;
  }, [byCat]);
  const earned = useMemo(() => badges(habits, idx, t), [habits, idx, t]);
  const fresh = useFreshBadges(earned.filter((b) => b.earned).map((b) => b.id), Object.fromEntries(earned.map((b) => [b.id, b.title])));
  const recapFrom = lastWeekStart(t);
  const hasRecap = useMemo(() => habits.length > 0 && weeklyRecap(habits, idx, recapFrom).rate !== null, [habits, idx, recapFrom]);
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

  // Tab lengket: ketuk untuk melompat ke bagian, dan tab aktif mengikuti posisi gulir.
  const refs = useRef<Partial<Record<Tab, HTMLElement | null>>>({});
  const jumping = useRef(0);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => {
      if (Date.now() < jumping.current) return;
      const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (vis) setTab((vis.target as HTMLElement).dataset.tab as Tab);
    }, { rootMargin: '-80px 0px -60% 0px' });
    for (const el of Object.values(refs.current)) if (el) io.observe(el);
    return () => io.disconnect();
  }, []);
  const jump = (id: Tab) => {
    setTab(id);
    jumping.current = Date.now() + 800;
    const el = refs.current[id];
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 70, behavior: 'smooth' });
  };
  const sec = (id: Tab) => ({ id: `p-${id}`, 'data-tab': id, ref: (el: HTMLElement | null) => { refs.current[id] = el; } });

  return (
    <section className="screen progress">
      <header className="screen-head">
        <div>
          <p className="eyebrow">Statistik</p>
          <h1 className="title">Progres</h1>
        </div>
        <div className="head-actions">
          {hasRecap && <button className="btn ghost" onClick={() => setRecap(true)}><Icon name="book" size={16} /> Rekap mingguan</button>}
          <button className="btn ghost" onClick={() => setSharing(true)} disabled={!habits.length}><Icon name="share" size={16} /> Bagikan</button>
          <div className="segmented small" role="group" aria-label="Rentang">
            {([30, 90] as const).map((r) => <button key={r} className={range === r ? 'on' : ''} aria-pressed={range === r} onClick={() => setRange(r)}>{r} hari</button>)}
          </div>
        </div>
      </header>
      <nav className="p-tabs" aria-label="Bagian progres">
        {TABS.map((x) => <button key={x.id} className={tab === x.id ? 'on' : ''} aria-current={tab === x.id ? 'true' : undefined} onClick={() => jump(x.id)}>{x.label}</button>)}
      </nav>
      <CatFilter cats={cats} value={activeCat} onChange={setCat} />

      <section className="p-section" aria-label="Ringkasan" {...sec('ringkasan')}>
        <div className="stats-grid">
          <Stat icon="target" value={s.rate === null ? null : Math.round(s.rate * 100)} suffix="%" label={`Penyelesaian ${range} hari`} />
          <Stat icon="flame" value={s.activeDays} label="Hari aktif beruntun" hint="Hari berturut-turut dengan minimal 75% kebiasaan selesai" />
          <Stat icon="trophy" value={s.bestActiveDays} label="Rekor hari aktif" hint="Rekor hari aktif beruntun terpanjang" />
          <Stat icon="check" value={s.total} label="Total check-in" />
        </div>
        <div className="card">
          <h3 className="card-title"><Glyph name="star" size={18} /> Insight</h3>
          <InsightList />
        </div>
      </section>

      <section className="p-section charts-grid" aria-label="Grafik" {...sec('grafik')}>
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
          <ActivityCalendar data={s.heat} todayKey={t} onPick={setDay} />
        </div>
        {byCat.length > 0 && (
          <div className="card span-2">
            <h3 className="card-title"><Glyph name="tag" size={18} /> Per kategori · {range} hari</h3>
            {catInsight && <p className="cat-insight"><Glyph name={catInsight.includes('naik') ? 'trendUp' : 'trendDown'} size={16} /> {catInsight}</p>}
            <ul className="cat-cards">
              {byCat.map((r) => (
                <li key={r.cat.id} style={{ ['--cat' as string]: r.cat.color }}>
                  <button className={`cat-card${catKey(activeCat) === catKey(r.cat.name) ? ' on' : ''}`} onClick={() => setCat(catKey(activeCat) === catKey(r.cat.name) ? '' : r.cat.name)}
                    aria-pressed={catKey(activeCat) === catKey(r.cat.name)} aria-label={`${r.cat.name}: ${pct(r.r)} dalam ${range} hari`}>
                    <ProgressRing value={r.r ?? 0} size={58} stroke={6} color={r.cat.color}>
                      <CatTile cat={r.cat} size={30} />
                    </ProgressRing>
                    <span className="cat-card-text">
                      <strong>{r.cat.name}</strong>
                      <span className="muted small">{r.n} kebiasaan</span>
                      <span className="cat-card-num"><b className="num">{pct(r.r)}</b>
                        {r.delta !== null && r.delta !== 0 && <span className={`delta ${r.delta > 0 ? 'up' : 'down'}`}>{r.delta > 0 ? '▲' : '▼'} {Math.abs(r.delta)}</span>}
                      </span>
                    </span>
                    <Sparkline data={r.spark} color={r.cat.color} width={68} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="p-section charts-grid" aria-label="Kebiasaan" {...sec('kebiasaan')}>
        <div className="card garden-card">
          <h3 className="card-title"><Glyph name="grow" size={18} /> Kebun kebiasaan</h3>
          <Garden big />
        </div>
        <div className="card">
          <h3 className="card-title"><Flame n={Math.max(0, ...s.streaks.map((x) => x.s.current))} size={18} /> Streak per kebiasaan</h3>
          {s.streaks.length === 0 ? <p className="muted small">Belum ada kebiasaan aktif.</p> : (
            <ul className="streak-list">
              {s.streaks.map(({ h, s: st }) => (
                <li key={h.id}>
                  <HabitTile icon={h.icon} color={h.color} size="sm" />
                  <span className="grow">{h.name}</span>
                  <span className="streak-num"><Flame n={st.current * (st.unit === 'days' ? 1 : st.unit === 'weeks' ? 7 : 30)} size={18} /> {st.current}</span>
                  <span className="muted small">terbaik {st.best} {st.unit === 'days' ? 'hr' : st.unit === 'weeks' ? 'mg' : 'bln'}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="p-section" aria-label="Lencana" {...sec('lencana')}>
        <div className="card">
          <h3 className="card-title"><Glyph name="trophy" size={18} /> Lencana · {earned.filter((b) => b.earned).length}/{earned.length}</h3>
          <ul className="medals">
            {[...earned].sort((a, b) => Number(b.earned) - Number(a.earned)).map((b) => (
              <li key={b.id} className={b.earned ? 'earned' : 'locked'} title={b.desc}>
                <Medal badge={b} fresh={fresh.includes(b.id)} />
                <strong>{b.title}</strong>
                <span className="muted small">{b.earned ? `${TIER_LABEL[tierOf(b.id)]} · ${b.desc}` : `${Math.round(b.progress * 100)}% · ${b.desc}`}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>
      {sharing && <ShareDialog onClose={() => setSharing(false)} />}
      {recap && <RecapStory from={recapFrom} onClose={() => setRecap(false)} onShare={() => setSharing(true)} />}
      {day && <DayDetail date={day} onClose={() => setDay(null)} />}
    </section>
  );
}

function Stat({ icon, value, suffix = '', label, hint }: { icon: string; value: number | null; suffix?: string; label: string; hint?: string }) {
  return (
    <div className="card stat" title={hint}>
      <span className={`stat-icon${icon === 'flame' || icon === 'trophy' ? ' gold' : ''}`}>{icon === 'flame' ? <Flame n={value ?? 0} size={22} /> : <Glyph name={icon} size={20} />}</span>
      <strong className="stat-value num">{value === null ? '–' : <CountUp value={value} suffix={suffix} />}</strong>
      <span className="muted small">{label}</span>
    </div>
  );
}
