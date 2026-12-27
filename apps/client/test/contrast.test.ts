import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Cek kontras WCAG untuk setiap kombinasi aksen × terang/gelap/AMOLED (D6).
 * Membaca nilai variabel langsung dari styles.css agar ikut gagal bila warna diubah.
 */
const css = ['styles.css', 'ceria.css'].map((f) => readFileSync(resolve(__dirname, '../src', f), 'utf8')).join('\n');

function block(selector: string): Record<string, string> {
  const esc = selector.replace(/[[\]'()*.]/g, '\\$&');
  const m = new RegExp(`(^|\\n)${esc}\\s*\\{([^}]*)\\}`).exec(css);
  if (!m) return {};
  const out: Record<string, string> = {};
  for (const d of m[2]!.matchAll(/--([\w-]+):\s*([^;]+);/g)) out[d[1]!] = d[2]!.trim();
  return out;
}

const hex = (h: string) => {
  const v = h.replace('#', '');
  const f = v.length === 3 ? v.split('').map((c) => c + c).join('') : v;
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) / 255);
};
const lum = (h: string) => {
  const [r, g, b] = hex(h).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};

const accents = ['evergreen', 'terracotta', 'ocean', 'lavender', 'mono'];
const modes = ['light', 'dark', 'amoled'] as const;

function palette(accent: string, mode: (typeof modes)[number]) {
  const p = { ...block(':root') };
  if (mode !== 'light') Object.assign(p, block("[data-theme='dark']"));
  if (accent !== 'evergreen') Object.assign(p, block(`[data-accent='${accent}']`));
  if (mode !== 'light' && accent !== 'evergreen') Object.assign(p, block(`[data-theme='dark'][data-accent='${accent}']`));
  if (mode === 'amoled') Object.assign(p, block("[data-theme='dark'][data-amoled]"));
  return p;
}

function ceria(mode: (typeof modes)[number]) {
  const p = { ...palette('evergreen', mode === 'light' ? 'light' : 'dark'), ...block("[data-look='ceria']") };
  if (mode !== 'light') Object.assign(p, block("[data-look='ceria'][data-theme='dark']"));
  if (mode === 'amoled') Object.assign(p, block("[data-look='ceria'][data-theme='dark'][data-amoled]"));
  return p;
}

describe('gaya Ceria', () => {
  for (const m of modes) {
    it(`tinta terbaca di semua blok warna · ${m}`, () => {
      const p = ceria(m);
      const bad = ['mint', 'coral', 'peach', 'blue', 'mint-l', 'peach-l', 'blue-l', 'coral-l'].filter((k) => !(ratio(p['ink-c']!, p[k]!) >= 7));
      expect(bad).toEqual([]);
    });
  }
});

describe('kontras warna', () => {
  for (const a of ['ceria', ...accents]) {
    for (const m of modes) {
      it(`${a} · ${m}`, () => {
        const p = a === 'ceria' ? ceria(m) : palette(a, m);
        const checks: [string, string, string, number][] = [
          ['teks di latar', p.text!, p.bg!, 7],
          ['teks di kartu', p.text!, p.surface!, 7],
          ['teks redup di kartu', p.muted!, p.surface!, 4.5],
          ['teks samar di kartu', p.faint!, p.surface!, 4.5],
          ['teks redup di latar', p.muted!, p.bg!, 4.5],
          ['tombol utama', p['on-primary']!, p.primary!, 4.5],
          ['warna utama di kartu (ikon/garis)', p.primary!, p.surface!, 3],
          ['aksen di kartu', p.accent!, p.surface!, 3],
          ['lingkaran centang kosong di kartu', p.control!, p.surface!, 3],
          ['bahaya di kartu', p.danger!, p.surface!, 4.5],
          ['tanggal di kalender, tingkat 2', p.text!, p['heat-2']!, 4.5],
          ['tanggal di kalender, tingkat 3', p.text!, p['heat-3']!, 4.5],
          ['tanggal di kalender, tingkat 4', p['on-heat-4']!, p['heat-4']!, 4.5],
          ['tanggal di kalender, tingkat 5', m === 'light' ? '#fff' : p['on-primary']!, p['heat-5']!, 4.5],
        ];
        for (const [n, f, b] of checks) expect(/^#[0-9a-f]{3,6}$/i.test(f) && /^#[0-9a-f]{3,6}$/i.test(b), n).toBe(true);
        const bad = checks.filter(([, f, b, min]) => ratio(f, b) < min).map(([n, f, b, min]) => `${n}: ${ratio(f, b).toFixed(2)} < ${min} (${f} / ${b})`);
        expect(bad).toEqual([]);
      });
    }
  }
});
