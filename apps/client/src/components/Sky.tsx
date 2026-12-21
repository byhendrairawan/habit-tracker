import type { Sky } from '../lib/sky';

/**
 * Ilustrasi langit di kartu hero: matahari terbit (pagi), matahari tinggi dan awan (siang),
 * matahari terbenam dan burung (sore), bulan sabit dan bintang berkelip (malam).
 */
export function SkyArt({ sky }: { sky: Sky }) {
  return (
    <svg className={`sky-art sky-${sky}`} viewBox="0 0 400 200" preserveAspectRatio="xMaxYMin meet" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="sky-sun" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#fff3d1" />
          <stop offset=".55" stopColor="#ffd27a" />
          <stop offset="1" stopColor="#ffb24d" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="sky-dusk" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#ffe0b0" />
          <stop offset=".5" stopColor="#ff9a5c" />
          <stop offset="1" stopColor="#ff7a45" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="sky-moon" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#dfe7ff" stopOpacity=".55" />
          <stop offset="1" stopColor="#dfe7ff" stopOpacity="0" />
        </radialGradient>
      </defs>
      {sky === 'dawn' && (
        <g>
          <circle cx="380" cy="0" r="130" fill="url(#sky-sun)" opacity=".5" />
          <circle className="sun-core" cx="378" cy="6" r="30" fill="#ffe3a3" opacity=".85" />
          {Array.from({ length: 6 }, (_, i) => {
            const a = Math.PI / 2 + (i + 0.5) * (Math.PI / 2 / 6);
            return <line key={i} className="ray" x1={378 + Math.cos(a) * 42} y1={6 + Math.sin(a) * 42} x2={378 + Math.cos(a) * 60} y2={6 + Math.sin(a) * 60} stroke="#ffe3a3" strokeOpacity=".35" strokeWidth="3" strokeLinecap="round" />;
          })}
          <path className="cloud c1" d="M250 40h62a12 12 0 0 0-12-12 16 16 0 0 0-30-4 11 11 0 0 0-20 16z" fill="#fff" opacity=".13" />
        </g>
      )}
      {sky === 'day' && (
        <g>
          <circle cx="345" cy="30" r="110" fill="url(#sky-sun)" opacity=".42" />
          <circle className="sun-core" cx="345" cy="34" r="26" fill="#fff2c4" opacity=".85" />
          <path className="cloud c1" d="M230 92h86a16 16 0 0 0-16-16 22 22 0 0 0-42-5 14 14 0 0 0-28 21z" fill="#fff" opacity=".16" />
          <path className="cloud c2" d="M150 46h56a11 11 0 0 0-11-11 15 15 0 0 0-28-3 10 10 0 0 0-17 14z" fill="#fff" opacity=".1" />
        </g>
      )}
      {sky === 'dusk' && (
        <g>
          <circle cx="400" cy="30" r="140" fill="url(#sky-dusk)" opacity=".55" />
          <circle className="sun-core" cx="392" cy="30" r="32" fill="#ffc98a" opacity=".8" />
          <path className="bird b1" d="M300 40q6-6 12 0q6-6 12 0" stroke="#2a1a22" strokeOpacity=".55" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          <path className="bird b2" d="M330 22q4-4 8 0q4-4 8 0" stroke="#2a1a22" strokeOpacity=".45" strokeWidth="2" fill="none" strokeLinecap="round" />
        </g>
      )}
      {sky === 'night' && (
        <g>
          <circle cx="340" cy="46" r="80" fill="url(#sky-moon)" />
          <path d="M352 22a28 28 0 1 0 14 48 22 22 0 0 1-14-48z" fill="#eef2ff" opacity=".92" />
          {[[220, 30, 1.6], [262, 70, 1.2], [300, 20, 1.4], [380, 100, 1.1], [240, 120, 1], [196, 76, 1.3], [390, 20, 1], [286, 130, 1.1], [170, 30, 1], [320, 110, 1.4]].map(([x, y, r], i) => (
            <circle key={i} className="star" cx={x} cy={y} r={r} fill="#fff" style={{ ['--d' as string]: `${(i % 5) * 0.7}s` }} />
          ))}
        </g>
      )}
    </svg>
  );
}
