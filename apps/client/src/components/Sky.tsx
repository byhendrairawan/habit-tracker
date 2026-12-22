import type { Sky } from '../lib/sky';

/**
 * Langit di belakang kebun, digambar datar: matahari rendah (pagi), tinggi (siang),
 * hampir terbenam (sore), atau bulan sabit dan bintang (malam). Warna latarnya dari CSS (--sky).
 */
export function SkyArt({ sky }: { sky: Sky }) {
  return (
    <svg className={`sky-art sky-${sky}`} viewBox="0 0 400 200" preserveAspectRatio="xMaxYMid slice" aria-hidden="true" focusable="false">
      {sky === 'dawn' && <circle cx="350" cy="108" r="17" fill="#e79a6c" />}
      {sky === 'day' && <circle cx="350" cy="106" r="15" fill="#f0c04f" />}
      {sky === 'dusk' && <circle cx="346" cy="112" r="21" fill="#d86f4c" />}
      {sky === 'night' && (
        <g transform="translate(0 38)">
          <path d="M352 48a17 17 0 1 0 12 27 14 14 0 0 1-12-27z" fill="#e6ebf6" />
          {[[262, 62, 1.1], [300, 48, 1.3], [318, 92, 1], [232, 90, 1], [382, 100, 1.1], [276, 104, 0.9]].map(([x, y, r], i) => (
            <circle key={i} cx={x} cy={y} r={r} fill="#c9d3e8" />
          ))}
        </g>
      )}
    </svg>
  );
}
