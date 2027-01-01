import { useId, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon';

export type SettingsTab = 'tampilan' | 'akun' | 'notifikasi' | 'cadangan' | 'lainnya';

/** Satu pengaturan yang bisa dicari: kunci (data-set di layar), bagian, judul, dan kata lain yang mungkin diketik. */
export interface SettingEntry { key: string; tab: SettingsTab; title: string; words?: string; when?: string }

/**
 * Daftar pengaturan untuk kotak cari. Judulnya sama dengan judul baris di layar, jadi ikut berganti bahasa.
 * `when` menandai pengaturan yang hanya ada di keadaan tertentu (lihat Settings).
 */
export const SETTINGS_INDEX: SettingEntry[] = [
  { key: 'look', tab: 'tampilan', title: 'Gaya tampilan', words: 'tenang ceria desain' },
  { key: 'theme', tab: 'tampilan', title: 'Tema', words: 'gelap terang mode malam' },
  { key: 'accent', tab: 'tampilan', title: 'Warna aksen', words: 'warna hijau biru ungu' },
  { key: 'font', tab: 'tampilan', title: 'Gaya huruf', words: 'font huruf tulisan' },
  { key: 'size', tab: 'tampilan', title: 'Ukuran teks', words: 'besar kecil huruf' },
  { key: 'amoled', tab: 'tampilan', title: 'Hitam pekat (AMOLED)', words: 'hitam baterai oled gelap' },
  { key: 'name', tab: 'tampilan', title: 'Nama panggilan', words: 'nama sapaan' },
  { key: 'lang', tab: 'tampilan', title: 'Bahasa', words: 'bahasa inggris english' },
  { key: 'daystart', tab: 'tampilan', title: 'Hari berganti jam', words: 'tengah malam begadang' },
  { key: 'quotes', tab: 'tampilan', title: 'Kutipan Atomic Habits', words: 'kutipan motivasi' },
  { key: 'hijri', tab: 'tampilan', title: 'Tanggal Hijriah', words: 'hijriah islam kalender bulan arab puasa sunnah senin kamis ayyamul bidh arafah asyura' },
  { key: 'shortcuts', tab: 'tampilan', title: 'Pintasan keyboard', words: 'tombol papan ketik', when: 'pointer' },
  { key: 'account', tab: 'akun', title: 'Akun & sinkronisasi', words: 'masuk daftar sinkron email' },
  { key: 'tools', tab: 'akun', title: 'Tambah perangkat', words: 'kode qr perangkat sandi', when: 'auth' },
  { key: 'buddies', tab: 'akun', title: 'Teman penyemangat', words: 'teman undangan', when: 'auth' },
  { key: 'danger', tab: 'akun', title: 'Hapus akun', words: 'keluar logout hapus', when: 'auth' },
  { key: 'reminders', tab: 'notifikasi', title: 'Pengingat kebiasaan', words: 'notifikasi alarm' },
  { key: 'summary', tab: 'notifikasi', title: 'Ringkasan harian', words: 'notifikasi jam' },
  { key: 'autostart', tab: 'notifikasi', title: 'Jalankan saat komputer menyala', words: 'tray mulai otomatis', when: 'autostart' },
  { key: 'sound', tab: 'notifikasi', title: 'Suara centang', words: 'bunyi' },
  { key: 'milestones', tab: 'notifikasi', title: 'Rayakan capaian', words: 'streak konfeti' },
  { key: 'salat', tab: 'notifikasi', title: 'Jadwal salat', words: 'salat kota waktu adzan', when: 'salat' },
  { key: 'backup', tab: 'cadangan', title: 'Cadangan otomatis', words: 'cadangan pulihkan' },
  { key: 'export', tab: 'cadangan', title: 'Ekspor & impor', words: 'ekspor impor json csv excel' },
  { key: 'migrate', tab: 'cadangan', title: 'Pindah dari aplikasi lain', words: 'loop impor' },
  { key: 'lock', tab: 'lainnya', title: 'Kunci aplikasi', words: 'pin sidik jari keamanan' },
  { key: 'health', tab: 'lainnya', title: 'Health Connect', words: 'langkah tidur olahraga' },
  { key: 'ramadan', tab: 'lainnya', title: 'Mode Ramadan', words: 'puasa sahur berbuka tarawih' },
  { key: 'update', tab: 'lainnya', title: 'Pembaruan', words: 'versi perbarui update' },
  { key: 'autoupdate', tab: 'lainnya', title: 'Perbarui otomatis', words: 'versi update' },
];

/** Huruf kecil tanpa tanda aksen, supaya "salat" dan "Salát" sama. */
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Pengaturan yang cocok dengan semua kata yang diketik, yang judulnya cocok di depan. */
export function searchSettings(q: string, entries: SettingEntry[], tabLabel: (t: SettingsTab) => string) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return entries
    .map((e) => {
      const title = norm(e.title);
      const all = `${title} ${norm(e.words ?? '')} ${norm(tabLabel(e.tab))}`;
      if (!words.every((w) => all.includes(w))) return null;
      return { e, rank: title.startsWith(words[0]!) ? 0 : words.every((w) => title.includes(w)) ? 1 : 2 };
    })
    .filter((x): x is { e: SettingEntry; rank: number } => !!x)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 8)
    .map((x) => x.e);
}

/** Kotak cari pengaturan dengan daftar hasil; panah atas/bawah memilih, Enter membuka. */
export function SettingsSearch({ entries, tabLabel, onGo }: { entries: SettingEntry[]; tabLabel: (t: SettingsTab) => string; onGo: (e: SettingEntry) => void }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const list = useId();
  const input = useRef<HTMLInputElement>(null);
  const results = useMemo(() => searchSettings(q, entries, tabLabel), [q, entries, tabLabel]);
  const shown = open && q.trim().length > 0;
  const go = (e: SettingEntry) => {
    setQ('');
    setOpen(false);
    onGo(e);
  };
  return (
    <div className="set-search" role="search">
      <Icon name="search" size={18} />
      <input
        ref={input} type="search" value={q} placeholder="Cari pengaturan" aria-label="Cari pengaturan" autoComplete="off" spellCheck={false}
        role="combobox" aria-expanded={shown} aria-controls={list} aria-autocomplete="list"
        aria-activedescendant={shown && results[active] ? `${list}-${results[active].key}` : undefined}
        onChange={(e) => { setQ(e.target.value); setActive(0); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && results.length) { e.preventDefault(); setOpen(true); setActive((a) => (a + 1) % results.length); }
          else if (e.key === 'ArrowUp' && results.length) { e.preventDefault(); setActive((a) => (a - 1 + results.length) % results.length); }
          else if (e.key === 'Enter' && shown && results[active]) { e.preventDefault(); go(results[active]); }
          else if (e.key === 'Escape' && q) { e.preventDefault(); e.stopPropagation(); setQ(''); }
        }}
      />
      {shown && (
        <ul className="set-results" id={list} role="listbox" aria-label="Hasil pencarian pengaturan">
          {results.length ? results.map((r, i) => (
            <li
              key={r.key} id={`${list}-${r.key}`} role="option" aria-selected={i === active} className={i === active ? 'on' : ''}
              onMouseDown={(e) => { e.preventDefault(); go(r); }} onMouseEnter={() => setActive(i)}
            >
              <strong>{r.title}</strong><small>{tabLabel(r.tab)}</small>
            </li>
          )) : <li className="set-none" role="presentation">Tidak ada pengaturan yang cocok</li>}
        </ul>
      )}
    </div>
  );
}
