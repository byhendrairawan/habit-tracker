import type { CSSProperties, ReactNode } from 'react';
import { Glyph } from './Glyph';

/** Cincin tipis sewarna pemiliknya (--habit), dengan ikon atau angka di tengah. Hanya hiasan: angkanya selalu ada sebagai teks. */
export function Ring({ value, size, children, color, className = '' }: { value: number; size?: number; children?: ReactNode; color?: string; className?: string }) {
  const v = Math.round(Math.max(0, Math.min(1, value)) * 1000) / 10;
  return (
    <span className={`rg ${className}`} style={{ ...(size && { ['--s']: `${size}px` }), ...(color && { ['--habit']: color }) } as CSSProperties} aria-hidden="true">
      <svg viewBox="0 0 48 48">
        <circle className="t" cx="24" cy="24" r="21.5" />
        <circle className="a" cx="24" cy="24" r="21.5" pathLength={100} style={{ strokeDasharray: `${v} 100`, opacity: v > 0 ? 1 : 0 }} />
      </svg>
      {children}
    </span>
  );
}

export const HabitRing = ({ icon, color, value, size = 46 }: { icon: string; color: string; value: number; size?: number }) => (
  <Ring value={value} size={size} color={color}><Glyph name={icon} size={Math.round(size * 0.48)} strokeWidth={1.7} /></Ring>
);

/** Kepala kartu: ikon dalam kotak, judul, keterangan, dan satu hal di kanan. */
export function CardHead({ icon, title, sub, right }: { icon: string; title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="ph">
      <span className="tl"><Glyph name={icon} size={20} strokeWidth={1.7} /></span>
      <div className="grow"><h2>{title}</h2>{sub && <p className="muted small">{sub}</p>}</div>
      {right}
    </div>
  );
}

/** Tiga tonggak beruntun. */
export const COINS = [7, 21, 66];
export function Coins({ best }: { best: number }) {
  return (
    <span className="coins" role="img" aria-label={`Beruntun terpanjang ${best}. Lencana didapat: ${COINS.filter((x) => best >= x).join(', ') || 'belum ada'}`}>
      {COINS.map((x) => <span key={x} className={`coin num${best >= x ? ' got' : ''}`} aria-hidden="true">{x}</span>)}
    </span>
  );
}

/** Ikon panel per waktu. */
export const TIME_ICON: Record<string, string> = { morning: 'tea', afternoon: 'sun', evening: 'sleep', anytime: 'star' };
