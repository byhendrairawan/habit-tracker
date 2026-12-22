/** Logo: daun dengan tulang daun berbentuk centang, putih di atas hijau. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false" className="logo">
      <rect width="48" height="48" rx="12" fill="#1e6b47" />
      <path d="M11.5 36.5C9.6 23 18.6 11.5 37.2 10.7c1.1 18.3-10.9 28-25.7 25.8z" fill="#fff" />
      <path d="M17.6 26.6l4.6 4.6 8.6-10.6" fill="none" stroke="#1e6b47" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
