import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { balancedCols } from '../src/lib/hooks';

const css = (f: string) => readFileSync(resolve(__dirname, '../src', f), 'utf8');

describe('Kolom rata untuk kotak kebiasaan di Progres', () => {
  it('membagi baris serata mungkin', () => {
    // Tangkapan Hendra: 14 kebiasaan di layar 1920 (sekitar 1430px) dulu 12 + 2.
    expect(balancedCols(1430, 14, 120, 10)).toBe(7);
    expect(balancedCols(1006, 14, 120, 10)).toBe(7);
    // HP 360: tiga sejajar, lima baris.
    expect(balancedCols(328, 14, 96, 8)).toBe(3);
    // Muat semua dalam satu baris: tidak dipaksa lebih sedikit.
    expect(balancedCols(1430, 8, 120, 10)).toBe(8);
    expect(balancedCols(620, 9, 120, 10)).toBe(3);
  });
  it('tidak menghitung sebelum lebarnya diketahui', () => {
    expect(balancedCols(0, 14, 120, 10)).toBe(0);
    expect(balancedCols(500, 0, 120, 10)).toBe(0);
    // Lebih sempit dari satu kotak: tetap satu kolom.
    expect(balancedCols(50, 3, 120, 10)).toBe(1);
  });
});

describe('Aturan tata letak Ceria', () => {
  const ceria = css('ceria.css');
  it('pita berwarna berakhir sesuai layar, bukan setinggi tetap', () => {
    expect(ceria).toMatch(/height: calc\(var\(--band-end\) \+ max\(20px/);
    expect(ceria).toMatch(/\.screen:has\(> \.p-tabs\) \{ --band-end: 126px; \}/);
    expect(ceria).not.toMatch(/\.screen::before \{[^}]*height: 172px/);
  });
  it('stiker rata-rata tidak menimpa tepi kartu 7 hari', () => {
    expect(ceria).toMatch(/\.bars-card \.sticker \{ top: 10px; right: 12px;/);
    expect(ceria).not.toMatch(/\.bars-card \.sticker \{ top: -/);
  });
});
