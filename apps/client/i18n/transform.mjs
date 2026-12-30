import { parseSync } from 'vite';

/**
 * Terjemahan saat membangun: teks Indonesia di kode dibungkus _t(...) bila ada di kamus (en.json).
 * Kode tetap ditulis dalam bahasa Indonesia seperti biasa; yang tidak ada di kamus tidak disentuh sama sekali.
 * Template `Hari ${a} dari ${b}` memakai kunci "Hari {0} dari {1}".
 * Kunci berawalan <> hanya berlaku untuk teks di antara tag JSX.
 * Di antara komentar `// i18n-off` dan `// i18n-on` tidak ada yang dibungkus, misalnya kata yang dicocokkan dengan ketikan pengguna.
 */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', middot: '·', times: '×' };
const decode = (s) => s.replace(/&(?:#(\d+)|(\w+));/g, (m, n, w) => (n ? String.fromCodePoint(Number(n)) : ENTITIES[w] ?? m));
const COMPARE = new Set(['===', '!==', '==', '!=', 'in']);
/** Simpul TS yang masih berisi ekspresi biasa; selain ini adalah tipe dan dilewati. */
const TS_EXPR = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression']);

/** Semua teks yang bisa diterjemahkan di satu berkas: { kind, key, start, end, ... }. */
export function findTexts(code, file) {
  const { program, errors } = parseSync(file, code);
  if (errors.length) throw new Error(`${file}: ${errors[0].message}`);
  const out = [];
  const off = [...code.matchAll(/\/\/ i18n-off[^]*?(?:\/\/ i18n-on|$)/g)].map((m) => [m.index, m.index + m[0].length]);
  const visit = (n, parent, slot) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach((x) => visit(x, parent, slot));
    if (typeof n.type !== 'string') return;
    if (n.type.startsWith('TS') && !TS_EXPR.has(n.type)) return;
    switch (n.type) {
      case 'ImportDeclaration': case 'ExportAllDeclaration': case 'ImportExpression': return;
      case 'ExportNamedDeclaration': if (n.source) return; break;
      case 'JSXText': {
        const raw = code.slice(n.start, n.end);
        const core = raw.trim();
        if (core) out.push({ kind: 'jsx', key: decode(core.replace(/\s*\n\s*/g, ' ')), start: n.start + raw.indexOf(core), end: n.start + raw.indexOf(core) + core.length });
        return;
      }
      case 'Literal': {
        if (typeof n.value !== 'string') return;
        const p = parent.type;
        if (((p === 'Property' || p === 'PropertyDefinition') && slot === 'key' && !parent.computed) || (p === 'MemberExpression' && slot === 'property')
          || (p === 'BinaryExpression' && COMPARE.has(parent.operator)) || (p === 'SwitchCase' && slot === 'test') || (p === 'ExpressionStatement')) return;
        out.push({ kind: p === 'JSXAttribute' ? 'attr' : 'str', key: p === 'JSXAttribute' ? decode(n.value) : n.value, ...(p === 'JSXAttribute' && { attr: parent.name.name }), start: n.start, end: n.end });
        return;
      }
      case 'TaggedTemplateExpression': return visit(n.quasi.expressions, n, 'expressions');
      case 'TemplateLiteral': {
        if (parent.type === 'BinaryExpression' && COMPARE.has(parent.operator)) return;
        const key = n.quasis.map((q, i) => q.value.cooked + (i < n.expressions.length ? `{${i}}` : '')).join('');
        out.push({ kind: 'tpl', key, start: n.start, end: n.end, args: n.expressions.map((e) => [e.start, e.end]) });
        return visit(n.expressions, n, 'expressions');
      }
      default:
    }
    for (const k in n) if (k !== 'type' && k !== 'start' && k !== 'end' && k !== 'typeAnnotation' && k !== 'typeArguments') visit(n[k], n, k);
  };
  visit(program, { type: '' }, '');
  return out.filter((x) => !off.some(([a, b]) => x.start >= a && x.start < b));
}

/** Bungkus teks yang ada di kamus. `s` adalah MagicString; mengembalikan jumlah yang dibungkus. */
export function wrapTexts(s, code, file, has) {
  let n = 0;
  for (const x of findTexts(code, file)) {
    const key = JSON.stringify(x.key);
    if (x.kind === 'jsx' && has(`<>${x.key}`)) {
      s.overwrite(x.start, x.end, `{tr$j(${key})}`);
      n++;
      continue;
    }
    if (!has(x.key)) continue;
    n++;
    if (x.kind === 'jsx' || x.kind === 'attr') s.overwrite(x.start, x.end, `{tr$t(${key})}`);
    else if (x.kind === 'str' || !x.args.length) s.overwrite(x.start, x.end, `tr$t(${key})`);
    else {
      // Isi ${...} dibiarkan di tempatnya, karena teks di dalamnya juga bisa ikut dibungkus.
      s.overwrite(x.start, x.args[0][0], `tr$t(${key}, (`);
      for (let i = 1; i < x.args.length; i++) s.overwrite(x.args[i - 1][1], x.args[i][0], '), (');
      s.overwrite(x.args.at(-1)[1], x.end, '))');
    }
  }
  return n;
}

/** Atribut yang terbaca pengguna, langsung atau lewat komponen sendiri. */
const SHOWN = new Set(['aria-label', 'title', 'placeholder', 'alt', 'label', 'sub', 'hint', 'body', 'note']);
/** Sama dalam kedua bahasa, atau memang bukan untuk diterjemahkan. */
const SAME = /^(Habitku|Ctrl K|Tab \/ Shift\+Tab|Aa|Server:|English|Indonesia|Language for this device|Bahasa untuk perangkat ini|Switch to English|Ganti ke bahasa Indonesia|Atomic Habits|James Clear,|Ramadan|Loop Habit Tracker|Health Connect|Filter|PIN|Banda Aceh|Bandar Lampung|Palangka Raya|Tangerang Selatan|Tanjung Selor|Target Value|Figtree Variable|Cormorant Variable|Atkinson Hyperlegible.*|Instrument Serif)$/;
/** Selektor CSS, kelas, alur SVG, dan alamat. */
const CODE = /^M\d|^[\w-]+(\{\d\})+$|[[\]<>=;@]|https?:|^\/|cubic-bezier|px|^(HTTP|Bearer) |^[A-Z0-9]+-[A-Z0-9]+$|:\{\d\}|srgb|^\w+\(-?\d* ?\{|calc\(|^ [\w-]+$|^ clean open$|^wd |^wk |^avoid $|^locked idle$|^\.?[\w-]+, |^\(\w+-|^\(pointer|^X{5}-|^(habit name|suasana hati)$|^\{0\} [KM]B$|\.(json|csv|png)$|sans-serif|\|\{\d\}|^(sync-badge|toast|st-chip|medal|sync-line|focus|menu-wrap|sky-art|story|plant|glyph-text|heat|mg-day|tile|delta|icon-btn|btn ghost|chip cat-filter|medal-wrap|habit-row) ?|^(bn w|wkr w|md num|coin num|group pn|rg |ce |span )\{|^\.d-hero \.rg$|^\.rg \.a$|^(Android|Web) ·/;

/** Teks yang tampak untuk pengguna tetapi belum ada di kamus. Dipakai uji supaya teks baru tidak lupa diterjemahkan. */
export function unread(texts, dict) {
  return texts.filter((x) => {
    if (x.key in dict || `<>${x.key}` in dict || SAME.test(x.key) || !/[a-z]{2}/i.test(x.key.replace(/\{\d\}/g, ''))) return false;
    if (x.kind === 'jsx') return true;
    if (x.kind === 'attr') return SHOWN.has(x.attr) && !CODE.test(x.key);
    // Teks satu kata terlalu mirip id untuk ditebak; kalimat Indonesia hampir selalu berisi spasi.
    return / /.test(x.key) && !CODE.test(x.key);
  }).map((x) => x.key);
}
