import { type YearRecap, isAvoid, plantOf, yearRecap } from '@habit/core';
import { useCallback, useMemo } from 'react';
import { MONTHS, fmtNum, fullDate, pct } from '../lib/format';
import { useData, useToday } from '../lib/hooks';
import { CountUp, Flame } from './Flame';
import { PlantArt } from './Garden';
import { HabitTile } from './Glyph';
import { Icon } from './Icon';
import { Story } from './Story';

const SEEN_KEY = 'habit-tracker:year-seen';
const UNIT = { days: 'hari', weeks: 'minggu', months: 'bulan' } as const;
const UNIT_DAYS = { days: 1, weeks: 7, months: 30 } as const;

export const yearSeen = (year: number) => {
  try {
    return Number(localStorage.getItem(SEEN_KEY)) >= year;
  } catch {
    return false;
  }
};
export const markYearSeen = (year: number) => {
  try {
    localStorage.setItem(SEEN_KEY, String(year));
  } catch {
    /* abaikan */
  }
};

/** Rekap tahun ditawarkan 15 Desember sampai 10 Januari. */
export const yearSeason = (todayKey: string) => todayKey.slice(5) >= '12-15' || todayKey.slice(5) <= '01-10';

export function YearStory({ year, onClose, onShare }: { year: number; onClose: () => void; onShare?: () => void }) {
  const { habits, idx } = useData();
  const t = useToday();
  const r = useMemo(() => yearRecap(habits, idx, year, t), [habits, idx, year, t]);
  const close = useCallback(() => {
    markYearSeen(year);
    onClose();
  }, [year, onClose]);
  const plants = useMemo(
    () => habits.filter((h) => !h.archived && !isAvoid(h)).map((h) => ({ h, p: plantOf(h, idx, r.to) })).sort((a, b) => b.p.level - a.p.level).slice(0, 5),
    [habits, idx, r.to],
  );
  const slides = useMemo(() => buildSlides(r, plants, close, onShare), [r, plants, close, onShare]);
  return <Story title={`Rekap ${year}`} slides={slides} onClose={close} />;
}

function buildSlides(r: YearRecap, plants: { h: Parameters<typeof plantOf>[0]; p: ReturnType<typeof plantOf> }[], close: () => void, onShare?: () => void) {
  const slides = [
    <div className="st-center" key="a">
      <p className="st-eyebrow">Sepanjang {r.year}</p>
      <p className="st-big num"><CountUp value={r.completed} /></p>
      <p className="st-sub">kali kebiasaan diselesaikan</p>
      <p className="st-chip">Tercatat di {fmtNum(r.activeDays)} hari{r.to.endsWith('12-31') ? '' : `, sampai ${fullDate(r.to)}`}</p>
    </div>,
  ];
  if (r.bestMonth !== null) {
    slides.push(
      <div className="st-center" key="b">
        <p className="st-eyebrow">Bulan demi bulan</p>
        <div className="st-bars year" role="img" aria-label={r.months.map((m, i) => (m === null ? '' : `${MONTHS[i]} ${pct(m)}`)).filter(Boolean).join(', ')}>
          {r.months.map((m, i) => (
            <div key={i} className={i === r.bestMonth ? 'best' : ''}>
              <span className="track" style={{ height: '100%' }}><span className="fill" style={{ height: `${(m ?? 0) * 100}%` }} /></span>
              <small>{MONTHS[i]!.slice(0, 1)}</small>
            </div>
          ))}
        </div>
        <p className="st-title">Bulan terbaik: {MONTHS[r.bestMonth]}</p>
        <p className="st-sub">{pct(r.months[r.bestMonth]!)} jadwal selesai{r.rate !== null ? `, rata-rata setahun ${pct(r.rate)}` : ''}</p>
      </div>,
    );
  }
  if (r.top.length) {
    slides.push(
      <div className="st-center" key="c">
        <p className="st-eyebrow">Paling sering dilakukan</p>
        <ol className="st-top">
          {r.top.slice(0, 3).map(({ habit, times }) => (
            <li key={habit.id}>
              <HabitTile icon={habit.icon} color={habit.color} />
              <span className="grow">{habit.name}</span>
              <b className="num">{fmtNum(times)}×</b>
            </li>
          ))}
        </ol>
      </div>,
    );
  }
  if (r.longest) {
    slides.push(
      <div className="st-center" key="d">
        <p className="st-eyebrow">Streak terpanjang</p>
        <Flame n={r.longest.best * UNIT_DAYS[r.longest.unit]} size={72} />
        <p className="st-title">{r.longest.best} {UNIT[r.longest.unit]} beruntun</p>
        <p className="st-sub">{r.longest.habit.name}</p>
      </div>,
    );
  }
  slides.push(
    <div className="st-center" key="e">
      <p className="st-eyebrow">Kebunmu</p>
      <div className="st-plants">
        {plants.map(({ h, p }) => <span key={h.id}><PlantArt level={p.level} color={h.color} size={48} /><small>{h.name}</small></span>)}
      </div>
      <p className="st-title">{r.perfectDays ? `${fmtNum(r.perfectDays)} hari sempurna` : `${fmtNum(r.activeDays)} hari tercatat`}</p>
      <p className="st-sub">{r.perfectDays ? 'Semua jadwal hari itu selesai.' : 'Hari dengan minimal satu kebiasaan selesai.'}</p>
      <div className="st-actions">
        {onShare && <button className="btn ghost light" onClick={() => { close(); onShare(); }}><Icon name="share" size={16} /> Bagikan</button>}
        <button className="btn primary light" onClick={close}>Selesai</button>
      </div>
    </div>,
  );
  return slides;
}
