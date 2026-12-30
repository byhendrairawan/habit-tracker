/** Logo: dua daun tunas yang membentuk tanda centang. Bentuk yang sama ada di scripts/ikon.mjs. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false" className="logo">
      <rect width="48" height="48" rx="11" className="logo-bg" fill="#1e6b47" />
      <g transform="translate(0 .25)">
        <path d="M20,37.5C12.2,34.6 8.2,29.2 8,21.2C15.8,23.2 20.4,29 20,37.5z" className="leaf-a" fill="#a9d6b8" />
        <path d="M20,37.5C19.3,23.2 26.4,13.2 40,10C40.6,24.2 33.6,34.2 20,37.5z" className="leaf-b" fill="#fff" />
      </g>
    </svg>
  );
}
