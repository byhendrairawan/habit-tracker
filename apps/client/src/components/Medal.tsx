import type { Badge } from '@habit/core';
import { Glyph } from './Glyph';
import { ProgressRing } from './ProgressRing';

export type Tier = 'bronze' | 'silver' | 'gold';
const TIER: Record<string, Tier> = {
  first: 'bronze', streak7: 'bronze', total100: 'bronze',
  streak30: 'silver', weeks8: 'silver', active14: 'silver', perfect10: 'silver', clean30: 'silver',
  streak100: 'gold', total500: 'gold', challenge: 'gold',
};
export const tierOf = (id: string): Tier => TIER[id] ?? 'bronze';
export const TIER_LABEL: Record<Tier, string> = { bronze: 'Perunggu', silver: 'Perak', gold: 'Emas' };

/** Medali bulat bertingkat. Yang terkunci tampil sebagai siluet dengan cincin progres. */
export function Medal({ badge, fresh }: { badge: Badge; fresh?: boolean }) {
  const tier = tierOf(badge.id);
  if (!badge.earned && badge.progress <= 0) {
    return <span className="medal-wrap locked idle"><span className="medal locked" role="img" aria-label={`Belum dimulai: ${badge.title}`}><Glyph name={badge.icon} size={24} /></span></span>;
  }
  if (!badge.earned) {
    return (
      <span className="medal-wrap locked">
        <ProgressRing value={badge.progress} size={72} stroke={3} color="var(--accent)" track="var(--ring-track)" label={`${Math.round(badge.progress * 100)}% menuju ${badge.title}`}>
          <span className="medal locked"><Glyph name={badge.icon} size={24} /></span>
        </ProgressRing>
      </span>
    );
  }
  return (
    <span className={`medal-wrap earned ${tier}${fresh ? ' fresh' : ''}`}>
      <span className="ribbon" aria-hidden="true" />
      <span className={`medal ${tier}`} role="img" aria-label={`Medali ${TIER_LABEL[tier].toLowerCase()}: ${badge.title}`}>
        <Glyph name={badge.icon} size={26} solid />
      </span>
    </span>
  );
}
