import { type Habit, type Plant, PLANT_STAGES, isAvoid, plantOf, strengthOf } from '@habit/core';
import { useMemo, useState } from 'react';
import { useData, useToday } from '../lib/hooks';
import { useSky } from '../lib/sky';
import { SkyArt } from './Sky';

/** Ilustrasi tanaman per tahap (0 biji … 5 pohon berbunga). Bunga memakai warna kebiasaan. */
export function PlantArt({ level, color, wilted, size = 64, kind = 0, scale = 1 }: { level: number; color: string; wilted?: boolean; size?: number; /** Bentuk pohon: 0 bulat, 1 ramping, 2 melebar. */ kind?: number; /** Ukuran tanaman di petaknya, menurut kekuatan kebiasaan. */ scale?: number }) {
  const flowers = BLOOMS[kind]!;
  return (
    <svg className={`plant lv${level}${wilted ? ' wilted' : ''}`} width={size} height={size * 1.25} viewBox="0 0 64 80" aria-hidden="true" focusable="false">
      <g transform={scale === 1 ? undefined : `translate(${(32 * (1 - scale)).toFixed(2)} ${(73 * (1 - scale)).toFixed(2)}) scale(${scale.toFixed(3)})`}>
      <ellipse cx="32" cy="73" rx={level >= 4 ? 20 : 14} ry="4" fill="var(--soil-top)" />
      <g className="plant-body">
        {level === 0 && (
          <>
            <path d="M22 73c2-4 6-6 10-6s8 2 10 6z" fill="var(--soil)" />
            <ellipse cx="32" cy="67.5" rx="3.4" ry="2.5" fill="#9a7443" />
            <path d="M31 66.6c.8-.5 1.6-.6 2.4-.3" stroke="#f2d9ae" strokeWidth=".9" strokeLinecap="round" fill="none" />
          </>
        )}
        {level === 1 && (
          <>
            <path d="M32 73V61" stroke="var(--stem)" strokeWidth="2.2" strokeLinecap="round" />
            <path className="leaf l" d="M32 63c-1.5-5.5-6.5-7-11-5.2 1.8 5 6.4 6.6 11 5.2z" fill="var(--leaf-2)" />
            <path className="leaf r" d="M32 61.5c1.2-4.6 5.4-5.9 9.2-4.3-1.5 4.1-5.4 5.5-9.2 4.3z" fill="var(--leaf-1)" />
          </>
        )}
        {level === 2 && (
          <>
            <path d="M32 73C32 64 31 55 32.5 45" stroke="var(--stem)" strokeWidth="2.4" strokeLinecap="round" fill="none" />
            <path className="leaf l" d="M32 66c-2-6-8-8-13-6 2 5.6 7.4 7.6 13 6z" fill="var(--leaf-2)" />
            <path className="leaf r" d="M32 60c2-6 8-8 13-6-2 5.6-7.4 7.6-13 6z" fill="var(--leaf-1)" />
            <path className="leaf l" d="M32 54c-1.8-5-6.6-6.6-10.8-5 1.6 4.6 6.2 6.3 10.8 5z" fill="var(--leaf-1)" />
            <path className="leaf r" d="M32.5 47c.4-4.6 3.4-7.2 7.4-7.4.1 4.4-3 7.2-7.4 7.4z" fill="var(--leaf-3)" />
          </>
        )}
        {level === 3 && (
          <>
            <path d="M30 73l-2-8M34 73l2-8M32 73v-9" stroke="var(--stem)" strokeWidth="2" strokeLinecap="round" />
            <circle cx="21" cy="60" r="10" fill="var(--leaf-2)" />
            <circle cx="43" cy="60" r="10" fill="var(--leaf-2)" />
            <circle cx="32" cy="52" r="13" fill="var(--leaf-1)" />
            <circle cx="24" cy="49" r="7" fill="var(--leaf-1)" />
            <circle cx="40" cy="47" r="7.5" fill="var(--leaf-1)" />
            <path d="M24 47a7 7 0 0 1 8-6M36 44a6 6 0 0 1 7 1" stroke="var(--leaf-3)" strokeWidth="2" strokeLinecap="round" fill="none" opacity=".8" />
            <circle cx="25" cy="58" r="1.4" fill="var(--leaf-3)" /><circle cx="38" cy="56" r="1.2" fill="var(--leaf-3)" />
          </>
        )}
        {level >= 4 && (
          <>
            <path d="M29.5 73c1-6 1.2-14 .6-24h3.8c-.6 10-.4 18 .6 24z" fill="var(--trunk)" />
            {kind === 1 ? (
              <>
                <path d="M32 6c8 8 14 20 14 32a14 14 0 0 1-28 0C18 26 24 14 32 6z" fill="var(--leaf-2)" />
                <path d="M31 9c6 8 10 17 10 27a11.5 11.5 0 0 1-22 2C18 27 24 16 31 9z" fill="var(--leaf-1)" />
                <path d="M23 29c1-5 3-9 6-13" stroke="var(--leaf-3)" strokeWidth="2.2" strokeLinecap="round" fill="none" opacity=".8" />
              </>
            ) : kind === 2 ? (
              <>
                <path d="M31 57c-4-2-9-6-12-12M33 55c4-2 9-6 12-12" stroke="var(--trunk)" strokeWidth="2.2" strokeLinecap="round" fill="none" />
                <path d="M4 42a11 11 0 0 1 10-13 20 20 0 0 1 36 0 11 11 0 0 1 10 13 5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" fill="var(--leaf-2)" />
                <path d="M9 37a10 10 0 0 1 9-9 16 16 0 0 1 28 0 10 10 0 0 1 9 9 4 4 0 0 1-4 4H13a4 4 0 0 1-4-4z" fill="var(--leaf-1)" />
                <path d="M22 26a12 12 0 0 1 10-6M42 26a8 8 0 0 1 6 5" stroke="var(--leaf-3)" strokeWidth="2.2" strokeLinecap="round" fill="none" opacity=".8" />
              </>
            ) : (
              <>
            <path d="M31 56c-3-2-6-5-7-9M33 52c3-2 6-5 7-9" stroke="var(--trunk)" strokeWidth="2.2" strokeLinecap="round" fill="none" />
            <circle cx="20" cy="38" r="11" fill="var(--leaf-2)" />
            <circle cx="44" cy="38" r="11" fill="var(--leaf-2)" />
            <circle cx="32" cy="29" r="16" fill="var(--leaf-1)" />
            <circle cx="24" cy="23" r="9" fill="var(--leaf-1)" />
            <circle cx="40" cy="22" r="9.5" fill="var(--leaf-1)" />
            <path d="M22 21a10 10 0 0 1 10-7M38 16a8 8 0 0 1 8 4" stroke="var(--leaf-3)" strokeWidth="2.2" strokeLinecap="round" fill="none" opacity=".8" />
              </>
            )}
            {level === 5 &&
              flowers.map(([x, y], i) => (
                <g key={i}>
                  <circle cx={x} cy={y} r="2.8" fill={color} />
                  <circle cx={x} cy={y} r="1" fill="#fff6dc" />
                </g>
              ))}
          </>
        )}
      </g>
      </g>
    </svg>
  );
}

/** Letak bunga untuk tiap bentuk pohon. */
const BLOOMS: readonly (readonly (readonly [number, number])[])[] = [
  [[22, 28], [34, 18], [44, 30], [28, 36], [40, 40], [16, 40], [31, 27], [47, 22]],
  [[32, 15], [27, 24], [37, 26], [31, 34], [23, 38], [40, 38], [33, 45]],
  [[14, 36], [22, 28], [32, 23], [42, 29], [51, 37], [28, 36], [39, 40]],
];

/** Bentuk pohon tetap untuk satu kebiasaan, supaya tanamannya mudah dikenali. */
export function treeKind(id: string): number {
  let n = 0;
  for (const c of id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return n % 3;
}

/** Ukuran tanaman menurut kekuatan 0 sampai 1. Kebiasaan yang dihindari tidak punya kekuatan, jadi ukurannya sedang. */
export const plantScale = (strength: number | null) => (strength === null ? 0.9 : 0.66 + 0.4 * Math.max(0, Math.min(1, strength)));

export function plantHint(h: Habit, p: Plant, strength: number | null = null): string {
  if (p.wilted) return `${h.name} sedang layu. Selesaikan lagi agar segar kembali.`;
  const power = strength === null ? '' : `, kekuatan ${Math.round(strength * 100)} dari 100`;
  if (p.toNext === null) return `${h.name} sudah ${p.name.toLowerCase()}${power}.`;
  return `${h.name}: ${p.name.toLowerCase()}${power}. ${p.toNext} poin lagi menjadi ${PLANT_STAGES[p.level + 1]!.name.toLowerCase()}.`;
}

/**
 * Kebun kebiasaan: satu tanaman per kebiasaan aktif, tumbuh mengikuti konsistensi
 * dan layu (tidak pernah mati) saat terlewat. Langit mengikuti jam.
 */
export function Garden({ big }: { big?: boolean }) {
  const { habits, idx } = useData();
  const t = useToday();
  const sky = useSky();
  const plants = useMemo(
    () => habits.filter((h) => !h.archived).map((h) => ({ h, p: plantOf(h, idx, t), power: isAvoid(h) ? null : strengthOf(h, idx, t).score })),
    [habits, idx, t],
  );
  const [sel, setSel] = useState<string | null>(null);
  if (!plants.length) return null;
  const chosen = plants.find((x) => x.h.id === sel);
  const grown = plants.filter((x) => x.p.level >= 3).length;
  return (
    <div className={`garden${big ? ' big' : ''}`} data-sky={sky}>
      <div className="garden-scene">
        <SkyArt sky={sky} />
        <ul className="garden-bed" aria-label="Tanaman kebiasaan">
          {plants.map(({ h, p, power }) => (
            <li key={h.id}>
              <button
                className={`plant-btn${sel === h.id ? ' on' : ''}`}
                onClick={() => setSel(sel === h.id ? null : h.id)}
                aria-pressed={sel === h.id}
                aria-label={`${h.name}: ${p.name}${p.wilted ? ', layu' : ''}`}
                title={plantHint(h, p, power)}
              >
                <PlantArt level={p.level} color={h.color} wilted={p.wilted} size={big ? 64 : 54} kind={treeKind(h.id)} scale={plantScale(power)} />
                <span className="plant-name">{h.name}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="garden-ground" aria-hidden="true" />
      </div>
      <p className="garden-foot" aria-live="polite">
        {chosen ? plantHint(chosen.h, chosen.p, chosen.power) : `${grown} dari ${plants.length} tanaman sudah rimbun. Makin besar tanamannya, makin kuat kebiasaannya.`}
      </p>
    </div>
  );
}
