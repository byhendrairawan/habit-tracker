import { addDays, completionRate, lastWeekStart, recapYear, reviewMonth, today, weekday } from '@habit/core';
import { useMemo, useState } from 'react';
import { unfilledOn } from '../lib/checkin';
import { useData } from '../lib/hooks';
import { markRecapSeen, markYearSeen, monthLabel, recapRange, recapSeen, useReviewOffer, yearSeason, yearSeen } from '../lib/offers';
import { lazyPart } from '../lib/parts';
import { useShell } from '../lib/shell';
import { actions, setState } from '../lib/store';
import { type UpdateState, applyUpdate } from '../lib/update';
import { Glyph } from './Glyph';
import { useHoliday } from './HolidayDialog';
import { Icon } from './Icon';
import { Page } from './Modal';
import { enableReminders, useRemindersOff } from './ReminderOff';

const RecapStory = lazyPart(() => import('./Recap').then((m) => m.RecapStory));
const ReviewDialog = lazyPart(() => import('./Review').then((m) => m.ReviewDialog));
const ShareDialog = lazyPart(() => import('./ShareDialog').then((m) => m.ShareDialog));
const YearStory = lazyPart(() => import('./YearRecap').then((m) => m.YearStory));

type Open = { kind: 'review'; month: string } | { kind: 'week'; from: string } | { kind: 'year'; year: number };
export interface AlertItem { id: string; icon: string; title: string; sub?: string; act: string; run?: () => void; open?: Open; hide?: () => void; hideLabel?: string }

/** Yang menunggu tindakan tetapi bukan bagian dari daftar hari ini. Jumlahnya tampil di lonceng. */
export function useAttention(t: string, update: UpdateState): AlertItem[] {
  const { habits, idx } = useData();
  const onHoliday = !!useHoliday();
  const rem = useRemindersOff();
  const yesterday = addDays(t, -1);
  const missed = useMemo(() => (onHoliday ? 0 : unfilledOn(yesterday).length), [yesterday, onHoliday, habits, idx]); // eslint-disable-line react-hooks/exhaustive-deps
  // Tinjauan bulanan: akhir bulan dan minggu pertama bulan berikutnya, bila bulan itu cukup terisi.
  const monthly = reviewMonth(t);
  const review = useReviewOffer(monthly && habits.some((h) => h.startDate <= `${monthly}-15`) ? monthly : null);
  // Rekap minggu lalu ditawarkan Senin sampai Rabu, sekali per minggu, bila minggu itu punya jadwal.
  const from = lastWeekStart(t);
  const [recapDone, setRecapDone] = useState('');
  const recapHidden = useMemo(() => recapDone === from || recapSeen(from), [recapDone, from]);
  const week = useMemo(
    () => !recapHidden && [1, 2, 3].includes(weekday(t)) && completionRate(habits.filter((h) => !h.archived), idx, from, addDays(from, 6)) !== null,
    [recapHidden, t, habits, idx, from],
  );
  // Rekap tahun: 15 Desember sampai 10 Januari, sekali per tahun.
  const year = recapYear(t);
  const [yearDone, setYearDone] = useState(0);
  const yearHidden = useMemo(() => yearDone === year || yearSeen(year), [yearDone, year]);
  const hasYear = !yearHidden && yearSeason(t) && habits.some((h) => h.startDate <= `${year}-12-01` && (idx.get(h.id)?.size ?? 0) > 0);

  const out: AlertItem[] = [];
  if (missed > 0) out.push({ id: 'missed', icon: 'today', title: `Kemarin: ${missed} belum diisi`, sub: 'Isi yang sudah dikerjakan tetapi lupa dicentang', act: 'Buka kemarin' });
  if (monthly && review.offer) out.push({ id: 'review', icon: 'note', title: `Tinjauan ${monthLabel(monthly)}`, sub: 'Tiga pertanyaan singkat', act: 'Tulis', open: { kind: 'review', month: monthly }, hide: review.hide, hideLabel: 'Sembunyikan tinjauan bulanan' });
  if (hasYear) out.push({ id: 'year', icon: 'star', title: `Rekap ${year}`, sub: 'Sudah bisa dilihat', act: 'Lihat', open: { kind: 'year', year }, hide: () => { markYearSeen(year); setYearDone(year); }, hideLabel: 'Sembunyikan rekap tahun' });
  if (week) out.push({ id: 'week', icon: 'progress', title: 'Rekap minggu lalu', sub: recapRange({ from, to: addDays(from, 6) }), act: 'Lihat', open: { kind: 'week', from }, hide: () => { markRecapSeen(from); setRecapDone(from); }, hideLabel: 'Sembunyikan rekap' });
  if (rem.off) out.push({ id: 'reminders', icon: 'bell', title: 'Pengingat mati di perangkat ini', sub: 'Jam pengingat tidak akan berbunyi', act: 'Nyalakan', run: () => void enableReminders(), hide: rem.hide, hideLabel: 'Sembunyikan keterangan pengingat' });
  if (update.status === 'available' || update.status === 'ready') out.push({ id: 'update', icon: 'update', title: `Versi ${update.info.version} tersedia`, act: update.status === 'ready' ? 'Pasang' : 'Perbarui', run: () => void applyUpdate(update.info) });
  return out;
}

export function AttentionPage({ open, items, onClose }: { open: boolean; items: AlertItem[]; onClose: () => void }) {
  const { go } = useShell();
  const [story, setStory] = useState<Open | null>(null);
  const [sharing, setSharing] = useState(false);
  const yesterday = () => {
    onClose();
    setState({ selectedDate: addDays(today(), -1) }, false);
    actions.setSettings({ todayView: 'day' });
    go('today');
  };
  const run = (x: AlertItem) => {
    if (x.open) { onClose(); setStory(x.open); }
    else if (x.id === 'missed') yesterday();
    else x.run?.();
  };
  const end = () => {
    if (story?.kind !== 'review') items.find((x) => x.id === story?.kind)?.hide?.();
    setStory(null);
  };
  return (
    <>
      {open && (
        <Page title="Perlu perhatian" onClose={onClose}>
          {items.length === 0 ? <p className="muted center pad">Tidak ada yang perlu ditindak.</p> : (
            <ul className="card alerts">
              {items.map((x) => (
                <li key={x.id}>
                  <span className="tl"><Glyph name={x.icon} size={20} /></span>
                  <span className="grow"><strong>{x.title}</strong>{x.sub && <span className="muted small">{x.sub}</span>}</span>
                  <button className="btn small" onClick={() => run(x)}>{x.act}</button>
                  {x.hide && <button className="icon-btn small" onClick={x.hide} aria-label={x.hideLabel}><Icon name="close" size={16} /></button>}
                </li>
              ))}
            </ul>
          )}
        </Page>
      )}
      {story?.kind === 'review' && <ReviewDialog month={story.month} onClose={end} />}
      {story?.kind === 'week' && <RecapStory from={story.from} onClose={end} onShare={() => setSharing(true)} />}
      {story?.kind === 'year' && <YearStory year={story.year} onClose={end} onShare={() => setSharing(true)} />}
      {sharing && <ShareDialog onClose={() => setSharing(false)} />}
    </>
  );
}
