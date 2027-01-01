import { useStore } from '../lib/store';
import { Sticker } from '../components/Sticker';
import { type DayScore, activeDayStreak, addDays, badges, weekStart, bestActiveDayStreak, completionRate, weekTrend, habitStreak, identities, isAvoid, lastWeekStart, rateToDate, recapYear, series, totalCheckIns } from '@habit/core';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { ActivityCalendar, HeatScale, TrendLine, WeekBars, heatLevel } from '../components/Charts';
import { AimCard } from '../components/AimCard';
import { DayDetail } from '../components/DayDetail';
import { EmptyState } from '../components/EmptyState';
import { CountUp, Flame } from '../components/Flame';
import { Garden } from '../components/Garden';
import { Medal, TIER_LABEL, tierOf } from '../components/Medal';
import { strengthNow } from '../components/Strength';
import { MetricsTab } from '../components/Metrics';
import { FriendsProgress } from '../components/Buddies';
import { SubTabs, useSubTab } from '../components/SubTabs';
import { lazyPart } from '../lib/parts';
import { toast } from '../lib/toast';
import { Glyph, HabitTile } from '../components/Glyph';
import { Head } from '../components/Head';
import { CardHead, Coins, HabitRing, Ring } from '../components/Ring';
import { useShell } from '../lib/shell';
import { fmtNum, pct, shortDate } from '../lib/format';
import { Icon } from '../components/Icon';
import { balancedCols, useData, useElementWidth, useToday } from '../lib/hooks';
import { CatFilter, CatTile, useUsedCategories } from '../components/Categories';
import { InsightList } from '../components/Insights';
import { ProgressRing } from '../components/ProgressRing';
import { Sparkline } from '../components/Charts';
import { Journal, MoodLinks } from '../components/Journal';
import { ReviewCard } from '../components/Review';
import { catKey } from '@habit/core';

export { InsightList };

const RecapStory = lazyPart(() => import('../components/Recap').then((m) => m.RecapStory));
const ShareDialog = lazyPart(() => import('../components/ShareDialog').then((m) => m.ShareDialog));
const YearStory = lazyPart(() => import('../components/YearRecap').then((m) => m.YearStory));

const TABS = [
  { id: 'ringkasan', label: 'Ringkasan' },
  { id: 'grafik', label: 'Grafik' },
  { id: 'kebiasaan', label: 'Kebiasaan' },
  { id: 'angka', label: 'Angka' },
  { id: 'jurnal', label: 'Jurnal' },
  { id: 'lencana', label: 'Lencana' },
] as const;
const TAB_IDS = TABS.map((x) => x.id);
/** Bagian yang angkanya mengikuti kategori terpilih. */
const BY_CAT = ['ringkasan', 'grafik', 'kebiasaan', 'jurnal'];

const BADGES_KEY = 'habit-tracker:badges-seen';

/** Kotak cincin tiap kebiasaan. Mulai 6 kebiasaan, kolomnya dibagi rata supaya baris terakhir tidak tinggal satu-dua. */
function RingGrid({ n, label, children }: { n: number; label: string; children: ReactNode }) {
  const [ref, width] = useElementWidth<HTMLUListElement>();
  // HP (kolom sempit): kotak minimal 96px, tiga sejajar; layar lebar: minimal 120px agar nama dua baris muat.
  const cols = balancedCols(width, n, width < 560 ? 96 : 120, width < 560 ? 8 : 10);
  // Kolom rata; baris terakhir yang tidak penuh berada di tengah (rupa.css .rgs[data-bal]).
  const bal = n >= 6 && cols > 0;
  return <ul ref={ref} className="rgs" data-bal={bal || undefined} aria-label={label} style={bal ? { ['--cols' as string]: cols } : undefined}>{children}</ul>;
}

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
    for (const id of nw) toast({ title: `Lencana baru: ${titles[id]}`, body: `Medali ${TIER_LABEL[tierOf(id)].toLowerCase()}`, icon: 'trophy', tone: 'gold' });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return fresh;
}

export function Progress({ onAdd, onToday }: { onAdd: () => void; onToday: () => void }) {
  const { habits, idx } = useData();
  const t = useToday();
  const { openHabit } = useShell();
  const ceria = useStore((s) => s.settings.look) === 'ceria';
  const [range, setRange] = useState<30 | 90>(30);
  const [cat, setCat] = useState('');
  const [sharing, setSharing] = useState(false);
  const [recap, setRecap] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const [tab, setTab] = useSubTab('progres', TAB_IDS);
  const [year, setYear] = useState(false);
  const liveHabits = useMemo(() => habits.filter((h) => !h.archived), [habits]);
  const cats = useUsedCategories(liveHabits);
  const activeCat = cats.some((c) => catKey(c.name) === catKey(cat)) ? cat : '';
  const inCat = (name: string) => (h: { category?: string }) => !!h.category && catKey(h.category) === catKey(name);
  const active = useMemo(() => liveHabits.filter((h) => !activeCat || inCat(activeCat)(h)), [liveHabits, activeCat]);
  const byCat = useMemo(() => {
    if (tab !== 'grafik' || !cats.length) return [];
    const from = addDays(t, -(range - 1));
    const rows = cats.map((c) => {
      const hs = liveHabits.filter(inCat(c.name));
      const r = rateToDate(hs, idx, from, t);
      // Tren: 7 hari terakhir dibanding 7 hari sebelumnya.
      const { now: now7, before: prev7 } = weekTrend(hs, idx, t);
      const spark = series(hs, idx, addDays(t, -29), t).map((d) => (d.due ? d.done / d.due : null));
      return { cat: c, n: hs.length, r, delta: now7 !== null && prev7 !== null ? Math.round((now7 - prev7) * 100) : null, spark };
    });
    return rows;
  }, [tab, cats, liveHabits, idx, t, range]);
  const catInsight = useMemo(() => {
    const withDelta = byCat.filter((r) => r.delta !== null && r.delta !== 0);
    if (!withDelta.length) return null;
    const sorted = [...withDelta].sort((a, b) => b.delta! - a.delta!);
    const [best, worst] = [sorted[0]!, sorted.at(-1)!];
    // Yang naik dan yang turun paling banyak, supaya penurunan tidak luput.
    const parts = [best.delta! > 0 && `${best.cat.name} naik ${best.delta} poin`, worst.delta! < 0 && `${worst.cat.name} turun ${-worst.delta!} poin`].filter(Boolean);
    return `${parts.join(', ')} dibanding 7 hari sebelumnya.`;
  }, [byCat]);
  const earned = useMemo(() => badges(habits, idx, t), [habits, idx, t]);
  const fresh = useFreshBadges(earned.filter((b) => b.earned).map((b) => b.id), Object.fromEntries(earned.map((b) => [b.id, b.title])));
  const recapFrom = lastWeekStart(t);
  const hasRecap = useMemo(() => completionRate(habits.filter((h) => !h.archived), idx, recapFrom, addDays(recapFrom, 6)) !== null, [habits, idx, recapFrom]);
  const recapOf = recapYear(t);
  const hasYear = habits.some((h) => h.startDate <= `${recapOf}-12-01` && (idx.get(h.id)?.size ?? 0) > 0);
  // Belum ada yang bisa dihitung: ajakan mulai, bukan deretan angka 0. Kebiasaan yang dihindari terhitung tanpa dicentang.
  const started = useMemo(() => totalCheckIns(habits, idx) > 0 || habits.some(isAvoid), [habits, idx]);
  const blank = tab === 'ringkasan' || tab === 'grafik' ? !started : tab === 'kebiasaan' && !habits.length;
  // Hanya tab yang terbuka yang dihitung.
  const base = useMemo(() => blank || tab !== 'ringkasan' ? null : {
    rate: rateToDate(active, idx, addDays(t, -(range - 1)), t),
    activeDays: activeDayStreak(active, idx, t),
    bestActiveDays: bestActiveDayStreak(active, idx, t),
    total: totalCheckIns(activeCat ? active : habits, idx),
    week: series(active, idx, addDays(t, -6), t),
    before: active.some((h) => h.startDate <= addDays(t, -(range + 6))) ? completionRate(active, idx, addDays(t, -(2 * range - 1)), addDays(t, -range)) : null,
    heat: series(active, idx, weekStart(addDays(t, -7 * 15)), t),
    rings: active.map((h) => ({ h, r: rateToDate([h], idx, addDays(t, -(range - 1)), t), best: habitStreak(h, idx, t).best })),
  }, [blank, tab, active, activeCat, habits, idx, t, range]);
  const sum = base && { ...base, diff: Math.round((base.rate ?? 0) * 100) - Math.round((base.before ?? 0) * 100) };
  const weekDue = sum ? sum.week.reduce((n, d) => n + d.due, 0) : 0;
  const weekRate = sum && weekDue ? sum.week.reduce((n, d) => n + d.done, 0) / weekDue : null;
  const charts = useMemo(() => blank || tab !== 'grafik' ? null : {
    trend: settledDays(series(active, idx, addDays(t, -(range - 1)), t)),
    heat: series(active, idx, weekStart(addDays(t, -7 * 52)), t),
  }, [blank, tab, active, idx, t, range]);
  const rows = useMemo(() => blank || tab !== 'kebiasaan' ? null : active.map((h) => ({ h, st: habitStreak(h, idx, t), power: isAvoid(h) ? null : strengthNow(h, idx, t) })), [blank, tab, active, idx, t]);

  const who = useMemo(() => tab !== 'kebiasaan' ? [] : identities(activeCat ? active : habits, idx, t), [tab, activeCat, active, habits, idx, t]);

  return (
    <section className="screen progress">
      <Head title="Progres">
        {hasRecap && <button className="btn ghost icon-on-phone" onClick={() => setRecap(true)}><Icon name="book" size={20} /> <span>Rekap mingguan</span></button>}
        <button className="btn ghost icon-on-phone" onClick={() => setSharing(true)} disabled={!habits.length}><Icon name="share" size={20} /> <span>Bagikan</span></button>
      </Head>
      <SubTabs label="Bagian progres" tabs={TABS} value={tab} onPick={setTab} />
      {!blank && ((BY_CAT.includes(tab) && cats.length > 0) || sum || charts) && (
        <div className="filter-bar">
          {BY_CAT.includes(tab) && <CatFilter cats={cats} value={activeCat} onChange={setCat} />}
          {(sum || charts) && (
            <div className="segmented small" role="group" aria-label="Rentang">
              {([30, 90] as const).map((r) => <button key={r} className={range === r ? 'on' : ''} aria-pressed={range === r} onClick={() => setRange(r)}>{r} hari</button>)}
            </div>
          )}
        </div>
      )}

      {blank && (
        <section className="p-section">
          {habits.length
            ? <EmptyState text="Centang satu kebiasaan, lalu kemajuannya tampil di sini." action={<button className="btn primary" onClick={onToday}>Buka Hari Ini</button>} />
            : <EmptyState text="Kemajuanmu tampil di sini setelah kebiasaan pertama dicentang." action={<button className="btn primary" onClick={onAdd}><Icon name="plus" size={18} /> Buat kebiasaan</button>} />}
        </section>
      )}

      {sum && (
        <section className="p-section" aria-label="Ringkasan">
          <div className="pn p1 overall">
            <Ring value={sum.rate ?? 0} size={104} color="var(--primary)" className="ink"><strong className="num">{sum.rate === null ? '–' : <CountUp value={Math.round(sum.rate * 100)} suffix="%" />}</strong></Ring>
            <div className="overall-text">
              <h2>Penyelesaian {range} hari</h2>
              <p className="small">{sum.before === null || sum.rate === null ? `Belum ada ${range} hari sebelumnya untuk dibandingkan.` : sum.diff === 0 ? `Sama dengan ${range} hari sebelumnya.` : `${sum.diff > 0 ? 'Naik' : 'Turun'} ${Math.abs(sum.diff)} poin dibanding ${range} hari sebelumnya (${pct(sum.before)}).`}</p>
            </div>
            <div className="stats-grid">
              <Stat value={sum.activeDays} label="Hari aktif beruntun" hint="Hari berturut-turut dengan minimal 75% kebiasaan selesai" />
              <Stat value={sum.bestActiveDays} label="Rekor hari aktif" hint="Rekor hari aktif beruntun terpanjang" />
              <Stat value={sum.total} label="Total check-in" />
            </div>
          </div>
          <p className="muted small stats-note">Hari aktif: minimal 75% kebiasaan hari itu selesai.</p>
          <RingGrid n={sum.rings.length} label={`Tiap kebiasaan, ${range} hari`}>
            {sum.rings.map(({ h, r }) => (
              <li key={h.id} style={{ ['--habit' as string]: h.color }}>
                <button onClick={(e) => openHabit(h.id, e.currentTarget)} aria-label={`${h.name}, ${pct(r)}`}><HabitRing icon={h.icon} color={h.color} value={r ?? 0} size={60} /><span className="n">{h.name}</span><span className="muted small num">{pct(r)}</span></button>
              </li>
            ))}
          </RingGrid>
          {hasYear && (
            <div className="strip">
              <Icon name="recap" size={18} />
              <span className="grow"><strong>Rekap {recapOf}</strong></span>
              <button className="btn small" onClick={() => setYear(true)}>Lihat</button>
            </div>
          )}
          <AimCard habits={active} />
          <div className="charts-grid">
            <div className="card bars-card">
              <h2 className="card-title">7 hari terakhir</h2>
              <WeekBars data={sum.week} />
              {ceria && weekRate !== null && <Sticker value={`${Math.round(weekRate * 100)}%`} tone="coral">rata-rata</Sticker>}
            </div>
            <div className="card">
              <CardHead icon="progress" title="16 minggu terakhir" sub={activeCat || 'Semua kebiasaan'} />
              <div className="heat16" role="img" aria-label="Penyelesaian tiap hari selama 16 minggu">
                {sum.heat.map((d) => <i key={d.date} className={`l${heatLevel(d)}${d.date === t ? ' now' : ''}`} title={`${shortDate(d.date)}, ${d.due ? `${d.done} dari ${d.due}` : 'tidak ada jadwal'}`} />)}
              </div>
              <HeatScale />
            </div>
            <div className="card">
              <CardHead icon="flame" title="Lencana beruntun" sub="Untuk 7, 21, dan 66 kali beruntun" />
              {sum.rings.slice(0, 8).map(({ h, best }) => (
                <button key={h.id} className="ms" style={{ ['--habit' as string]: h.color }} onClick={(e) => openHabit(h.id, e.currentTarget)}><Glyph name={h.icon} size={21} strokeWidth={1.7} /><span className="n">{h.name}</span><Coins best={best} /></button>
              ))}
            </div>
            <div className="card">
              <h2 className="card-title">Catatan minggu ini</h2>
              <InsightList />
            </div>
          </div>
        </section>
      )}

      {charts && (
      <section className="p-section charts-grid" aria-label="Grafik">
        <div className="card span-2">
          <h2 className="card-title">{`Tren ${range} hari`}</h2>
          <TrendLine data={charts.trend} />
        </div>
        <div className="card span-2">
          <h2 className="card-title">Kalender aktivitas</h2>
          <ActivityCalendar data={charts.heat} todayKey={t} onPick={setDay} summary />
        </div>
        {byCat.length > 0 && (
          <div className="card span-2">
            <h2 className="card-title">Per kategori, {range} hari</h2>
            {catInsight && <p className="cat-insight">{catInsight}</p>}
            <ul className="cat-cards">
              {byCat.map((r) => (
                <li key={r.cat.id} style={{ ['--cat' as string]: r.cat.color }}>
                  <button className={`cat-card${catKey(activeCat) === catKey(r.cat.name) ? ' on' : ''}`} onClick={() => setCat(catKey(activeCat) === catKey(r.cat.name) ? '' : r.cat.name)}
                    aria-pressed={catKey(activeCat) === catKey(r.cat.name)} aria-label={`${r.cat.name}: ${pct(r.r)} dalam ${range} hari`}>
                    <ProgressRing value={r.r ?? 0} size={52} stroke={4} color="var(--cat-ink)">
                      <CatTile cat={r.cat} size={30} />
                    </ProgressRing>
                    <span className="cat-card-text">
                      <strong>{r.cat.name}</strong>
                      <span className="muted small">{r.n} kebiasaan</span>
                      <span className="cat-card-num"><b className="num">{pct(r.r)}</b>
                        {r.delta !== null && r.delta !== 0 && <span className={`delta ${r.delta > 0 ? 'up' : 'down'}`}>{r.delta > 0 ? '+' : '−'}{Math.abs(r.delta)} poin minggu ini</span>}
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
      )}

      {rows && (
        <section className="p-section" aria-label="Kebiasaan">
          <div className="card garden-card">
            <h2 className="card-title">Kebun kebiasaan</h2>
            <Garden big />
          </div>
          {who.length > 0 && (
            <div className="card">
              <h2 className="card-title">Identitas</h2>
              <p className="muted small power-note">Setiap kali kebiasaan selesai, satu suara masuk untuk identitas yang didukungnya.</p>
              <ul className="streak-list">
                {who.map((w) => (
                  <li key={w.text}>
                    <span className="grow"><span className="power-name">Saya {w.text}</span><span className="muted small">{w.habits.map((h) => h.name).join(', ')}</span></span>
                    <span className="streak-side"><span className="streak-num">{fmtNum(w.total)} suara</span><span className="muted small">{fmtNum(w.week)} sejak Senin</span></span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="card">
            <h2 className="card-title">Kekuatan dan streak</h2>
            {rows.length === 0 ? <p className="muted small">Belum ada kebiasaan aktif.</p> : (
              <>
                <p className="muted small power-note">Kekuatan naik setiap kali dilakukan dan hanya turun sedikit saat terlewat, dalam skala 0 sampai 100.</p>
                <ul className="streak-list">
                  {rows.map(({ h, st, power }) => (
                    <li key={h.id} style={{ ['--habit' as string]: h.color }}>
                      <HabitTile icon={h.icon} color={h.color} size="sm" />
                      <span className="grow">
                        <span className="power-name">{h.name}</span>
                        {power && <span className="power" role="img" aria-label={`Kekuatan ${power.value} dari 100`}><i><b style={{ width: `${power.value}%` }} /></i><small className="num">{power.value}</small></span>}
                      </span>
                      <span className="streak-side">
                        <span className="streak-num"><Flame n={st.current} size={18} /> {st.current}</span>
                        <span className="muted small">terbaik {st.best} {st.unit === 'days' ? 'hari' : st.unit === 'weeks' ? 'minggu' : 'bulan'}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </section>
      )}

      {tab === 'ringkasan' && <FriendsProgress />}

      {tab === 'angka' && <MetricsTab />}

      {tab === 'jurnal' && (
      <section className="p-section" aria-label="Jurnal">
        <ReviewCard />
        <div className="card">
          <h2 className="card-title">Jurnal dan suasana hati</h2>
          <Journal habits={active} dayNotes={!activeCat} />
        </div>
        <MoodLinks habits={active} />
      </section>
      )}

      {tab === 'lencana' && (
      <section className="p-section" aria-label="Lencana">
        <div className="card">
          <h2 className="card-title">Lencana <span className="count">{earned.filter((b) => b.earned).length} dari {earned.length}</span></h2>
          {([['Sudah diraih', earned.filter((b) => b.earned)], ['Berikutnya', earned.filter((b) => !b.earned).sort((a, b) => b.progress - a.progress)]] as const).map(([label, rows]) => rows.length > 0 && (
            <section key={label} className="medal-group" aria-label={label}>
              <h3 className="medal-head">{label}</h3>
              <ul className="medals">
                {rows.map((b) => (
                  <li key={b.id} className={b.earned ? 'earned' : b.progress > 0 ? 'locked' : 'locked idle'} title={b.desc}>
                    <Medal badge={b} fresh={fresh.includes(b.id)} />
                    <strong>{b.title}</strong>
                    <span className="muted small">{b.earned ? `${TIER_LABEL[tierOf(b.id)]}. ${b.desc}` : `${b.progress > 0 ? `${Math.round(b.progress * 100)}%. ` : ''}${b.desc}`}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </section>
      )}
      {sharing && <ShareDialog onClose={() => setSharing(false)} />}
      {recap && <RecapStory from={recapFrom} onClose={() => setRecap(false)} onShare={() => setSharing(true)} />}
      {year && <YearStory year={recapOf} onClose={() => setYear(false)} onShare={() => setSharing(true)} />}
      {day && <DayDetail date={day} onClose={() => setDay(null)} />}
    </section>
  );
}

/** Hari ini yang belum selesai tidak digambar, supaya garisnya tidak selalu berakhir turun. */
const settledDays = (days: DayScore[]) => {
  const last = days.at(-1);
  return last && last.done < last.due && days.length > 1 ? days.slice(0, -1) : days;
};

function Stat({ value, suffix = '', label, hint }: { value: number | null; suffix?: string; label: string; hint?: string }) {
  return (
    <div className="card stat" title={hint}>
      <strong className="stat-value num">{value === null ? '–' : <CountUp value={value} suffix={suffix} />}</strong>
      <span className="muted small">{label}</span>
    </div>
  );
}
