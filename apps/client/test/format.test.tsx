import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Glyph, HABIT_GLYPHS, UI_GLYPHS } from '../src/components/Glyph';
import { clip, fmtNum } from '../src/lib/format';

describe('format angka dan teks', () => {
  it('memakai pemisah Indonesia dan tidak membulatkan 0,25', () => {
    expect(fmtNum(0.25)).toBe('0,25');
    expect(fmtNum(100000)).toBe('100.000');
    expect(fmtNum(3)).toBe('3');
  });
  it('memotong nama panjang', () => {
    expect(clip('Minum air')).toBe('Minum air');
    expect(clip('a'.repeat(80)).length).toBeLessThanOrEqual(25);
  });
});

describe('ikon', () => {
  it('kunci tak dikenal memakai ikon centang, emoji tetap tampil', () => {
    const { container, rerender } = render(<Glyph name="telescope" />);
    expect(container.textContent).toBe('');
    expect(container.querySelector('svg')).not.toBeNull();
    rerender(<Glyph name="🦄" />);
    expect(container.textContent).toBe('🦄');
  });
  it('tidak ada dua ikon dengan gambar yang sama', () => {
    const shapes = Object.values({ ...HABIT_GLYPHS, ...UI_GLYPHS }).map((g) => JSON.stringify([g.f, g.s]));
    expect(new Set(shapes).size).toBe(shapes.length);
  });
});
