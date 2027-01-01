import { fastText, hijriLine } from '../lib/hijri';
import { useStore } from '../lib/store';
import { Icon } from './Icon';

/** Tanggal Hijriah di bawah judul Hari Ini, dengan penanda puasa sunnah hari itu dan (sore hari) besok. */
export function HijriLine({ date, isToday }: { date: string; isToday: boolean }) {
  const s = useStore((x) => x.settings);
  const line = hijriLine(s, date, isToday, new Date().getHours());
  if (!line) return null;
  return (
    <p className="hijri-line" aria-label="Tanggal Hijriah">
      <Icon name="moon" size={15} />
      <span className="hijri-date">{line.date}</span>
      {line.today.length > 0 && <span className="fast-tag">{fastText(line.today)}</span>}
      {line.tomorrow.length > 0 && <span className="fast-tag soon">{fastText(line.tomorrow, true)}</span>}
    </p>
  );
}
