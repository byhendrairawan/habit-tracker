import { type Habit, type Task, TIME_OF_DAY_ORDER, activeDayStreak, addDays, bestActiveDayStreak, completionRate, countsOn, dayItems, dayScore, isAvoid, lastWeekStart, missedOnce, monthStart, rateToDate, recapYear, suggestTime, weekStart, weekday } from '@habit/core';
import { Children, type ReactNode, useMemo, useRef, useState } from 'react';
import { HolidayDialog, HolidayStrip, useHoliday } from '../components/HolidayDialog';
import { endHoliday } from '../lib/checkin';
import { Menu } from '../components/Menu';
import { CheerStrip } from '../components/Buddies';
import { DateStrip, useDatePick } from '../components/DateStrip';
import { DateTitle, Head } from '../components/Head';
import { HijriLine } from '../components/HijriLine';
import { HabitDetail } from '../components/HabitDetail';
import { MiniMonth } from '../components/MiniMonth';
import { CardHead, Ring, TIME_ICON } from '../components/Ring';
import { Squares, useFill } from '../components/Squares';
import { DayNoteCard } from '../components/DayNote';
import { MetricRow } from '../components/Metrics';
import { TaskGroup } from '../components/Tasks';
import { ExactStrip, useExactOffer } from '../components/ExactAlarm';
import { HabitRow } from '../components/HabitRow';
import { RamadanStrip, useRamadan } from '../components/Ramadan';
import { TimeStrip } from '../components/TimeCard';
import { SalatStrip, useSalatOffer } from '../components/Salat';
import { ALL_IDEAS } from '../lib/ideas';
import { TEMPLATES } from '../lib/templates';
import { Glyph, HabitTile } from '../components/Glyph';
import { Icon } from '../components/Icon';
import { DAY_SHORT, TIME_LABEL, dayTitle, dayTitleShort, nextLine, pct } from '../lib/format';
import { SHORT_SCREEN, SIDE_PANE, useData, useMedia, useToday } from '../lib/hooks';
import { useSlide, useSwipe } from '../lib/motion';
import { Shell, useShell } from '../lib/shell';
import { actions, setState, useStore } from '../lib/store';
import { QuoteCard } from '../components/QuoteCard';
import { InsightList } from '../components/Insights';
import { DEMO, loadDemo } from '../lib/demo';
import { CountUp } from '../components/Flame';
import { Sticker } from '../components/Sticker';
import { Garden } from '../components/Garden';
import { lazyPart } from '../lib/parts';
import { useSky } from '../lib/sky';
import { CatTile, useCategories } from '../components/Categories';
import { type Category, catKey, categoryOf } from '@habit/core';
import type { GroupBy } from '../lib/store';
import { EmptyGarden } from '../components/EmptyGarden';

const RecapStory = lazyPart(() => import('../components/Recap').then((m) => m.RecapStory));
const Routine = lazyPart(() => import('../components/Routine').then((m) => m.Routine));
const RamadanDialog = lazyPart(() => import('../components/Ramadan').then((m) => m.RamadanDialog));
const SalatDialog = lazyPart(() => import('../components/Salat').then((m) => m.SalatDialog));
const ShareDialog = lazyPart(() => import('../components/ShareDialog').then((m) => m.ShareDialog));
const WeekView = lazyPart(() => import('../components/WeekView').then((m) => m.WeekView));
const YearStory = lazyPart(() => import('../components/YearRecap').then((m) => m.YearStory));

/** Baris yang boleh dilipat saat hari sempurna: bukan "hindari", bukan yang fleksibel dan belum diisi, dan bukan target total mingguan (masih bisa ditambah). */
const foldable = ({ habit: h, flexible }: DayItem) => !flexible && h.kind !== 'avoid' && h.frequency.kind !== 'weeklyTotal';

export function Today({ onAdd, onExplore, onEdit, onTask }: { onAdd: () => void; onExplore: () => void; onEdit: (h: Habit) => void; onTask: (t: Task | 'new') => void }) {
  const { habits, idx } = useData();
  const todayKey = useToday();
  const selected = useStore((s) => s.selectedDate);
  const groupBy = useStore((s) => s.settings.groupBy);
  const shell = useShell();
  // Tampilan bulan pindah ke layar Bulan; pilihan lama yang tersimpan dibaca sebagai harian.
  const view = useStore((s) => s.settings.todayView) === 'week' ? 'week' : 'day';
  const quotes = useStore((s) => s.settings.quotes);
  const ceria = useStore((s) => s.settings.look) === 'ceria';
  const cats = useCategories();
  const holiday = useHoliday();
  const exact = useExactOffer();
  const [salatOf, hideSalat] = useSalatOffer();
  const [perPrayer, setPerPrayer] = useState<Habit | null>(null);
  const ramadan = useRamadan(habits.some((h) => !h.archived && (h.salat || h.role === 'qadha' || /salat|sholat|shalat|puasa|mengaji|quran|zikir|prayer|dhikr/i.test(h.name))));
  const [ramadanOpen, setRamadanOpen] = useState(false);
  const [askHoliday, setAskHoliday] = useState(false);
  const live = useMemo(() => habits.filter((h) => !h.archived), [habits]);
  const day = useMemo(() => dayItems(habits, idx, selected), [habits, idx, selected]);
  const streak = useMemo(() => activeDayStreak(habits, idx, todayKey), [habits, idx, todayKey]);
  const week = useMemo(() => rateToDate(live, idx, weekStart(todayKey), todayKey), [live, idx, todayKey]);
  const [showDone, setShowDone] = useState(false);
  const sky = useSky();
  const recapFrom = lastWeekStart(todayKey);
  const [recapOpen, setRecapOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const year = recapYear(todayKey);
  const [yearOpen, setYearOpen] = useState(false);
  const hasYear = habits.some((h) => h.startDate <= `${year}-12-01` && (idx.get(h.id)?.size ?? 0) > 0);
  const [routine, setRoutine] = useState<{ title: string; habits: Habit[] } | null>(null);
  const yesterday = addDays(todayKey, -1);
  // Satu saran jam pengingat sekaligus, supaya tidak menjadi daftar tugas.
  const retime = useMemo(() => { for (const h of live) { const s = suggestTime(h, idx, todayKey); if (s) return { h, s }; } return null; }, [live, idx, todayKey]);
  const ratio = day.total ? day.done / day.total : 0;
  const isToday = selected === todayKey;
  // Layar lebar: kalender dan rincian di kolom kanan. HP yang dimiringkan memakai kolom itu untuk ringkasan,
  // karena tingginya hanya cukup untuk daftar.
  const short = useMedia(SHORT_SCREEN);
  const pane = useMedia(SIDE_PANE) && !short;
  const narrow = useMedia('(max-width: 759px)');
  // Judul tanggal disingkat bila bentuk panjangnya akan pecah menjadi dua baris.
  const small = useMedia('(max-width: 379px)');
  const phone = useMedia('(max-width: 430px)');
  const largeText = useStore((s) => s.settings.textSize) === 'l';
  const heading = small || (phone && largeText) ? dayTitleShort(selected) : dayTitle(selected);
  const future = selected > todayKey;
  const perfect = !future && day.total > 0 && day.done >= day.total;
  const collapse = perfect && !showDone;
  const ratioFor = (d: string) => {
    const s = dayScore(habits, idx, d);
    return s.due ? s.done / s.due : null;
  };
  // Baru terlewat sekali: ditandai di barisnya, supaya tidak jadi dua kali.
  const slipped = useMemo(() => new Set(isToday ? day.items.filter((i) => missedOnce(i.habit, idx, todayKey)).map((i) => i.habit.id) : []), [isToday, day, idx, todayKey]);
  // Urutan yang sama dengan di layar (Pagi, Siang, Malam, Kapan saja, atau per kategori), bukan urutan simpan.
  const next = todo(groups(groupBy, day.items.filter((i) => !i.flexible), cats).flatMap((g) => g.items))[0];
  const list = groups(groupBy, day.items.filter((i) => !collapse || !foldable(i)), cats);
  // Rutinitas tetap lengkap walau yang selesai sedang dilipat.
  const full = new Map(groups(groupBy, day.items, cats).map((g) => [g.key, todo(g.items)]));
  const select = (d: string) => setState({ selectedDate: d }, false);

  const title = perfect ? 'Hari sempurna' : !day.total ? (day.items.length ? 'Tidak ada yang wajib' : 'Tidak ada jadwal') : null;
  const sub = future ? 'Tanggal mendatang, belum bisa diisi.' : isToday && day.total && !pane && (week !== null || streak > 0) ? <><span title="Persentase kebiasaan selesai sejak Senin. Hari ini dihitung setelah dicentang.">{week === null ? '' : `${Math.round(week * 100)}% minggu ini${streak > 0 && !ceria ? ', ' : ''}`}</span>{streak > 0 && !ceria && <span title="Hari berturut-turut dengan minimal 75% kebiasaan selesai">{streak} hari beruntun</span>}</> : !day.total && day.items.some((i) => i.flexible) ? 'Yang fleksibel boleh diisi hari lain.' : !day.total && day.items.length ? 'Yang dilewati atau dihindari tidak dihitung.' : nextLine(next, day.total);
  const date = useDatePick(selected, select);
  const menu = (
    <Menu label="Pilihan layar Hari Ini" items={[
      { label: 'Cari', icon: <Icon name="search" size={16} />, run: shell.openSearch },
      { label: 'Pilih tanggal…', icon: <Icon name="today" size={16} />, run: date.open },
      { label: view === 'week' ? 'Lihat harian' : 'Lihat seminggu', icon: <Icon name={view === 'week' ? 'today' : 'calendar'} size={16} />, run: () => setView(view === 'week' ? 'day' : 'week') },
      view === 'day' && (groupBy === 'category' || habits.some((h) => !!h.category)) && { label: groupBy === 'category' ? 'Susun menurut waktu' : 'Susun menurut kategori', icon: <Icon name={groupBy === 'category' ? 'timer' : 'tag'} size={16} />, run: () => actions.setSettings({ groupBy: groupBy === 'category' ? 'time' : 'category' }) },
      holiday ? { label: 'Akhiri libur', icon: <Icon name="undo" size={16} />, run: () => endHoliday() } : { label: 'Mulai libur…', icon: <Icon name="holiday" size={16} />, run: () => setAskHoliday(true) },
      habits.some((h) => h.startDate <= addDays(recapFrom, 6)) && { label: 'Rekap minggu lalu', icon: <Icon name="book" size={16} />, run: () => setRecapOpen(true) },
      hasYear && { label: `Rekap ${year}`, icon: <Icon name="recap" size={16} />, run: () => setYearOpen(true) },
      { label: 'Bagikan progres', icon: <Icon name="share" size={16} />, run: () => setSharing(true) },
    ]} />
  );
  const hero = (
    <section className={`hero${narrow ? ' tools' : ''}`} aria-label={isToday ? 'Ringkasan hari ini' : 'Ringkasan hari'}>
      <div className="hero-scene">
        {perfect && <span className="confetti" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ ['--i' as string]: i, ['--petal' as string]: day.items[i % day.items.length]!.habit.color }} />)}</span>}
        <div className="hero-head">
          <Ring value={ratio} size={pane ? 52 : 60} color="var(--primary)" className="ink">
            {perfect ? <Icon name="check" size={26} strokeWidth={2.2} /> : <strong className="num">{day.total ? <CountUp value={Math.round(ratio * 100)} suffix="%" /> : '–'}</strong>}
          </Ring>
          <div>
            <h2 className="hero-title">{title ?? <><span className="hero-num">{day.done}</span> dari <span className="hero-num">{day.total}</span> kebiasaan</>}</h2>
            <p className="hero-sub">{sub}</p>
          </div>
        </div>
      </div>
      {narrow && <div className="hero-tools">{menu}</div>}
      {ceria && !pane && isToday && streak > 0 && <Sticker value={String(streak)} tone="peach">hari beruntun</Sticker>}
    </section>
  );
  // Yang menyangkut daftar hari ini tetap di atasnya; yang bisa menunggu ada di lonceng "Perlu perhatian".
  const action = holiday ? <HolidayStrip holiday={holiday} /> : isToday && exact.offer ? <ExactStrip {...exact} /> : isToday && salatOf ? <SalatStrip onOpen={() => setPerPrayer(salatOf)} onHide={hideSalat} /> : isToday && retime ? <TimeStrip habit={retime.h} s={retime.s} today={todayKey} /> : null;
  const fasting = isToday && ramadan && <RamadanStrip {...ramadan} onOpen={() => setRamadanOpen(true)} />;
  const chosen = live.find((h) => h.id === shell.picked) ?? next ?? day.items[0]?.habit ?? live[0];
  const setView = (v: 'day' | 'week') => actions.setSettings({ todayView: v });

  if (habits.length === 0) {
    return (
      <section className="screen today">
        <Head title={<DateTitle text={heading} />} />
        <div className="empty card">
          <EmptyGarden />
          <h2>Mulai dari satu kebiasaan kecil</h2>
          <p>Pilih satu templat, atau buat sendiri.</p>
          <div className="templates center">
            {TEMPLATES.map((t) => (
              <button key={t.name} className="chip big" onClick={() => actions.addHabit({ ...t, startDate: todayKey })}><HabitTile icon={t.icon} color={t.color} size="sm" /> {t.name}</button>
            ))}
          </div>
          <div className="btn-row center-row">
            <button className="btn primary" onClick={onAdd}><Icon name="plus" size={18} /> Buat kebiasaan sendiri</button>
            <button className="btn ghost" onClick={() => onExplore()}>Jelajahi {ALL_IDEAS.length} kebiasaan</button>
            {DEMO && <button className="btn ghost" onClick={loadDemo}>Isi data contoh</button>}
          </div>
        </div>
        <TaskGroup date={selected} onEdit={onTask} />
        {selected <= todayKey && <DayNoteCard date={selected} />}
      </section>
    );
  }

  return (
    <section className="screen today">
      <Head title={<DateTitle text={heading} />} nav={<>
        <button className="icon-btn" onClick={() => select(addDays(selected, view === 'week' ? -7 : -1))} aria-label={view === 'week' ? 'Ke minggu sebelumnya' : 'Hari sebelumnya'}><Icon name="left" size={21} /></button>
        <button className="icon-btn" onClick={() => select(addDays(selected, view === 'week' ? 7 : 1))} aria-label={view === 'week' ? 'Ke minggu berikutnya' : 'Hari berikutnya'}><Icon name="right" size={21} /></button>
      </>}>
        <span className="date-pick">{date.input}</span>
        {!narrow && menu}
      </Head>
      <Shell.Provider value={pane ? { ...shell, picked: chosen?.id ?? null } : shell}>
      <div className={`cols${short ? ' short' : ''}`}>
        <div className="col today-main">
          <HijriLine date={selected} isToday={isToday} />
          {!pane && <DateStrip selected={selected} todayKey={todayKey} ratioFor={ratioFor} onSelect={select} />}
          {selected !== todayKey && (
            <button className="back-today" onClick={() => select(todayKey)}>
              <Icon name="today" size={16} /> Kembali ke hari ini
            </button>
          )}
          {pane ? <div className="glance">{hero}<Glance habits={live} todayKey={todayKey} streak={streak} week={week} /></div> : !short && hero}
          {isToday && <CheerStrip />}
          {fasting}
          {action}
          {view === 'week' && <WeekView habits={habits} selected={selected} todayKey={todayKey} onSelect={(d) => { select(d); setView('day'); }} />}
          {view === 'day' && <>
          {day.items.length === 0 && <p className="muted center pad">Tidak ada kebiasaan terjadwal pada tanggal ini.</p>}
          {collapse && (
            <button className="done-fold" onClick={() => setShowDone(true)}>
              <Icon name="check" size={16} /> {day.items.filter(foldable).length} kebiasaan sudah beres, tampilkan
            </button>
          )}
          {perfect && showDone && (
            <button className="done-fold" onClick={() => setShowDone(false)}>Sembunyikan yang selesai</button>
          )}
          <DaySlide day={selected} onMove={(d) => select(addDays(selected, d))}>
          {list.filter((g) => g.items.length).map((g) => {
            const routineOf = full.get(g.key) ?? [];
            return (
            <section className={`group pn${g.cat ? ' cat' : ''}`} data-time={g.key} key={g.key} aria-label={g.label} style={g.cat ? { ['--cat' as string]: g.cat.color } : undefined}>
              <h3 className={`group-title${g.cat ? ' by-cat' : ''}`}>
                {g.cat ? <CatTile cat={g.cat} size={36} /> : <span className="tl"><Glyph name={TIME_ICON[g.key] ?? 'tag'} size={20} strokeWidth={1.7} /></span>} <span className="n">{g.label}</span>
                {isToday && routineOf.length >= 2 && (
                  <button className="link-btn" onClick={() => setRoutine({ title: g.key === 'anytime' ? 'Rutinitas' : `Rutinitas ${g.label.toLowerCase()}`, habits: routineOf })} aria-label={`Mulai rutinitas ${g.label.toLowerCase()}`}>
                    <Icon name="play" size={14} /> <span>Mulai</span>
                  </button>
                )}
                {g.items.some((i) => i.habit.kind !== 'avoid') && (() => {
                  const done = g.items.filter((i) => i.done && i.habit.kind !== 'avoid').length;
                  const total = g.items.filter((i) => !i.skipped && !i.flexible && i.habit.kind !== 'avoid').length;
                  return total > 0 && (
                    <span className="group-count" data-full={done === total || undefined} aria-label={`${done} dari ${total} selesai`}>
                      {g.cat && <i className="mini-bar" aria-hidden="true"><b style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></i>}
                      {done}/{total}
                    </span>
                  );
                })()}
              </h3>
              <ul className="habit-list">
                {g.items.map((i) => (
                  <HabitRow key={i.habit.id} habit={i.habit} value={i.value} done={i.done} mini={i.mini} skipped={i.skipped} flexible={i.flexible} missed={!slipped.has(i.habit.id) ? undefined : countsOn(i.habit, idx, yesterday) ? 'Terlewat kemarin' : 'Terlewat jadwal lalu'} date={selected} locked={future} onEdit={onEdit} />
                ))}
              </ul>
            </section>
            );
          })}
          </DaySlide>
          </>}
          <TaskGroup date={selected} onEdit={onTask} />
          {pane && view === 'day' && <Track habits={live} todayKey={todayKey} />}
          <div className="extras">
            {!future && <MetricRow date={selected} />}
            {!future && <DayNoteCard date={selected} />}
            {/* Di HP cukup di Progres, supaya layar ini tidak terlalu panjang. */}
            {!narrow && !short && (
              <div className="card">
                <h2 className="card-title">Catatan minggu ini</h2>
                <InsightList />
              </div>
            )}
            {isToday && view === 'day' && (
              <div className="card garden-card">
                <h2 className="card-title">Kebun</h2>
                <Garden />
              </div>
            )}
            {quotes && <QuoteCard />}
          </div>
        </div>
        {short && <aside className="today-side">{hero}</aside>}
        {pane && (
          <aside className="col side" aria-label="Kalender dan rincian">
            <MiniMonth habits={live} selected={selected} todayKey={todayKey} onSelect={select} />
            {chosen && <HabitDetail habit={chosen} date={selected} />}
          </aside>
        )}
      </div>
      </Shell.Provider>
      {ramadanOpen && <RamadanDialog onClose={() => setRamadanOpen(false)} />}
      {perPrayer && <SalatDialog habit={perPrayer} onClose={() => { setPerPrayer(null); hideSalat(); }} />}
      {askHoliday && <HolidayDialog onClose={() => setAskHoliday(false)} />}
      {recapOpen && <RecapStory from={recapFrom} onClose={() => setRecapOpen(false)} onShare={() => setSharing(true)} />}
      {routine && <Routine {...routine} onClose={() => setRoutine(null)} />}
      {yearOpen && <YearStory year={year} onClose={() => setYearOpen(false)} onShare={() => setSharing(true)} />}
      {sharing && <ShareDialog onClose={() => setSharing(false)} />}
    </section>
  );
}

type DayItem = ReturnType<typeof dayItems>['items'][number];

/** Yang masih bisa dikerjakan hari ini, untuk mode rutinitas. */
const todo = (items: DayItem[]) => items.filter((i) => !i.done && !i.skipped && i.habit.kind !== 'avoid').map((i) => i.habit);

/** Kelompokkan baris Hari Ini menurut waktu (pagi/siang/malam) atau kategori. */
function groups(by: GroupBy, items: DayItem[], cats: Category[]): { key: string; label: string; cat: Category | null; items: DayItem[] }[] {
  if (by === 'category') {
    const map = new Map<string, { key: string; label: string; cat: Category | null; order: number; items: DayItem[] }>();
    for (const i of items) {
      const c = categoryOf(i.habit.category, cats);
      const key = c ? catKey(c.name) : '';
      if (!map.has(key)) map.set(key, { key: key || 'none', label: c?.name ?? 'Tanpa kategori', cat: c, order: c ? c.sortOrder : 1e9, items: [] });
      map.get(key)!.items.push(i);
    }
    return [...map.values()].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));
  }
  return TIME_OF_DAY_ORDER.map((t) => ({ key: t, label: TIME_LABEL[t], cat: null as Category | null, items: items.filter((i) => i.habit.timeOfDay === t) })).filter((g) => g.items.length);
}

/** Daftar satu hari: digeser ke samping di HP untuk pindah hari, dan masuk dari arah perpindahannya. */
function DaySlide({ day, onMove, children }: { day: string; onMove: (dir: -1 | 1) => void; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useSlide<HTMLDivElement>(day);
  useSwipe(outer, onMove);
  return <div className="day-slide" ref={outer}><div className="panels" ref={inner} style={{ ['--pn' as string]: Math.min(3, Children.toArray(children).length) }}>{children}</div></div>;
}

/** Tiga angka di samping ringkasan hari ini, masing-masing dengan pembandingnya. */
function Glance({ habits, todayKey, streak, week }: { habits: Habit[]; todayKey: string; streak: number; week: number | null }) {
  const { idx } = useData();
  const d = useMemo(() => {
    const m0 = monthStart(todayKey);
    const before = addDays(weekStart(todayKey), -7);
    let perfect = 0, days = 0;
    for (let k = m0; k <= todayKey; k = addDays(k, 1)) {
      const s = dayScore(habits, idx, k);
      if (!s.due) continue;
      if (k < todayKey || s.done >= s.due) days++;
      if (s.done >= s.due) perfect++;
    }
    return { lastWeek: completionRate(habits, idx, before, addDays(before, 6)), best: bestActiveDayStreak(habits, idx, todayKey), perfect, days };
  }, [habits, idx, todayKey]);
  return (
    <>
      <Tile value={week ?? 0} color="#d3a63a" text={pct(week)} label="Minggu ini" sub={d.lastWeek === null ? 'Sejak Senin' : `Minggu lalu ${pct(d.lastWeek)}`} />
      <Tile value={d.best ? streak / d.best : 0} color="#d8897d" text={String(streak)} label="Hari beruntun" sub={`Terpanjang ${d.best} hari`} />
      <Tile value={d.days ? d.perfect / d.days : 0} color="#6a9fb6" text={String(d.perfect)} label="Hari sempurna" sub={`Dari ${d.days} hari bulan ini`} />
    </>
  );
}

const Tile = ({ value, color, text, label, sub }: { value: number; color: string; text: string; label: string; sub: string }) => (
  <div className="card gl"><Ring value={value} size={52} color={color} className="ink"><strong className="num">{text}</strong></Ring><span><strong>{label}</strong><span className="muted small">{sub}</span></span></div>
);

/** Dua minggu terakhir tiap kebiasaan, bisa diisi langsung dari kotaknya. */
function Track({ habits, todayKey }: { habits: Habit[]; todayKey: string }) {
  const { idx } = useData();
  const { openHabit, go } = useShell();
  const { pick, dialog } = useFill();
  const from = addDays(todayKey, -13);
  const days = Array.from({ length: 14 }, (_, i) => addDays(from, i));
  return (
    <section className="card track" aria-label="14 hari terakhir">
      <CardHead icon="habits" title="14 hari terakhir" sub="Klik kotak untuk mengisi hari itu" right={<button className="link" onClick={() => go('month')}>Lihat sebulan</button>} />
      <div className="tk head" aria-hidden="true"><span />{days.map((d) => <span key={d} className={`md num${d === todayKey ? ' now' : ''}`}>{DAY_SHORT[weekday(d)]}<b>{Number(d.slice(8))}</b></span>)}<span className="sv">30 hari</span></div>
      {habits.map((h) => (
        <div className="tk" key={h.id} style={{ ['--habit' as string]: isAvoid(h) ? 'var(--primary)' : h.color }}>
          <button className="mn" onClick={() => openHabit(h.id)}><Glyph name={h.icon} size={19} strokeWidth={1.7} /><span>{h.name}</span></button>
          <Squares habit={h} idx={idx} from={from} to={todayKey} today={todayKey} onPick={pick} />
          <span className="sv num">{pct(rateToDate([h], idx, addDays(todayKey, -29), todayKey))}</span>
        </div>
      ))}
      {dialog}
    </section>
  );
}
