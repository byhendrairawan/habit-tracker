// Huruf dibundel offline, hanya subset Latin (bahasa Indonesia & nama berlogat Latin-1)
// agar paket web/APK/desktop tidak membawa subset Kiril/Vietnam yang tidak dipakai.
import jakarta from '@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2?url';
import atkinson from '@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2?url';
import serif from '@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2?url';
import serifItalic from '@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2?url';
// Poppins untuk gaya Ceria; baru diunduh browser saat gaya itu dipakai.
import poppins400 from '@fontsource/poppins/files/poppins-latin-400-normal.woff2?url';
import poppins500 from '@fontsource/poppins/files/poppins-latin-500-normal.woff2?url';
import poppins600 from '@fontsource/poppins/files/poppins-latin-600-normal.woff2?url';
import poppins700 from '@fontsource/poppins/files/poppins-latin-700-normal.woff2?url';

const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const face = (family: string, url: string, weight: string, style = 'normal') =>
  `@font-face{font-family:'${family}';font-style:${style};font-display:swap;font-weight:${weight};src:url(${url}) format('woff2');unicode-range:${LATIN}}`;

const css = [
  face('Plus Jakarta Sans Variable', jakarta, '200 800'),
  face('Atkinson Hyperlegible Next Variable', atkinson, '200 800'),
  face('Poppins', poppins400, '400'),
  face('Poppins', poppins500, '500'),
  face('Poppins', poppins600, '600'),
  face('Poppins', poppins700, '700'),
  face('Instrument Serif', serif, '400'),
  face('Instrument Serif', serifItalic, '400', 'italic'),
].join('\n');

const el = document.createElement('style');
el.dataset.fonts = '';
el.textContent = css;
document.head.appendChild(el);
