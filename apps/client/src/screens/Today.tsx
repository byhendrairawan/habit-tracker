import { type Habit, type Task, TIME_OF_DAY_ORDER, activeDayStreak, addDays, completionRate, countsOn, dayItems, dayScore, lastWeekStart, missedOnce, rateToDate, recapYear, reviewMonth, suggestTime, weekStart, weekday } from '@habit/core';
import { useMemo, useState } from 'react';
import { HolidayDialog, HolidayStrip, useHoliday } from '../components/HolidayDialog';
import { endHoliday, unfilledOn } from '../lib/checkin';
import { Menu } from '../components/Menu';
import { CheerStrip } from '../components/Buddies';
import { DatePick, DateStrip } from '../components/DateStrip';
import { DayNoteCard } from '../components/DayNote';
import { MetricRow } from '../components/Metrics';
import { TaskGroup } from '../components/Tasks';
import { ExactStrip, useExactOffer } from '../components/ExactAlarm';
import { HabitRow } from '../components/HabitRow';
import { RamadanStrip, useRamadan } from '../components/Ramadan';
import { TimeStrip } from '../components/TimeCard';
import { SalatStrip, useSalatOffer } from '../components/Salat';
import { RemindersOffLine } from '../components/ReminderOff';
import { ALL_IDEAS } from '../lib/ideas';
import { TEMPLATES } from '../lib/templates';
import { HabitTile } from '../components/Glyph';
import { Icon } from '../components/Icon';
import { ProgressRing } from '../components/ProgressRing';
import { TIME_LABEL, dayTitle, dayTitleShort, nextLine } from '../lib/format';
import { SHORT_SCREEN, useData, useMedia, useToday } from '../lib/hooks';
import { actions, setState, useStore } from '../lib/store';
import { QuoteCard } from '../components/QuoteCard';
import { InsightList } from '../components/Insights';
import { DEMO, loadDemo } from '../lib/demo';
import { lang } from '../lib/i18n';
import { CountUp } from '../components/Flame';
import { Sticker } from '../components/Sticker';
import { Garden } from '../components/Garden';
import { markRecapSeen, markYearSeen, monthLabel, recapRange, recapSeen, useReviewOffer, yearSeason, yearSeen } from '../lib/offers';
import { lazyPart } from '../lib/parts';
import { useSky } from '../lib/sky';
import { CatTile, useCategories } from '../components/Categories';
import { type Category, catKey, categoryOf } from '@habit/core';
import type { GroupBy, TodayView } from '../lib/store';
import { EmptyGarden } from '../components/EmptyGarden';

const MonthView = lazyPart(() => import('../components/MonthView').then((m) => m.MonthView));
const RecapStory = lazyPart(() => import('../components/Recap').then((m) => m.RecapStory));
const ReviewDialog = lazyPart(() => import('../components/Review').then((m) => m.ReviewDialog));
const Routine = lazyPart(() => import('../components/Routine').then((m) => m.Routine));
const RamadanDialog = lazyPart(() => import('../components/Ramadan').then((m) => m.RamadanDialog));
const SalatDialog = lazyPart(() => import('../components/Salat').then((m) => m.SalatDialog));
const ShareDialog = lazyPart(() => import('../components/ShareDialog').then((m) => m.ShareDialog));
const WeekView = lazyPart(() => import('../components/WeekView').then((m) => m.WeekView));
const YearStory = lazyPart(() => import('../components/YearRecap').then((m) => m.YearStory));

/** Baris yang boleh dilipat saat hari sempurna: bukan "hindari", bukan yang fleksibel dan belum diisi, dan bukan target total mingguan (masih bisa ditambah). */
const foldable = ({ habit: h, flexible }: DayItem) => !flexible && h.kind !== 'avoid' && h.frequency.kind !== 'weeklyTotal';

export function Today({ onAdd, onExplore, onEdit, onSearch, onTask }: { onAdd: () => void; onExplore: () => void; onEdit: (h: Habit) => void; onSearch: () => void; onTask: (t: Task | 'new') => void }) {
  const { habits, idx } = useData();
  const todayKey = useToday();
  const selected = useStore((s) => s.selectedDate);
  const groupBy = useStore((s) => s.settings.groupBy);
  const view = useStore((s) => s.settings.todayView);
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
  // Rekap minggu lalu ditawarkan Senin–Rabu, sekali per minggu, bila minggu itu punya jadwal.
  const recapFrom = lastWeekStart(todayKey);
  const [recapOpen, setRecapOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  // Diingat per minggu dan per tahun: aplikasi yang dibiarkan terbuka tetap menawarkan rekap berikutnya.
  const [recapDone, setRecapDone] = useState('');
  const recapHidden = useMemo(() => recapDone === recapFrom || recapSeen(recapFrom), [recapDone, recapFrom]);
  const offerRecap = useMemo(
    () => !recapHidden && [1, 2, 3].includes(weekday(todayKey)) && completionRate(habits.filter((h) => !h.archived), idx, recapFrom, addDays(recapFrom, 6)) !== null,
    [recapHidden, todayKey, habits, idx, recapFrom],
  );
  // Rekap tahun: 15 Desember sampai 10 Januari, sekali per tahun.
  const year = recapYear(todayKey);
  const [yearOpen, setYearOpen] = useState(false);
  const [yearDone, setYearDone] = useState(0);
  const yearHidden = useMemo(() => yearDone === year || yearSeen(year), [yearDone, year]);
  const hasYear = habits.some((h) => h.startDate <= `${year}-12-01` && (idx.get(h.id)?.size ?? 0) > 0);
  // Tinjauan bulanan: akhir bulan dan minggu pertama bulan berikutnya, bila bulan itu cukup terisi.
  const monthly = reviewMonth(todayKey);
  const review = useReviewOffer(monthly && habits.some((h) => h.startDate <= `${monthly}-15`) ? monthly : null);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [routine, setRoutine] = useState<{ title: string; habits: Habit[] } | null>(null);
  // Yang belum terisi kemarin: lupa mencentang lebih sering terjadi daripada benar-benar terlewat.
  const yesterday = addDays(todayKey, -1);
  const missed = useMemo(() => unfilledOn(yesterday).length, [yesterday, habits, idx]); // eslint-disable-line react-hooks/exhaustive-deps
  // Satu saran jam pengingat sekaligus, supaya tidak menjadi daftar tugas.
  const retime = useMemo(() => { for (const h of live) { const s = suggestTime(h, idx, todayKey); if (s) return { h, s }; } return null; }, [live, idx, todayKey]);
  const ratio = day.total ? day.done / day.total : 0;
  const isToday = selected === todayKey;
  // Di layar lebar, kartu kemajuan dan rekap duduk di kolom kanan supaya daftar mulai lebih atas.
  // HP yang dimiringkan juga memakai kolom kanan: tingginya hanya cukup untuk daftar.
  const short = useMedia(SHORT_SCREEN);
  const wide = useMedia('(min-width: 1100px)') || short;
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
  const next = todo(day.items.filter((i) => !i.flexible))[0];
  const list = groups(groupBy, day.items.filter((i) => !collapse || !foldable(i)), cats);
  // Rutinitas tetap lengkap walau yang selesai sedang dilipat.
  const full = new Map(groups(groupBy, day.items, cats).map((g) => [g.key, todo(g.items)]));
  const select = (d: string) => setState({ selectedDate: d }, false);

  const hero = view !== 'month' && (
    <section className="hero" data-sky={isToday ? sky : undefined} aria-label={isToday ? 'Ringkasan hari ini' : 'Ringkasan hari'}>
      <div className="hero-scene">
        {perfect && <span className="confetti" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ ['--i' as string]: i, ['--petal' as string]: day.items[i % day.items.length]!.habit.color }} />)}</span>}
        <div className="hero-head">
          <ProgressRing value={ratio} size={56} stroke={5} color="var(--ring)" track="var(--ring-bg)">
            {perfect ? <Icon name="check" size={26} strokeWidth={2.2} /> : <strong className="num">{day.total ? <CountUp value={Math.round(ratio * 100)} suffix="%" /> : '–'}</strong>}
          </ProgressRing>
          <div>
            {perfect
              ? <h2 className="hero-title">Hari sempurna</h2>
              : !day.total ? <h2 className="hero-title">{day.items.length ? 'Tidak ada yang wajib' : 'Tidak ada jadwal'}</h2>
              : <h2 className="hero-title"><span className="hero-num">{day.done}</span> dari <span className="hero-num">{day.total}</span> kebiasaan</h2>}
            <p className="hero-sub">{future ? 'Tanggal mendatang, belum bisa diisi.' : isToday && day.total && (week !== null || streak > 0) ? <><span title="Persentase kebiasaan selesai sejak Senin. Hari ini dihitung setelah dicentang.">{week === null ? '' : `${Math.round(week * 100)}% minggu ini${streak > 0 && !ceria ? ', ' : ''}`}</span>{streak > 0 && !ceria && <span title="Hari berturut-turut dengan minimal 75% kebiasaan selesai">{streak} hari beruntun</span>}</> : !day.total && day.items.some((i) => i.flexible) ? 'Yang fleksibel boleh diisi hari lain.' : !day.total && day.items.length ? 'Yang dilewati atau dihindari tidak dihitung.' : nextLine(next, day.total)}</p>
          </div>
        </div>
      </div>
      {ceria && isToday && streak > 0 && <Sticker value={String(streak)} tone="peach">hari beruntun</Sticker>}
    </section>
  );
  const viewRow = (
    <div className="view-row">
      <ViewBar view={view} />
      {isToday && !holiday && missed > 0 && <button className="btn small" onClick={() => { select(yesterday); actions.setSettings({ todayView: 'day' }); }}>Kemarin: {missed} belum diisi</button>}
    </div>
  );
  const remindersOff = view === 'day' && isToday && <RemindersOffLine />;
  // Yang perlu ditindak tetap di atas daftar. Rekap hanya bacaan: di layar lebar ada di kolom kanan, di HP lewat menu dan Progres.
  const action = holiday ? <HolidayStrip holiday={holiday} /> : isToday && exact.offer ? <ExactStrip {...exact} /> : isToday && monthly && review.offer ? (
      <div className="strip">
        <Icon name="note" size={18} />
        <span className="grow"><strong>Tinjauan {monthLabel(monthly)}</strong> tiga pertanyaan singkat</span>
        <button className="btn small" onClick={() => setReviewing(monthly)}>Tulis</button>
        <button className="icon-btn small" onClick={review.hide} aria-label="Sembunyikan tinjauan bulanan"><Icon name="close" size={16} /></button>
      </div>
    ) : isToday && salatOf ? <SalatStrip onOpen={() => setPerPrayer(salatOf)} onHide={hideSalat} /> : isToday && retime ? <TimeStrip habit={retime.h} s={retime.s} today={todayKey} /> : null;
  const fasting = isToday && ramadan && <RamadanStrip {...ramadan} onOpen={() => setRamadanOpen(true)} />;
  const recap = wide && !action && (isToday && hasYear && !yearHidden && yearSeason(todayKey) ? (
      <div className="strip">
        <Icon name="recap" size={18} />
        <span className="grow"><strong>Rekap {year}</strong> sudah bisa dilihat</span>
        <button className="btn small" onClick={() => setYearOpen(true)}>Lihat</button>
        <button className="icon-btn small" onClick={() => { markYearSeen(year); setYearDone(year); }} aria-label="Sembunyikan rekap tahun"><Icon name="close" size={16} /></button>
      </div>
    ) : offerRecap && (
      <div className="strip">
        <Icon name="book" size={18} />
        <span className="grow"><strong>Rekap minggu lalu</strong> {recapRange({ from: recapFrom, to: addDays(recapFrom, 6) })}</span>
        <button className="btn small" onClick={() => setRecapOpen(true)}>Lihat</button>
        <button className="icon-btn small" onClick={() => { markRecapSeen(recapFrom); setRecapDone(recapFrom); }} aria-label="Sembunyikan rekap"><Icon name="close" size={16} /></button>
      </div>
    ));

  if (habits.length === 0) {
    return (
      <section className="screen today">
        <header className="screen-head"><h1 className="title">{heading}</h1></header>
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
      <header className="screen-head">
        <h1 className="title">{view === 'month' ? monthLabel(selected.slice(0, 7)) : heading}</h1>
        <div className="head-actions tight">
          <DatePick selected={selected} onSelect={select} />
          <Menu label="Pilihan layar Hari Ini" items={[
            { label: 'Cari', icon: <Icon name="search" size={16} />, run: onSearch },
            holiday ? { label: 'Akhiri libur', icon: <Icon name="undo" size={16} />, run: () => endHoliday() } : { label: 'Mulai libur…', icon: <Icon name="holiday" size={16} />, run: () => setAskHoliday(true) },
            habits.some((h) => h.startDate <= addDays(recapFrom, 6)) && { label: 'Rekap minggu lalu', icon: <Icon name="book" size={16} />, run: () => setRecapOpen(true) },
            hasYear && { label: `Rekap ${year}`, icon: <Icon name="recap" size={16} />, run: () => setYearOpen(true) },
            view === 'day' && (groupBy === 'category' || habits.some((h) => !!h.category)) && { label: groupBy === 'category' ? 'Susun menurut waktu' : 'Susun menurut kategori', icon: <Icon name={groupBy === 'category' ? 'timer' : 'tag'} size={16} />, run: () => actions.setSettings({ groupBy: groupBy === 'category' ? 'time' : 'category' }) },
            { label: 'Bagikan progres', icon: <Icon name="share" size={16} />, run: () => setSharing(true) },
          ]} />
        </div>
      </header>
      <div className="today-grid">
        <div className="today-main">
          {view !== 'month' && <DateStrip selected={selected} todayKey={todayKey} ratioFor={ratioFor} onSelect={select} />}
          {selected !== todayKey && (
            <button className="back-today" onClick={() => select(todayKey)}>
              <Icon name="today" size={16} /> Kembali ke hari ini
            </button>
          )}
          {!wide && hero}
          {isToday && <CheerStrip />}
          {fasting}
          {action}
          {!short && viewRow}
          {view === 'week' && <WeekView habits={habits} selected={selected} todayKey={todayKey} onSelect={(d) => { select(d); actions.setSettings({ todayView: 'day' }); }} />}
          {view === 'month' && <MonthView habits={live} idx={idx} selected={selected} todayKey={todayKey} onMove={select} onSelect={(d) => { select(d); actions.setSettings({ todayView: 'day' }); }} />}
          {view === 'day' && <>
          {!short && remindersOff}
          {day.items.length === 0 && <p className="muted center pad">Tidak ada kebiasaan terjadwal pada tanggal ini.</p>}
          {collapse && (
            <button className="done-fold" onClick={() => setShowDone(true)}>
              <Icon name="check" size={16} /> {day.items.filter(foldable).length} kebiasaan sudah beres, tampilkan
            </button>
          )}
          {perfect && showDone && (
            <button className="done-fold" onClick={() => setShowDone(false)}>Sembunyikan yang selesai</button>
          )}
          {list.filter((g) => g.items.length).map((g) => {
            const routineOf = full.get(g.key) ?? [];
            return (
            <div className="group" key={g.key} style={g.cat ? { ['--cat' as string]: g.cat.color } : undefined}>
              <h3 className={`group-title${g.cat ? ' by-cat' : ''}`}>
                {g.cat && <CatTile cat={g.cat} size={24} />} {g.label}
                {isToday && routineOf.length >= 2 && (
                  <button className="link-btn" onClick={() => setRoutine({ title: g.key === 'anytime' ? 'Rutinitas' : `Rutinitas ${g.label.toLowerCase()}`, habits: routineOf })} aria-label={`Mulai rutinitas ${g.label.toLowerCase()}`}>
                    <Icon name="play" size={14} /> Mulai
                  </button>
                )}
                {g.items.some((i) => i.habit.kind !== 'avoid') && (() => {
                  const done = g.items.filter((i) => i.done && i.habit.kind !== 'avoid').length;
                  const total = g.items.filter((i) => !i.skipped && !i.flexible && i.habit.kind !== 'avoid').length;
                  return total > 0 && (
                    <span className="group-count" aria-label={`${done} dari ${total} selesai`}>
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
            </div>
            );
          })}
          </>}
          {view !== 'month' && <TaskGroup date={selected} onEdit={onTask} />}
          {view !== 'month' && !future && <MetricRow date={selected} />}
          {view !== 'month' && !future && <DayNoteCard date={selected} />}
          {isToday && view === 'day' && (
            <div className="card garden-card">
              <h2 className="card-title">Kebun</h2>
              <Garden />
            </div>
          )}
        </div>
        <aside className="today-side">
          {wide && hero}
          {short && viewRow}
          {short && remindersOff}
          {recap}
          {!wide && quotes && <QuoteCard />}
          {/* Di HP cukup di Progres, supaya layar ini tidak terlalu panjang. */}
          {!narrow && !short && (
            <div className="card">
              <h2 className="card-title">Catatan minggu ini</h2>
              <InsightList />
            </div>
          )}
          {wide && quotes && <QuoteCard />}
          <p className="muted small kbd-hint desktop-only"><kbd>←</kbd> <kbd>→</kbd> geser tanggal, <kbd>?</kbd> semua pintasan</p>
        </aside>
      </div>
      {ramadanOpen && <RamadanDialog onClose={() => setRamadanOpen(false)} />}
      {perPrayer && <SalatDialog habit={perPrayer} onClose={() => { setPerPrayer(null); hideSalat(); }} />}
      {askHoliday && <HolidayDialog onClose={() => setAskHoliday(false)} />}
      {reviewing && <ReviewDialog month={reviewing} onClose={() => setReviewing(null)} />}
      {recapOpen && <RecapStory from={recapFrom} onClose={() => { setRecapOpen(false); setRecapDone(recapFrom); }} onShare={() => setSharing(true)} />}
      {routine && <Routine {...routine} onClose={() => setRoutine(null)} />}
      {yearOpen && <YearStory year={year} onClose={() => { setYearOpen(false); setYearDone(year); }} onShare={() => setSharing(true)} />}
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

/** Hari, minggu, atau bulan. Susunan menurut waktu atau kategori ada di menu layar. */
function ViewBar({ view }: { view: TodayView }) {
  return (
    <div className="segmented small view-bar" role="group" aria-label="Tampilan">
      {([['day', 'Hari'], ['week', lang === 'en' ? 'Week' : 'Minggu'], ['month', 'Bulan']] as [TodayView, string][]).map(([v, l]) => (
        <button key={v} className={view === v ? 'on' : ''} aria-pressed={view === v} onClick={() => actions.setSettings({ todayView: v })}>{l}</button>
      ))}
    </div>
  );
}
