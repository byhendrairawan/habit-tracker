import MagicString from 'magic-string';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { wrapTexts } from './transform.mjs';

const DICT = new URL('./en.json', import.meta.url);
const RUNTIME = fileURLToPath(new URL('../src/lib/i18n.ts', import.meta.url));
const SOURCE = /\/(?:apps\/client|packages\/core)\/src\/.+\.tsx?$/;

/** Plugin Vite: bungkus teks Indonesia yang ada di kamus, di aplikasi dan di paket core. */
export default function i18n() {
  const has = (k) => Object.hasOwn(dict, k);
  let dict = {};
  return {
    name: 'i18n',
    enforce: 'pre',
    buildStart() {
      dict = JSON.parse(readFileSync(DICT, 'utf8'));
    },
    transform(code, id) {
      const file = id.split('?')[0].replaceAll('\\', '/');
      if (!SOURCE.test(file) || file.endsWith('/lib/i18n.ts')) return null;
      const s = new MagicString(code);
      if (!wrapTexts(s, code, basename(file), has)) return null;
      s.prepend(`import { _j as tr$j, _t as tr$t } from ${JSON.stringify(RUNTIME)};`);
      return { code: s.toString(), map: s.generateMap({ hires: true }) };
    },
  };
}
