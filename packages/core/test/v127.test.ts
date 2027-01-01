import { describe, expect, it } from 'vitest';
import { HIJRI_ADJUST_MAX, hijriOf, sunnahFasts } from '../src';

describe('tanggal Hijriah', () => {
  it('mengikuti kalender Umm al-Qura', () => {
    expect(hijriOf('2027-01-01')).toEqual({ day: 23, month: 7, year: 1448 });
    expect(hijriOf('2027-02-08')).toEqual({ day: 1, month: 9, year: 1448 });
  });

  it('koreksi menggeser tanggal, dibatasi dua hari', () => {
    expect(hijriOf('2027-01-01', -1)).toEqual({ day: 22, month: 7, year: 1448 });
    expect(hijriOf('2027-01-01', 1)).toEqual({ day: 24, month: 7, year: 1448 });
    expect(hijriOf('2027-01-01', 9)).toEqual(hijriOf('2027-01-01', HIJRI_ADJUST_MAX));
    expect(hijriOf('2027-01-01', Number.NaN)).toEqual(hijriOf('2027-01-01'));
  });
});

describe('puasa sunnah', () => {
  it('Senin dan Kamis', () => {
    expect(sunnahFasts('2027-01-04')).toEqual(['monday']); // Senin, 26 Rajab
    expect(sunnahFasts('2027-01-07')).toEqual(['thursday']);
    expect(sunnahFasts('2027-01-05')).toEqual([]);
  });

  it('Ayyamul Bidh tanggal 13 sampai 15, digabung dengan Senin atau Kamis', () => {
    // 13 Rajab 1448 = 22 Desember 2026 (Selasa)
    expect(sunnahFasts('2026-12-22')).toEqual(['bidh']);
    expect(sunnahFasts('2026-12-24')).toEqual(['thursday', 'bidh']);
    expect(sunnahFasts('2026-12-25')).toEqual([]);
    // Dengan koreksi -1, 13 Rajab jatuh sehari kemudian.
    expect(sunnahFasts('2026-12-25', -1)).toEqual(['bidh']);
  });

  it('Arafah, Tasua, dan Asyura', () => {
    expect(sunnahFasts('2026-05-26')).toContain('arafah');
    expect(sunnahFasts('2026-06-24')).toContain('tasua');
    expect(sunnahFasts('2026-06-25')).toEqual(['thursday', 'asyura']);
  });

  it('tidak ada di Ramadan, Idulfitri, Iduladha, dan hari Tasyrik', () => {
    expect(sunnahFasts('2027-02-08')).toEqual([]); // 1 Ramadan, Senin
    expect(sunnahFasts('2027-03-09')).toEqual([]); // 1 Syawal
    for (let d = 27; d <= 30; d++) expect(sunnahFasts(`2026-05-${d}`)).toEqual([]); // 10-13 Zulhijah
  });
});
