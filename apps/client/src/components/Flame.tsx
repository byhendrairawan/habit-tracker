import { fmtNum } from '../lib/format';
import { useCountUp } from '../lib/hooks';

/** Api streak: menyala bila streak berjalan, padam bila 0. Satu warna saja; panjangnya dibaca dari angkanya. */
export function Flame({ n, size = 18, title }: { n: number; size?: number; title?: string }) {
  const lit = n > 0;
  return (
    <svg className="flame" width={size} height={size} viewBox="0 0 24 24" aria-hidden={title ? undefined : true} role={title ? 'img' : undefined} aria-label={title} focusable="false">
      <path d="M12 2.2c.6 3.1 3.1 4.9 4.8 7.1 1.4 1.8 2.2 3.7 2.2 5.8A7 7 0 0 1 5 15.1c0-2.6 1.2-4.6 2.9-6.2.3 1.6 1 2.7 2.2 3.4-.4-3.9.4-7.4 1.9-10.1z" fill={lit ? '#d1532b' : 'var(--surface-3)'} />
      {lit && <path d="M12 11.2c.4 1.7 1.8 2.6 2.6 3.8.5.8.8 1.5.8 2.3a3.4 3.4 0 0 1-6.8 0c0-1.5.8-2.6 1.8-3.4.2.6.5 1 1 1.3-.1-1.5.2-2.9.6-4z" fill="#f9cf8e" />}
    </svg>
  );
}

/** Angka dengan animasi hitung naik. `decimals` untuk pembulatan tampilan. */
export function CountUp({ value, suffix = '', decimals = 0 }: { value: number; suffix?: string; decimals?: number }) {
  const v = useCountUp(value);
  return <>{fmtNum(Number(v.toFixed(decimals)))}{suffix}</>;
}
