import { useId } from 'react';

/** Logo: daun dengan tulang daun berbentuk centang, di atas ubin hijau zamrud bergradasi. */
export function Logo({ size = 40 }: { size?: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false" className="logo">
      <defs>
        <linearGradient id={`lg${id}`} x1="6" y1="2" x2="42" y2="46" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2F8F62" />
          <stop offset="1" stopColor="#0F3B29" />
        </linearGradient>
        <radialGradient id={`lh${id}`} cx="14" cy="8" r="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fff" stopOpacity=".28" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`ll${id}`} x1="12" y1="36" x2="36" y2="10" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F4E7C8" />
          <stop offset="1" stopColor="#FFFFFF" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill={`url(#lg${id})`} />
      <rect width="48" height="48" rx="13" fill={`url(#lh${id})`} />
      <rect x=".5" y=".5" width="47" height="47" rx="12.5" fill="none" stroke="#fff" strokeOpacity=".14" />
      <path d="M11.5 36.5C9.6 23 18.6 11.5 37.2 10.7c1.1 18.3-10.9 28-25.7 25.8z" fill={`url(#ll${id})`} />
      <path d="M17.6 26.6l4.6 4.6 8.6-10.6" fill="none" stroke="#17533A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Ilustrasi keadaan kosong: tunas dalam pot dengan busur matahari. */
export function SproutArt() {
  return (
    <svg className="empty-art" width="168" height="132" viewBox="0 0 168 132" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="sa-sun" x1="84" y1="10" x2="84" y2="90" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--accent)" stopOpacity=".55" />
          <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="sa-pot" x1="60" y1="84" x2="108" y2="124" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--primary)" />
          <stop offset="1" stopColor="var(--primary-deep)" />
        </linearGradient>
      </defs>
      <circle cx="84" cy="70" r="58" fill="url(#sa-sun)" />
      <circle cx="84" cy="70" r="40" fill="none" stroke="var(--accent)" strokeOpacity=".35" strokeDasharray="2 6" strokeLinecap="round" />
      <path d="M84 86V52" stroke="var(--primary-deep)" strokeWidth="3" strokeLinecap="round" />
      <path d="M84 66c0-12-8-20-24-20 0 12 8 20 24 20z" fill="var(--primary)" />
      <path d="M84 58c0-11 7-18 21-18 0 11-7 18-21 18z" fill="var(--primary-strong)" />
      <path d="M84 66C76 60 68 54 62 48" stroke="var(--surface)" strokeOpacity=".5" strokeWidth="1.5" strokeLinecap="round" fill="none" />
      <path d="M56 84h56l-6 34a6 6 0 0 1-6 5H68a6 6 0 0 1-6-5z" fill="url(#sa-pot)" />
      <rect x="52" y="80" width="64" height="10" rx="5" fill="var(--primary-strong)" />
      <path d="M64 100h40" stroke="var(--surface)" strokeOpacity=".18" strokeWidth="2" strokeLinecap="round" />
      <circle cx="34" cy="40" r="3" fill="var(--accent)" opacity=".7" />
      <circle cx="136" cy="30" r="2" fill="var(--accent)" opacity=".6" />
      <circle cx="128" cy="96" r="2.5" fill="var(--primary)" opacity=".35" />
    </svg>
  );
}
