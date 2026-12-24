import { isNative } from './platform';

const toBase64 = (blob: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1] ?? '');
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });

/**
 * Simpan atau bagikan file.
 * Android: tulis ke cache lalu buka lembar Bagikan (unduhan biasa tidak jalan di WebView).
 * Web/desktop: `share` mencoba Web Share dulu; selain itu unduh langsung.
 */
export async function saveFile(name: string, data: Blob, opts: { share?: boolean; title?: string } = {}) {
  if (isNative()) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
    const w = await Filesystem.writeFile({ path: name, data: await toBase64(data), directory: Directory.Cache });
    try {
      await Share.share({ title: opts.title ?? name, files: [w.uri], dialogTitle: opts.title ?? 'Bagikan' });
    } catch (e) {
      // Menutup lembar Bagikan bukan kegagalan.
      if (/cancel/i.test(String((e as Error)?.message))) return 'cancelled' as const;
      throw e;
    }
    return 'shared' as const;
  }
  if (opts.share && typeof navigator !== 'undefined' && navigator.canShare) {
    const file = new File([data], name, { type: data.type });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: opts.title });
        return 'shared' as const;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return 'cancelled' as const;
      }
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return 'downloaded' as const;
}

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  // Cegah formula injection di Excel/Sheets dan kutip bila perlu.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** Baris CSV dengan BOM agar Excel membaca UTF-8 dengan benar. */
export function toCsv(rows: unknown[][]) {
  return `\uFEFF${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
