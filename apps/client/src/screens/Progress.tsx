import { type Insight, activeDayStreak, addDays, badges, weekStart, bestActiveDayStreak, completionRate, habitStreak, insights, lastWeekStart, series, totalCheckIns, weeklyRecap } from '@habit/core';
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
      {cats.length > 0 && (
        <div className="filter-row" role="group" aria-label="Kategori">
          <button className={`chip${!activeCat ? ' on' : ''}`} aria-pressed={!activeCat} onClick={() => setCat('')}>Semua</button>
          {cats.map((c) => <button key={c} className={`chip${activeCat === c ? ' on' : ''}`} aria-pressed={activeCat === c} onClick={() => setCat(c)}>{c}</button>)}
        </div>
      )}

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
