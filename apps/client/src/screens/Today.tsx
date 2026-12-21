import { type Habit, TIME_OF_DAY_ORDER, activeDayStreak, addDays, completionRate, dayItems, dayScore, lastWeekStart, weekStart, weekday, weeklyRecap } from '@habit/core';
import { useMemo, useState } from 'react';
import { DateStrip } from '../components/DateStrip';
import { HabitRow } from '../components/HabitRow';
import { TEMPLATES } from '../components/HabitForm';
import { Glyph, HabitTile } from '../components/Glyph';
import { Icon } from '../components/Icon';
import { ProgressRing } from '../components/ProgressRing';
import { TIME_ICON, TIME_LABEL, greeting, longDate, motivation } from '../lib/format';
import { useData, useToday } from '../lib/hooks';
import { actions, setState, useStore } from '../lib/store';
import { InsightList } from '../components/Insights';
import { DEMO, loadDemo } from '../lib/demo';
import { CountUp, Flame } from '../components/Flame';
import { Garden } from '../components/Garden';
import { RecapStory, markRecapSeen, recapRange, recapSeen } from '../components/Recap';
import { ShareDialog } from '../components/ShareDialog';
import { SkyArt } from '../components/Sky';
import { useSky } from '../lib/sky';
import { CatTile, useCategories } from '../components/Categories';
import { type Category, catKey, categoryOf } from '@habit/core';
import type { GroupBy } from '../lib/store';
import { EmptyGarden } from '../components/Onboarding';

/** Baris yang boleh dilipat saat hari sempurna: bukan "hindari" dan bukan target total mingguan (masih bisa ditambah). */
const foldable = (h: Habit) => h.kind !== 'avoid' && h.frequency.kind !== 'weeklyTotal';

export function Today({ onAdd, onEdit }: { onAdd: () => void; onEdit: (h: Habit) => void }) {
  const { habits, idx } = useData();
  const todayKey = useToday();
  const selected = useStore((s) => s.selectedDate);
  const name = useStore((s) => s.settings.name);
  const groupBy = useStore((s) => s.settings.groupBy);
  const cats = useCategories();
  const day = useMemo(() => dayItems(habits, idx, selected), [habits, idx, selected]);
  const streak = useMemo(() => activeDayStreak(habits, idx, todayKey), [habits, idx, todayKey]);
  const week = useMemo(() => completionRate(habits.filter((h) => !h.archived), idx, weekStart(todayKey), todayKey), [habits, idx, todayKey]);
  const [showDone, setShowDone] = useState(false);
  const sky = useSky();
  // Rekap minggu lalu ditawarkan Senin–Rabu, sekali per minggu, bila minggu itu punya jadwal.
  const recapFrom = lastWeekStart(todayKey);
  const [recapOpen, setRecapOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [recapHidden, setRecapHidden] = useState(() => recapSeen(recapFrom));
  const offerRecap = useMemo(
    () => !recapHidden && [1, 2, 3].includes(weekday(todayKey)) && habits.length > 0 && weeklyRecap(habits, idx, recapFrom).rate !== null,
    [recapHidden, todayKey, habits, idx, recapFrom],
  );
  const ratio = day.total ? day.done / day.total : 0;
  const future = selected > todayKey;
  const perfect = !future && day.total > 0 && day.done >= day.total;
  const collapse = perfect && !showDone;
  const ratioFor = (d: string) => {
    const s = dayScore(habits, idx, d);
    return s.due ? s.done / s.due : null;
  };
  const select = (d: string) => setState({ selectedDate: d }, false);

  if (habits.length === 0) {
    return (
      <section className="screen today">
        <Header name={name} selected={selected} todayKey={todayKey} />
        <div className="empty card">
          <EmptyGarden />
          <h2>Mulai dari satu kebiasaan kecil</h2>
          <p>Pilih templat di bawah atau buat sendiri. Datamu tersimpan di perangkat ini dan bisa disinkronkan ke HP serta komputer.</p>
          <div className="templates center">
            {TEMPLATES.map((t) => (
              <button key={t.name} className="chip big" onClick={() => actions.addHabit({ ...t, startDate: todayKey })}><HabitTile icon={t.icon} color={t.color} size="sm" /> {t.name}</button>
            ))}
          </div>
          <div className="btn-row center-row">
            <button className="btn primary" onClick={onAdd}><Icon name="plus" size={18} /> Buat kebiasaan sendiri</button>
            {DEMO && <button className="btn ghost" onClick={loadDemo}><Icon name="spark" size={18} /> Isi data contoh</button>}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="screen today">
      <Header name={name} selected={selected} todayKey={todayKey} />
      <div className="today-grid">
        <div className="today-main">
          <DateStrip selected={selected} todayKey={todayKey} ratioFor={ratioFor} onSelect={select} />
          {selected !== todayKey && (
            <button className="back-today" onClick={() => select(todayKey)}>
              <Icon name="today" size={16} /> Kembali ke hari ini
            </button>
          )}
          <section className={`hero${perfect ? ' perfect' : ''}`} data-sky={selected === todayKey ? sky : undefined} aria-label="Ringkasan hari ini">
            {selected === todayKey && <SkyArt sky={sky} />}
            {perfect && <span className="confetti" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ ['--i' as string]: i }} />)}</span>}
            <ProgressRing value={ratio} size={104} stroke={9} track="rgb(255 255 255 / 0.12)" gradient={['#f0c987', '#7fd8a8']}>
              <span><strong className="num"><CountUp value={Math.round(ratio * 100)} suffix="%" /></strong><small>selesai</small></span>
            </ProgressRing>
            <div>
              {perfect
                ? <h2 className="hero-title">Hari sempurna</h2>
                : <h2 className="hero-title"><span className="hero-num">{day.done}</span> dari <span className="hero-num">{day.total}</span> kebiasaan</h2>}
              <p className="hero-sub">{future ? 'Tanggal mendatang: hanya pratinjau.' : motivation(ratio, day.total)}</p>
            </div>
            <div className="hero-stats">
              <div title="Hari berturut-turut dengan minimal 75% kebiasaan selesai"><b><Flame n={streak} size={20} /> {streak}</b><span>hari aktif beruntun</span></div>
              <div><b>{Math.max(0, day.total - day.done)}</b><span>tersisa</span></div>
              <div title="Persentase kebiasaan selesai sejak Senin"><b>{week == null ? '–' : `${Math.round(week * 100)}%`}</b><span>minggu ini</span></div>
            </div>
          </section>
          {offerRecap && (
            <div className="recap-offer">
              <span className="recap-ic" aria-hidden="true"><Icon name="book" size={20} /></span>
              <span className="grow"><strong>Rekap minggu lalu siap</strong><span className="muted small">{recapRange({ from: recapFrom, to: addDays(recapFrom, 6) })}</span></span>
              <button className="btn primary" onClick={() => setRecapOpen(true)}>Lihat</button>
              <button className="icon-btn small" onClick={() => { markRecapSeen(recapFrom); setRecapHidden(true); }} aria-label="Sembunyikan rekap"><Icon name="close" size={16} /></button>
            </div>
          )}
          {!future && <div className="narrow-only"><InsightList compact strip /></div>}
          {day.items.length === 0 && <p className="muted center pad">Tidak ada kebiasaan terjadwal pada tanggal ini.</p>}
          {collapse && (
            <button className="done-fold" onClick={() => setShowDone(true)}>
              <Icon name="check" size={16} /> {day.items.filter((i) => foldable(i.habit)).length} kebiasaan selesai · tampilkan
            </button>
          )}
          {perfect && showDone && (
            <button className="done-fold" onClick={() => setShowDone(false)}>Sembunyikan yang selesai</button>
          )}
          {day.items.length > 0 && <GroupToggle value={groupBy} hasCats={habits.some((h) => !!h.category)} />}
          {groups(groupBy, day.items.filter((i) => !collapse || !foldable(i.habit)), cats).map((g) => (
            <div className="group" key={g.key} style={g.cat ? { ['--cat' as string]: g.cat.color } : undefined}>
              <h3 className={`group-title${g.cat ? ' by-cat' : ''}`}>
                {g.cat ? <CatTile cat={g.cat} size={24} /> : <Glyph name={g.icon} size={16} />} {g.label}
                {g.items.some((i) => i.habit.kind !== 'avoid') && (() => {
                  const done = g.items.filter((i) => i.done && i.habit.kind !== 'avoid').length;
                  const total = g.items.filter((i) => !i.skipped && i.habit.kind !== 'avoid').length;
                  return (
                    <span className="group-count" aria-label={`${done} dari ${total} selesai`}>
                      {g.cat && <i className="mini-bar" aria-hidden="true"><b style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></i>}
                      {done}/{total}
                    </span>
                  );
                })()}
              </h3>
              <ul className="habit-list">
                {g.items.map((i) => (
                  <HabitRow key={i.habit.id} habit={i.habit} value={i.value} done={i.done} skipped={i.skipped} date={selected} locked={future} onEdit={onEdit} />
                ))}
              </ul>
            </div>
          ))}
          <div className="card garden-card narrow-only">
            <h3 className="card-title"><Glyph name="grow" size={18} /> Kebun kebiasaan</h3>
            <Garden />
          </div>
        </div>
        <aside className="today-side">
          <div className="card garden-card wide-side">
            <h3 className="card-title"><Glyph name="grow" size={18} /> Kebun kebiasaan</h3>
            <Garden />
          </div>
          <div className="card wide-side">
            <h3 className="card-title"><Glyph name="star" size={18} /> Insight minggu ini</h3>
            <InsightList compact />
          </div>
          <div className="card kbd-hint desktop-only">
            <h3 className="card-title"><Icon name="keyboard" size={16} /> Pintasan</h3>
            <p className="muted small"><kbd>N</kbd> baru · klik kebiasaan untuk mencentang · <kbd>←</kbd><kbd>→</kbd> ganti hari · <kbd>T</kbd> hari ini · <kbd>1</kbd>–<kbd>4</kbd> menu · <kbd>?</kbd> bantuan</p>
          </div>
        </aside>
      </div>
      {recapOpen && <RecapStory from={recapFrom} onClose={() => { setRecapOpen(false); setRecapHidden(true); }} onShare={() => setSharing(true)} />}
      {sharing && <ShareDialog onClose={() => setSharing(false)} />}
    </section>
  );
}

function Header({ name, selected, todayKey }: { name: string; selected: string; todayKey: string }) {
  return (
    <header className="screen-head">
      <div>
        <p className="eyebrow">{longDate(selected === todayKey ? todayKey : selected)}</p>
        <h1 className="title">{greeting()}{name ? <>, <em>{name}</em></> : ''}</h1>
      </div>
    </header>
  );
}

type DayItem = ReturnType<typeof dayItems>['items'][number];

/** Kelompokkan baris Hari Ini menurut waktu (pagi/siang/malam) atau kategori. */
function groups(by: GroupBy, items: DayItem[], cats: Category[]) {
  if (by === 'category') {
    const map = new Map<string, { key: string; label: string; icon: string; cat: Category | null; order: number; items: DayItem[] }>();
    for (const i of items) {
      const c = categoryOf(i.habit.category, cats);
      const key = c ? catKey(c.name) : '';
      if (!map.has(key)) map.set(key, { key: key || 'none', label: c?.name ?? 'Tanpa kategori', icon: 'tag', cat: c, order: c ? c.sortOrder : 1e9, items: [] });
      map.get(key)!.items.push(i);
    }
    return [...map.values()].sort((a, b) => a.order - b.order || a.label.localeCompare(b.label));
  }
  return TIME_OF_DAY_ORDER.map((t) => ({ key: t, label: TIME_LABEL[t], icon: TIME_ICON[t], cat: null as Category | null, items: items.filter((i) => i.habit.timeOfDay === t) })).filter((g) => g.items.length);
}

function GroupToggle({ value, hasCats }: { value: GroupBy; hasCats: boolean }) {
  if (!hasCats && value === 'time') return null;
  return (
    <div className="group-toggle" role="group" aria-label="Susun menurut">
      <span className="muted small">Susun menurut</span>
      <div className="segmented small">
        <button className={value === 'time' ? 'on' : ''} aria-pressed={value === 'time'} onClick={() => actions.setSettings({ groupBy: 'time' })}><Glyph name="anytime" size={15} /> Waktu</button>
        <button className={value === 'category' ? 'on' : ''} aria-pressed={value === 'category'} onClick={() => actions.setSettings({ groupBy: 'category' })}><Glyph name="tag" size={15} /> Kategori</button>
      </div>
    </div>
  );
}
