import type { Sky } from '../lib/sky';

const STARS = [[262, 100, 1.1], [300, 88, 1.3], [322, 116, 1], [228, 112, 1], [386, 128, 1.1], [276, 128, 0.9], [196, 96, 0.9], [150, 108, 1]] as const;

/**
 * Pemandangan di belakang kebun, digambar datar: matahari atau bulan sesuai jam, awan, dan dua lapis bukit.
 * Semua warna dari CSS (--sun, --cloud, --hill-1, --hill-2) sehingga ikut waktu dan tema.
 * Gambar berpatok di kanan bawah; bukit rendah di kiri agar teks ringkasan tetap di atas langit polos.
 */
export function SkyArt({ sky }: { sky: Sky }) {
  return (
    <svg className={`sky-art sky-${sky}`} viewBox="0 0 400 200" preserveAspectRatio="xMaxYMax slice" aria-hidden="true" focusable="false">
      {sky === 'dawn' && <circle cx="318" cy="134" r="18" fill="var(--sun)" />}
      {sky === 'day' && <circle cx="350" cy="112" r="15" fill="var(--sun)" />}
      {sky === 'dusk' && <circle cx="306" cy="140" r="21" fill="var(--sun)" />}
      {sky === 'night' ? (
        <>
          <path d="M352 96a17 17 0 1 0 12 27 14 14 0 0 1-12-27z" fill="var(--sun)" />
          {STARS.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill="var(--cloud)" />)}
        </>
      ) : (
        <g fill="var(--cloud)">
          <path d="M226 122a7 7 0 0 1 6-10 10 10 0 0 1 18-2 7 7 0 0 1 9 12z" />
          <path d="M368 134a5 5 0 0 1 4-7 8 8 0 0 1 14-1 5 5 0 0 1 6 8z" />
        </g>
      )}
      <path d="M0 176C60 168 110 160 170 158s90-26 140-22 60 18 90 14v50H0z" fill="var(--hill-1)" />
      <path d="M0 184c50-10 100-4 150-6s90 2 140-10 80-8 110-4v36H0z" fill="var(--hill-2)" />
    </svg>
  );
}
