import type { ReactNode } from 'react';

const N = 16;
const burst = Array.from({ length: N * 2 }, (_, i) => {
  const a = (Math.PI * i) / N - Math.PI / 2;
  const r = i % 2 ? 38.5 : 47;
  return `${(50 + r * Math.cos(a)).toFixed(1)},${(50 + r * Math.sin(a)).toFixed(1)}`;
}).join(' ');

/** Stiker bergerigi gaya Ceria, untuk satu angka milik pengguna. */
export function Sticker({ value, tone, children }: { value: string; tone: 'peach' | 'coral'; children: ReactNode }) {
  return (
    <span className="sticker" data-tone={tone}>
      <svg viewBox="0 0 100 100" aria-hidden="true"><polygon className="edge" points={burst} /><polygon className="fill" points={burst} /></svg>
      <span><strong className="num">{value}</strong><small>{children}</small></span>
    </span>
  );
}
