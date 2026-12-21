import { useId } from 'react';
import { useCountUp } from '../lib/hooks';

/** Tingkat api streak: padam, menyala, besar (7+), emas (30+), biru (100+). */
export function flameTier(n: number): 'out' | 'lit' | 'big' | 'gold' | 'blue' {
  if (n >= 100) return 'blue';
  if (n >= 30) return 'gold';
  if (n >= 7) return 'big';
  if (n >= 1) return 'lit';
  return 'out';
}

const FILL: Record<ReturnType<typeof flameTier>, [string, string, string]> = {
  out: ['#c9c2b4', '#a79f90', '#e6e0d4'],
  lit: ['#f6a04d', '#d8542a', '#ffd79a'],
  big: ['#ffb347', '#e4471f', '#ffe3a3'],
  gold: ['#ffd66b', '#e08b1a', '#fff4c4'],
  blue: ['#8fd3ff', '#3b6cf0', '#e6f6ff'],
};

/** Api streak yang berevolusi sesuai panjang streak (ukuran, warna, kedip). */
export function Flame({ n, size = 18, title }: { n: number; size?: number; title?: string }) {
  const tier = flameTier(n);
  const id = `fl${useId().replace(/:/g, '')}`;
  const [a, b, core] = FILL[tier];
  const scale = tier === 'out' ? 0.86 : tier === 'lit' ? 0.92 : 1;
  return (
    <svg className={`flame flame-${tier}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden={title ? undefined : true} role={title ? 'img' : undefined} aria-label={title} focusable="false">
      <defs>
        <linearGradient id={id} x1="12" y1="2" x2="12" y2="22" gradientUnits="userSpaceOnUse">
          <stop stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
      </defs>
      <g className="flame-body" style={{ transform: `scale(${scale})` }}>
        <path d="M12 2.2c.6 3.1 3.1 4.9 4.8 7.1 1.4 1.8 2.2 3.7 2.2 5.8A7 7 0 0 1 5 15.1c0-2.6 1.2-4.6 2.9-6.2.3 1.6 1 2.7 2.2 3.4-.4-3.9.4-7.4 1.9-10.1z" fill={`url(#${id})`} />
        {tier !== 'out' && <path className="flame-core" d="M12 11.2c.4 1.7 1.8 2.6 2.6 3.8.5.8.8 1.5.8 2.3a3.4 3.4 0 0 1-6.8 0c0-1.5.8-2.6 1.8-3.4.2.6.5 1 1 1.3-.1-1.5.2-2.9.6-4z" fill={core} />}
      </g>
    </svg>
  );
}

/** Angka dengan animasi hitung naik. `decimals` untuk pembulatan tampilan. */
export function CountUp({ value, suffix = '', decimals = 0 }: { value: number; suffix?: string; decimals?: number }) {
  const v = useCountUp(value);
  return <>{v.toFixed(decimals)}{suffix}</>;
}
