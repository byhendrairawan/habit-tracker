import { type Category, DEFAULT_CATEGORIES, catName, liveCategories } from '@habit/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { ExploreDialog } from '../src/components/ExploreDialog';
import { HABIT_GLYPHS, UI_GLYPHS } from '../src/components/Glyph';
import { suggestIcon } from '../src/components/HabitForm';
import { ALL_IDEAS, IDEAS, SPORTS, SPORT_WORDS } from '../src/lib/ideas';
import { guessIcon } from '../src/lib/importer';
import { actions, getState, resetStore } from '../src/lib/store';

const live = () => Object.values(getState().habits).filter((h) => !h.deleted);
const names = () => liveCategories(getState().categories).map((c) => c.name);

beforeEach(() => {
  resetStore();
  actions.setSettings({ onboarded: true });
});

describe('ikon olahraga', () => {
  it('tiap kegiatan olahraga punya ikon sendiri, dan ikonnya tertebak dari namanya', () => {
    const list = IDEAS['cat-olahraga']!;
    expect(new Set(list.map((h) => h.icon)).size).toBe(list.length);
    for (const h of list) {
      expect(suggestIcon(h.name), h.name).toBe(h.icon);
      expect(guessIcon(h.name), h.name).toBe(h.icon);
    }
  });
  it('kata tebakan menunjuk ikon yang ada, dan kuncinya tidak tertutup ikon antarmuka', () => {
    for (const [icon] of SPORT_WORDS) expect(HABIT_GLYPHS[icon], icon).toBeTruthy();
    expect(Object.keys(HABIT_GLYPHS).filter((k) => UI_GLYPHS[k])).toEqual([]);
  });
  it('kebiasaan lain tidak ikut berubah ikon', () => {
    // "latihan" sejak dulu menebak angkat beban, jadi kunci itu tidak dihitung.
    const sport = SPORT_WORDS.map(([i]) => i).filter((i) => i !== 'strength');
    for (const { cat, habit } of ALL_IDEAS) if (!['cat-olahraga', 'cat-kebugaran'].includes(cat)) expect(sport, habit.name).not.toContain(suggestIcon(habit.name));
    expect(suggestIcon('Tarik napas')).toBe('wind');
    expect(suggestIcon('Jalan kaki')).toBe('walk');
  });
});

describe('Olahraga di Jelajahi', () => {
  it('terbagi per jenis dan menambah dengan kategori Olahraga', () => {
    render(<ExploreDialog onClose={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Olahraga' }));
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(SPORTS.map(([g]) => g));
    fireEvent.click(screen.getByRole('button', { name: 'Tambah Hiking' }));
    expect(live()).toMatchObject([{ name: 'Hiking', icon: 'hike', category: 'Olahraga' }]);
  });
  it('bisa dicari dengan sebutan lain', () => {
    render(<ExploreDialog onClose={() => undefined} />);
    const find = (q: string) => {
      fireEvent.change(screen.getByLabelText('Cari kegiatan'), { target: { value: q } });
      return screen.queryAllByRole('button', { name: /^Tambah / }).map((b) => b.getAttribute('aria-label'));
    };
    expect(find('mendaki')).toEqual(['Tambah Hiking']);
    expect(find('bulu tangkis')).toEqual(['Tambah Badminton']);
    expect(find('jogging')).toEqual(['Tambah Lari']);
  });
});

describe('kategori Olahraga menyusul di data lama', () => {
  const own: Category = { id: 'milikku', name: 'olahraga', icon: 'run', color: '#c2415d', sortOrder: 9, updatedAt: 500, deleted: false };
  const withOwn = () => actions.importData({ categories: [own] });

  it('duduk setelah Kebugaran tanpa menggeser urutan lama', () => {
    expect(names().slice(0, 4)).toEqual(['Kesehatan', 'Kebugaran', 'Olahraga', 'Pikiran']);
    expect(DEFAULT_CATEGORIES.find((c) => c.id === 'cat-pikiran')!.sortOrder).toBe(2);
    expect(catName('Exercise')).toBe('Olahraga');
  });
  it('mengalah pada kategori buatan pengguna yang bernama sama, dan pustakanya masuk ke sana', () => {
    withOwn();
    expect(names().filter((n) => n.toLowerCase() === 'olahraga')).toEqual(['olahraga']);
    render(<ExploreDialog onClose={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'olahraga' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tambah Squat' }));
    expect(live()[0]!.category).toBe('olahraga');
  });
  it('menghapus kategori buatan sendiri tidak memunculkan bawaannya', () => {
    withOwn();
    actions.deleteCategory('milikku');
    expect(names().map((n) => n.toLowerCase())).not.toContain('olahraga');
  });
});
