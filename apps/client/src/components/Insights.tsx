import { type Insight, insights, suggestLevel } from '@habit/core';
import { useDeferredValue, useMemo } from 'react';
import { DAY_LONG, pct } from '../lib/format';
import { useData, useToday } from '../lib/hooks';
import { LevelCard } from './LevelCard';

function insightText(i: Insight): { title: string; body: string } {
  switch (i.kind) {
    case 'trend': {
      const d = Math.round((i.thisWeek - i.lastWeek) * 100);
      return d >= 0
        ? { title: d === 0 ? `Tetap ${pct(i.thisWeek)}` : `Naik ${d} poin`, body: `7 hari terakhir ${pct(i.thisWeek)}, 7 hari sebelumnya ${pct(i.lastWeek)}.` }
        : { title: `Turun ${-d} poin`, body: `7 hari terakhir ${pct(i.thisWeek)}, 7 hari sebelumnya ${pct(i.lastWeek)}.` };
    }
    case 'bestWeekday':
      return { title: `Paling sering selesai hari ${DAY_LONG[i.weekday]}`, body: `Rata-rata ${pct(i.rate)} selesai dalam 8 minggu terakhir.` };
    case 'topStreak':
      return { title: `${i.name}: ${i.streak.current} ${i.streak.unit === 'days' ? 'hari' : i.streak.unit === 'weeks' ? 'minggu' : 'bulan'} berturut-turut`, body: 'Streak terpanjang yang sedang berjalan.' };
    case 'needsAttention':
      return { title: `${i.name} sering terlewat`, body: `${pct(i.rate)} dalam 30 hari. Jadwal atau targetnya bisa diringankan.` };
  }
}

export function InsightList() {
  // Dihitung setelah centang tergambar, supaya ketukan terasa langsung.
  const { habits, idx } = useDeferredValue(useData());
  const t = useToday();
  const list = useMemo(() => insights(habits, idx, t), [habits, idx, t]);
  // Satu saran target saja supaya tidak menjadi daftar tugas; yang lain tampil di rincian kebiasaannya.
  const level = useMemo(() => habits.find((h) => suggestLevel(h, idx, t)), [habits, idx, t]);
  if (!list.length && !level) return <p className="muted small">Terisi setelah beberapa hari pencatatan.</p>;
  return (
    <>
    {level && <LevelCard habit={level} />}
    <ul className="insights">
      {list.filter((i) => !(i.kind === 'needsAttention' && i.habitId === level?.id)).map((i, n) => {
        const x = insightText(i);
        return (
          <li key={n}>
            <strong>{x.title}</strong>
            <p className="muted small">{x.body}</p>
          </li>
        );
      })}
    </ul>
    </>
  );
}

