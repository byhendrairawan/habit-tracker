# Habitku

Aplikasi pelacak kebiasaan lintas platform: **Android**, **Windows**, **Linux (Mint/Ubuntu)**, dan **Web**, dengan satu basis kode dan sinkronisasi data antar perangkat.

| Platform | Teknologi | Paket |
|---|---|---|
| Web / PWA | React + Vite | Disajikan oleh server (Docker) |
| Android | Capacitor 9 | `.apk` / `.aab` |
| Windows | Electron 45 | Installer NSIS `.exe` |
| Linux Mint | Electron 45 | `.deb` dan `.AppImage` |
| Server | Node 24 + Fastify + SQLite | Image Docker |

## Struktur

```
packages/core   Logika domain murni: jadwal, streak, statistik, validasi, aturan sinkron (LWW)
apps/client     Antarmuka React responsif (HP, tablet, desktop) + proyek Android (Capacitor)
apps/server     REST API: autentikasi, sinkronisasi, ekspor, hapus akun; juga menyajikan web
apps/desktop    Pembungkus Electron untuk Windows & Linux
e2e             Uji end-to-end HP ↔ komputer: sinkron, fitur, pemasangan QR & cadangan, tampilan minggu & libur (Chrome headless)
docs            Dokumen SDLC
```

## Mulai cepat (pengembangan)

```bash
nvm use            # Node 24
npm install
npm run dev:server # API di http://localhost:8787
npm run dev        # Web di http://localhost:5173 (proxy /api ke server)
```

## Pengujian

```bash
npm test           # unit + API + UI (vitest)
npm run build
STATIC_DIR=apps/client/dist JWT_SECRET=$(openssl rand -hex 32) node apps/server/dist/index.js &
npm run e2e        # butuh Google Chrome (CHROME_PATH)
```

## Build rilis

```bash
npm run desktop:linux   # apps/desktop/release/*.AppImage, *.deb
npm run desktop:win     # di Windows: apps/desktop/release/HabitTracker-Setup-*.exe
npm run android:apk     # butuh Android SDK + JDK 21
docker compose up -d    # server + web (set JWT_SECRET)
```

### Nama lama yang sengaja dipertahankan

Aplikasi ini dulu bernama Habit Tracker. ID aplikasi (`id.habittracker.*`), kunci `habit-tracker:*`, folder data dan cadangan `Habit Tracker`, nama berkas pemasang, serta nama paket dan folder `.deb` tidak ikut berganti. Mengubahnya membuat data lama tidak terbaca atau pembaruan otomatis putus.

Logo: ubah bentuknya di `apps/client/scripts/ikon.mjs` dan `apps/client/src/components/Art.tsx`, lalu jalankan skrip itu untuk membuat semua ukuran ikon.

### Rilis

Repo ini privat, jadi pemasang diterbitkan di repo publik [habit-tracker-unduhan](https://github.com/byhendrairawan/habit-tracker-unduhan), tempat aplikasi mengambil pembaruannya. Repo itu hanya menerima isi pemasang yang sudah jadi (tanpa peta sumber) dan tidak memerlukan token maupun secret.

1. `deploy/unduhan/apk.sh <versi> HabitTracker.apk` membangun dan menandatangani APK (kunci alias `habit` lewat env).
2. `node deploy/unduhan/kemas.mjs <folder> HabitTracker.apk` menyiapkan paket; dorong isi folder itu sebagai cabang `paket` di repo unduhan.
3. Jalankan workflow **Rilis** di sana dengan nomor versi. Workflow menguji pembaruan sungguhan di Windows dan Linux, membangun pemasang, lalu menerbitkannya bila `terbitkan` dinyalakan.
   Bila APK belum bisa ditandatangani, nyalakan juga `tanpa_apk`: Windows dan Linux terbit, aplikasi Android menganggap rilis itu belum ada. APK yang menyusul diunggah ke rilis yang sama dengan nama `HabitTracker.apk`.

Bila `deploy/unduhan/.github` berubah, salin juga ke `main` di repo unduhan. Bila kunci APK hilang atau diganti, APK lama harus dicopot satu kali; ini berlaku untuk APK sampai v1.7.0.

## Konfigurasi server

| Variabel | Keterangan |
|---|---|
| `JWT_SECRET` | Wajib di production, ≥ 32 karakter acak |
| `PORT` | Default 8787 |
| `DB_PATH` | Lokasi file SQLite, default `./data/habits.db` |
| `DATABASE_URL` | Opsional: `postgres://...` untuk memakai Postgres (mis. Supabase) alih-alih SQLite |
| `STATIC_DIR` | Folder build web yang ikut disajikan |
| `RELEASE_NOTES` | Catatan singkat yang tampil saat aplikasi menemukan versi baru (opsional) |
| `RELEASE_URL` | Halaman rilis (https) bila tidak ada tautan per platform (opsional) |
| `DOWNLOAD_ANDROID_URL`, `DOWNLOAD_WINDOWS_URL`, `DOWNLOAD_LINUX_URL` | Tautan unduhan (https) per platform untuk tombol "Unduh" (opsional) |

### Pembaruan di aplikasi

Aplikasi memeriksa versi baru saat dibuka dan setiap 6 jam (Pengaturan › Perbarui otomatis).

- **Windows** (terpasang "hanya untuk saya") dan **AppImage**: rilis GitHub diunduh di latar belakang, dipasang saat jendela tersembunyi, komputer tidak dipakai 5 menit, atau aplikasi ditutup, lalu dibuka lagi. Tidak pernah memutus dialog, tulisan, atau pengingat yang segera berbunyi.
- **Windows "semua pengguna"** dan **.deb**: diunduh sendiri, tetapi sistem meminta izin admin, jadi dipasang lewat tombol *Pasang*.
- **Android**: APK diunduh sendiri. Android 12+ memasangnya saat aplikasi di latar belakang setelah izin "pasang aplikasi tidak dikenal" diberikan satu kali; versi lebih lama menampilkan dialog sistem.
- **Web**: memuat ulang; versi dibaca dari `GET /api/app/latest`, jadi deploy server bersama rilis.

Rilis harus memuat `latest.yml`, `latest-linux.yml`, dan `*.blockmap` (dibuat workflow **Rilis**). Uji: `node e2e/desktop-update.mjs build`, lalu `run`.

### Notifikasi

- **Pengingat kebiasaan** pada jam yang diatur di tiap kebiasaan.
- **Ringkasan harian** pada jam pilihan, berisi jumlah kebiasaan yang belum dicentang.
- **Perayaan capaian** untuk streak 3, 7, 14, 21, 30, 50, 100, 200, 365 dan hari sempurna.

Di Android notifikasi dijadwalkan sistem (tetap muncul saat aplikasi ditutup dan setelah HP dinyalakan ulang). Pengingat yang jamnya bergeser tiap hari (waktu salat, sahur, berbuka, ringkasan harian) dipasang 35 hari ke depan selama alarm Android masih muat (paling sedikit 7 hari), kebiasaan berjadwal fleksibel 14 hari. Bila aplikasi tidak dibuka selama itu, malam sebelum hari terakhir muncul pengingat "Buka Habitku sebentar"; membukanya memasang jadwal baru.

Di Windows, Linux, dan web notifikasi muncul selama aplikasi terbuka. Aplikasi komputer tetap berjalan di system tray saat jendelanya ditutup; nyalakan "Jalankan saat komputer menyala" di Pengaturan agar pengingat tetap jalan setelah komputer dinyalakan ulang.

Aplikasi Android butuh server **HTTPS** (WebView Capacitor memblokir HTTP biasa). Pasang server di balik reverse proxy TLS (Caddy/Nginx).

Cara memasang server online (Vercel + Supabase gratis, Fly.io, VPS, atau komputer sendiri): [docs/DEPLOY.md](docs/DEPLOY.md).

Dokumentasi lengkap: lihat folder `docs/`.

### Catatan harian (v1.7)

- **Tampilan minggu** di Hari Ini: isi beberapa hari sekaligus dari satu tabel.
- **Libur** 1 sampai 60 hari: kebiasaan terjadwal yang belum diisi ditandai dilewati, jadi streak tidak terputus.
- **Isi dari kalender** di detail kebiasaan, **isi angka langsung**, dan **duplikat** kebiasaan.
- **Jurnal** di Progres: semua catatan dan suasana hati, bisa dicari.

### Penghitung dan tanggal Hijriah (v1.27)

- **Penghitung** untuk kebiasaan yang dihitung satu per satu (zikir 100 kali, push-up, gelas air): menu ⋯ di kartu atau tautan di rincian membuka layar penuh, satu ketukan satu hitungan, getar kecil tiap ketukan dan lebih kuat tiap 10, 33, atau 100 (pilihan disimpan di perangkat). Di komputer Spasi atau Enter menambah, Backspace mengurangi. Layar tetap menyala, hitungan tersimpan sendiri setelah jeda dan saat ditutup, dan pesan sesudahnya punya Urungkan. Tidak ditawarkan untuk kebiasaan sekali centang, bersatuan waktu (pakai timer), berlangkah, Health Connect, atau total mingguan (`canTally` di `lib/checkin.ts`).
- **Tanggal Hijriah** di Pengaturan › Tampilan › Umum (mati bawaannya): tampil di bawah judul Hari Ini, dengan **koreksi** mundur atau maju sampai 2 hari bila penetapan di tempatmu berbeda dari hisab Umm al-Qura (`packages/core/src/hijri.ts`).
- **Tanda puasa sunnah** bersama tanggal Hijriah: Senin, Kamis, Ayyamul Bidh (13-15), Arafah, Tasu'a, dan Asyura. Mulai jam 15.00 puasa besok ikut disebut. Tidak ditandai selama Ramadan, Idulfitri, Iduladha, dan hari Tasyrik.
- Setelan Hijriah ikut tersinkron lewat `prefs` yang sudah ada, jadi server tidak perlu di-deploy. Tidak ada kolom atau data baru.

### Tampilan lebih halus (v1.26)

- **Menu bawah melayang** di HP: bersudut bulat dan berbayang, tidak lagi menempel di tepi layar; isi dan pesan ikut bergeser supaya tidak tertutup.
- **Kartu berlapis**: bayangan dengan garis tepi halus, juga di mode gelap; kartu yang disorot tetikus sedikit terangkat. Tombol utama berkilau tipis, kolom isian punya cincin fokus.
- **Hari Ini**: kebiasaan yang sudah selesai berona warnanya sendiri, dan panel yang lengkap (mis. Pagi 3/3) jadi lencana bercentang.
- **Kontras**: merah hari ini kini 4,5:1 dengan teks putih, hitungan panel lebih jelas di panel berwarna.
- **Perbaikan di HP**: judul Kalender di Bulan tidak terpotong, kotak cari Kebiasaan selebar baris, kategori jadi satu baris yang digeser, pilihan Frekuensi dan Waktu di formulir satu baris, tombol kecil lebih mudah disentuh.
- **Progres**: sisa kotak kebiasaan di baris terakhir berada di tengah. **Kebun**: tepi kanan memudar sebagai tanda bisa digeser.
- Semua fitur dan perilaku tetap sama. Tidak ada perubahan data atau server.

### Health Connect dan Samsung Health (v1.25.1)

- **Hubungkan** di Pengaturan → Lainnya → Health Connect: dialog izin Health Connect langsung muncul untuk langkah, jarak, kalori, tidur, dan olahraga, lalu baris itu menampilkan sumber yang sudah tersambung.
- **Samsung Health**: kalori olahraga yang dicatat Samsung sebagai kalori total kini terbaca di kebiasaan "Kalori aktif" (diambil nilai terbesar per hari, tidak dijumlah dua kali).
- **Pasang / Perbarui** membuka Health Connect di Play Store bila belum terpasang atau perlu diperbarui. **Tarik** memberi tahu bila izin belum lengkap.
- Build Android diperiksa otomatis: izin baca Health Connect lengkap, tanpa izin tulis, dan layar alasan izin untuk Android 13 dan 14+ ada.
- Tidak ada perubahan data atau server.

### Pengaturan baru (v1.25)

- **Menu bagian** di kiri pada jendela 1180px ke atas: ikon, nama, dan keterangan singkat tiap bagian, tetap terlihat saat digulir. Di HP dan jendela sempit menjadi tab berikon di bawah judul.
- **Cari pengaturan**: ketik misalnya "gelap" atau "puasa", lalu Enter; bagiannya terbuka, pengaturannya disorot, dan fokus pindah ke sakelarnya.
- **Kartu berjudul** dengan ikon: Tema & gaya, Umum, Pengingat, Suara & perayaan, dan lainnya. Baris pengaturan seragam (judul dan keterangan di kiri, kontrol di kanan).
- **Zona berbahaya**: Keluar dan Hapus akun dipisah dari tombol Sinkronkan.
- Status izin notifikasi tampil di kartu Pengingat; pilihan gaya dan huruf yang dipakai diberi tanda centang; cincin fokus yang jelas untuk keyboard.
- Semua pengaturan dan artinya tetap sama. Tidak ada perubahan data atau server.

### Aplikasi komputer lebih rapi (v1.24.3)

- **Layar lebar**: pita warna gaya Ceria sampai ke tepi jendela 1920px; Pengaturan dua kolom mulai 1280px (kartu Tampilan dibagi dua).
- **Jendela**: tampil setelah halaman siap dengan warna tema terakhir, jadi tema gelap tidak berkedip terang saat dibuka.
- **Klik kanan**: Potong, Salin, Tempel, Pilih semua di isian dan teks terpilih.
- **Ukuran tampilan**: Ctrl+=, Ctrl+-, Ctrl+0 dan Ctrl+roda tetikus, diingat antar-sesi. Menu Bantuan berisi Pintasan keyboard.
- **Pintasan**: Ctrl+, membuka Pengaturan; T di layar Bulan kembali ke bulan ini.
- Rapi kecil: garis kosong di kartu Mode Ramadan hilang, cincin fokus tombol centang tidak terpotong, label Mulai tetap tampil di laptop 1366px, dialog pintasan lebih mudah dibaca, bilah gulir tipis.
- Tidak ada perubahan data atau server.

### Pengingat salat yang tidak berhenti (v1.24.2)

- Android: pengingat waktu salat, sahur, berbuka, dan ringkasan harian dipasang 35 hari ke depan, bukan 7. Jumlahnya disesuaikan dengan batas 500 alarm per aplikasi.
- Android: pengingat "Buka Habitku sebentar" semalam sebelum jadwal habis, supaya pengingat tidak berhenti tanpa tanda.
- Android: id pengingat salat dan berbuka diganti agar tidak bertabrakan setelah hari ke-10.
- Komputer: pengingat sahur tetap muncul bila pergantian hari diatur setelah jam sahur (misalnya jam 4 atau 5).
- Tidak ada perubahan data atau server.

### Tata letak semua layar lebih rapi (v1.24.1)

- **Progres**: kotak tiap kebiasaan dibagi rata per baris (14 kebiasaan = 7 + 7, bukan 12 + 2), nama sampai dua baris; ringkasan 30 hari sejajar dengan cincinnya; stiker rata-rata di dalam kartu 7 hari; filter kategori turun ke baris berikutnya bila tidak muat.
- **Gaya Ceria**: gelombang warna di atas tiap layar lebih landai dan berhenti di celah di bawah tab atau baris alat (`--band-end` di `ceria.css`).
- **Hari Ini**: panel Pagi/Siang/Malam dua kolom di layar sentuh dan jendela di bawah 1100px; kolom nama tabel 14 hari melebar mengikuti ruang.
- **Bulan**: tabel 31 hari muat tanpa digeser di 760-1039px, kolom nama lebih lebar mulai 1280px, kartu bawah sama tinggi.
- **Kebiasaan**: nama kategori utuh di HP 360px. Diuji di 360-1920px oleh `e2e/layout.e2e.mjs`.
- Tidak ada perubahan data atau server.

### Perbaikan tata letak (v1.24)

- **Jendela komputer sedang** (laptop dan jendela Windows 1280px): panel Pagi, Siang, Malam menjadi dua kolom bila kolom Hari Ini lebih sempit dari 820px, dan empat ringkasan di atas menjadi 2 x 2. Diatur dengan container query `today` di `tata.css`, bukan lebar layar.
- Pesan di pojok kanan bawah tidak lagi menutupi tombol di kaki dialog; dialog memberi ruang selama ada pesan.
- Layar Bulan: tabel 31 hari muat tanpa digeser mulai 1040px; Peringkat, Per minggu, dan Tinjauan bertiga hanya mulai 1280px.
- HP: tab Progres memudar di tepi kanan sebagai tanda bisa digeser; label ringkasan tidak terpotong di tanda hubung.
- "Berikutnya" di Hari Ini mengikuti urutan di layar (Pagi, Siang, Malam, Kapan saja).
- Tidak ada perubahan data atau server.

### Layout dan navigasi baru (v1.23)

- Empat layar: Hari Ini, Bulan, Kebiasaan, Progres. HP memakai bilah bawah, layar lebar memakai menu kiri dan panel rincian. Aturannya di `apps/client/src/tata.css`, dibaca setelah `styles.css` dan sebelum `ceria.css`.
- Mengetuk kartu membuka rincian; lingkaran di kanan yang mencatat.
- Tidak ada perubahan data atau server.

### Kategori Olahraga (v1.23)

- **Kategori bawaan Olahraga** berisi 53 kegiatan dalam tujuh jenis (`SPORTS` di `apps/client/src/lib/ideas.ts`), masing-masing dengan ikon sendiri. Kebugaran kini berisi gerak harian dan pemulihan.
- `SPORT_WORDS` menyimpan sebutan Indonesia dan Inggris tiap olahraga, dipakai untuk menebak ikon dari nama, impor, dan pencarian di Jelajahi.
- Kategori bawaan yang belum pernah diubah mengalah pada kategori buatan pengguna bernama sama.
- Tidak ada data atau kolom baru. Versi lama menampilkan ikon centang untuk ikon baru.

### Gaya tampilan Ceria (v1.22)

- Pengaturan › Tampilan › Gaya tampilan: **Tenang** (bawaan, tidak berubah) atau **Ceria** (krem hangat, satu blok warna per layar, garis tinta tipis, stiker). Tersimpan di `settings.look` dan ikut tersinkron.
- Semua aturannya ada di `apps/client/src/ceria.css`, dibatasi `[data-look='ceria']`. Ceria memakai Poppins dan palet sendiri, jadi pilihan warna aksen disembunyikan selama gaya ini aktif.
- Stiker (`components/Sticker.tsx`) hanya untuk angka milik pengguna, bukan ajakan.
- Widget Android dan gambar rekap yang dibagikan masih memakai warna lama.

### Sepuluh fitur baru (v1.21)

- **Jam pergantian hari** di Pengaturan > Tampilan, untuk yang sering tidur lewat tengah malam.
- **Langkah di dalam kebiasaan:** target = jumlah langkah, dan tiap langkah dicentang sendiri. **Salat per waktu** memakai langkah yang sama, dengan jadwal yang dihitung di perangkat (tanpa API).
- **Mode Ramadan:** puasa, tarawih, khatam, pengingat sahur dan berbuka, dan utang puasa sesudahnya.
- **Teman penyemangat** di Pengaturan > Akun. Teman hanya menerima ringkasan kebiasaan yang dipilih: nama, tujuh hari terakhir, dan streak.
- **Foto di catatan**, diperkecil di perangkat lalu disimpan di IndexedDB dan di server akun. Foto tidak ikut dalam berkas cadangan.
- **Pelacak angka** (berat badan, tabungan, dan lainnya) di Progres > Angka, dan **saran jam pengingat** dari jam centang yang sebenarnya.
- **Android:** pintasan di ikon aplikasi dan widget satu kebiasaan.
- **Bahasa Inggris** di Pengaturan > Tampilan. Kode tetap ditulis dalam bahasa Indonesia; saat membangun, teks yang ada di `apps/client/i18n/en.json` dibungkus otomatis (`i18n/transform.mjs`). Teks baru wajib ditambahkan ke kamus itu, dan `test/i18n.test.tsx` gagal bila ada yang lupa. Kunci berawalan `<>` hanya untuk teks di antara tag, `{0#day|days}` memilih bentuk tunggal atau jamak, dan bagian di antara `// i18n-off` dan `// i18n-on` tidak disentuh.

### Hari Ini lebih cepat dipakai (v1.15)

- **Kartu atas** memuat kemajuan hari ini, persentase minggu ini, dan hari beruntun saja. **Kebun** pindah ke kartu sendiri di bawah daftar.
- **"Kemarin: N belum diisi"** menjadi satu tombol di samping Hari/Minggu/Bulan. Kebiasaan yang terlewat ditandai di barisnya sendiri, tanpa kelompok terpisah.
- **Tombol +** di HP menawarkan Kebiasaan atau Tugas.
- **Kebiasaan baru:** jadwal, waktu, dan pengingat di depan; ikon dan warna di "Opsi lain". Alamat server di halaman Akun dilipat di "Pakai server sendiri".

### Keandalan (v1.14.3)

- **Sesi login** diperpanjang selama perangkat dipakai: jawaban `/api/sync` membawa token baru bila yang lama lebih dari sehari. Bila sesi tetap berakhir (30 hari tidak dipakai, atau dikeluarkan dari perangkat lain), aplikasi menampilkan "Masuk lagi" dan catatan di perangkat tetap ada.
- **Pengingat:** jam pertama meminta izin notifikasi, dan lonceng dicoret bila pengingat mati di perangkat itu. Izin alarm tepat waktu Android diminta sekali lewat tombol; tanpa izin itu dipakai alarm biasa.
- **"Minggu ini" dan penyelesaian 30/90 hari** menghitung hari ini hanya untuk kebiasaan yang sudah selesai (`rateToDate`).
- **Batas masuk:** 20 percobaan per akun tiap 15 menit (tabel `login_tries`, dibuat otomatis saat server mulai), selain batas per alamat. `X-Forwarded-For` hanya dipercaya dari proksi di jaringan sendiri; hosting lain memakai `CLIENT_IP_HEADER`.
- Server tanpa versi web menampilkan petunjuk di `/` untuk QR yang dibuka dengan kamera HP. Deploy server lebih dulu, baru rilis aplikasi.

### Lupa PIN (v1.14.2)

- Pemilik membuat PIN baru tanpa kehilangan data dengan sidik jari, kata sandi akun, atau **kode pemulihan PIN** yang diberikan saat kunci diaktifkan (`apps/client/src/lib/lock.ts`).
- Tanpa bukti itu, perangkat dikosongkan. Catatan terakhir dan semua cadangan di perangkat disandikan (AES-GCM, `apps/client/src/lib/seal.ts`) dan hanya terbuka dengan PIN lama atau kode pemulihannya.
- Kunci menutup aplikasi, bukan berkas. Selama perangkat belum dikosongkan, cadangan di folder Dokumen tetap JSON biasa.

### Perbaikan bug (v1.14.1)

- Hitungan tidak lagi bertambah sendiri saat jawaban sinkron hilang di jalan. Server mengingat kiriman terakhir tiap perangkat di kolom `checkins.op`, yang ditambahkan otomatis saat server mulai.
- Deploy server lebih dulu, baru rilis aplikasi. Aplikasi lama tetap cocok dengan server baru.

### Pustaka kebiasaan dan layar lebih ringkas (v1.14)

- **Jelajahi kebiasaan** (`apps/client/src/lib/ideas.ts`): kebiasaan siap pakai per kategori bawaan (106 saat dirilis), dengan jadwal, jumlah, dan versi kecilnya. Tombol + langsung menambahkan; mengetuk barisnya membuka formulir yang sudah terisi. Kebiasaan awal di sambutan diambil dari daftar yang sama.
- **Saran nama:** formulir menawarkan sampai tiga kebiasaan yang cocok saat nama diketik.
- Dua belas paket (sebelumnya enam) dan 58 ikon (sebelumnya 37). Perangkat dengan versi lama menampilkan ikon centang untuk ikon yang belum dikenalnya.
- Susunan menurut waktu atau kategori di Hari Ini pindah ke menu ⋯. Angka ringkasan di Progres berbagi satu permukaan.
- Tidak ada data atau kolom baru, jadi server lama tetap cocok.

### Tugas berulang, langkah, sasaran, dan tampilan bulan (v1.13)

- **Tugas berulang** (`Task.repeat`): tiap hari, hari kerja, minggu, bulan, atau tahun. Giliran berikutnya dibuat saat tugas dicentang, dengan id `idAwal~TANGGAL`, jadi dua perangkat yang mencentang bersamaan tidak membuat dua salinan. Membatalkan centang menghapus giliran itu.
- **Langkah tugas** (`Task.steps`, maks. 20): daftar kecil di dalam satu tugas.
- **Sasaran total** (`Habit.aim`, `packages/core/src/aim.ts`): misalnya 1.000 halaman sampai Juni. Dihitung sejak sasaran dipasang, tampil di Progres dan detail kebiasaan bersama laju yang dibutuhkan.
- **Jumlah sekali ketuk** (`Habit.step`): bawaannya mengikuti target, 2.000 ml bertambah 250 sekali ketuk.
- **Layar Bulan**: tabel sebulan tiap kebiasaan, peringkat, hasil per minggu, tinjauan, dan kalender berisi suasana hati dan tugas. Panah ← dan → menggeser hari, minggu, atau bulan sesuai layarnya. Pintasan: `1`–`4` untuk Hari Ini, Bulan, Kebiasaan, Progres, dan `/` untuk mencari.
- Dialog, rekap, dan rutinitas dimuat terpisah (`apps/client/src/lib/parts.tsx`) dan diambil di belakang layar setelah layar pertama tampil.
- Deploy server lebih dulu, baru rilis aplikasi: server lama membuang `repeat`, `steps`, `step`, dan `aim`.

### Tugas, catatan hari, paket, dan pencarian (v1.12)

- **Tugas** (`Task`): urusan sekali selesai di bawah daftar kebiasaan, dengan tanggal dan pengingat opsional. Yang belum selesai terbawa ke hari ini. Tidak dihitung dalam persentase dan streak.
- **Catatan hari** (`DayNote`, satu per tanggal): suasana hati satu ketukan dan catatan untuk hari itu, juga tampil di Jurnal.
- **Kebiasaan dan suasana hati** (`packages/core/src/mood.ts`): rata-rata suasana hati pada hari kebiasaan dilakukan dan tidak. Baru tampil bila ada minimal lima hari di tiap sisi dan selisihnya minimal 0,3.
- **Paket kebiasaan** (`apps/client/src/lib/packs.ts`): kumpulan kebiasaan siap pakai, bisa dipilih sebagian.
- **Pencarian**: kebiasaan, tugas, catatan, dan menu. Ctrl+K di komputer, menu ⋯ di Hari Ini pada HP. Tombol G membuat tugas baru.
- Tugas dan catatan hari disimpan di tabel `items` (tanpa migrasi). Deploy server lebih dulu, baru rilis aplikasi; server lama membuat keduanya menunggu di perangkat.

### Rencana, saran target, tinjauan, dan kartu skor (v1.11)

- **Rencana jelas** (`Habit.place`, maks. 60 karakter): bersama pemicu dan jam pengingat menjadi satu kalimat, "Setelah sarapan, saya akan membaca pukul 07:00 di teras".
- **Pasangan** (`Habit.pair`, maks. 60 karakter): "Sambil mendengar podcast", tampil di baris, rutinitas, dan pengingat.
- **Saran target** (`packages/core/src/level.ts`): dari empat minggu terakhir, naik sekitar 10% bila hampir selalu tercapai, turun sekitar 20% bila paling banyak separuhnya. Setelah dijawab (`Habit.tunedAt`) diam empat minggu.
- **Riwayat target** (`Habit.past`): hari lama tetap dinilai dengan target saat itu, jadi mengganti target tidak menghapus streak. Di kode, pakai `targetOn(h, tanggal)` atau `habitOn(h, tanggal)`, bukan `h.target`, untuk tanggal selain hari ini.
- **Tinjauan bulanan** (`Review`, satu per bulan): ditawarkan tiga hari terakhir bulan dan tujuh hari pertama bulan berikutnya, disimpan di Progres, tab Jurnal.
- **Kartu skor** (`ScoreItem`): kegiatan sehari-hari dinilai baik, netral, atau buruk, terpisah dari kebiasaan yang dilacak.
- Tinjauan dan kartu skor disimpan di tabel `items` (tanpa migrasi). Klien menahannya di antrean bila server belum mengenalnya.

### Ide dari Atomic Habits (v1.10)

- **Kembali hari ini:** kebiasaan yang baru bolong satu kali naik ke kelompok sendiri di Hari Ini, supaya tidak bolong dua kali berturut-turut.
- **Versi kecil** (`Habit.mini`, maks. 60 karakter): langkah sekitar dua menit untuk hari sibuk. Disimpan sebagai `CheckIn.mini` dan dihitung selesai.
- **Identitas** (`Habit.identity`, maks. 60 karakter): setiap kali selesai dihitung satu suara (`packages/core/src/atomic.ts`), tampil di Progres.
- **Kutipan** (`apps/client/src/lib/quotes.ts`): lima kutipan pendek James Clear dengan sumber dan teks aslinya, sisanya gagasan dengan kata-kata sendiri dan tidak ditandai sebagai kutipan. Bisa dimatikan di Pengaturan. Bukunya berhak cipta, jadi jangan menambah kutipan panjang atau yang belum dicek sumbernya.
- Server perlu di-deploy sebelum aplikasi: server lama membuang field baru.

### Rutinitas, pemicu, jeda, dan kekuatan (v1.9)

- **Rutinitas:** tombol "Mulai" di kelompok waktu menuntun kebiasaan yang tersisa satu per satu.
- **Pemicu** (`Habit.cue`, maks. 60 karakter): "Setelah sarapan", tampil di baris dan di isi pengingat.
- **Jeda satu kebiasaan** (`Habit.pausedUntil`, maks. 90 hari): hari jeda disimpan sebagai nilai dilewati, jadi streak tidak putus dan pengingat diam. Libur (v1.7) tetap berlaku untuk semua kebiasaan.
- **Kekuatan** (`packages/core/src/strength.ts`): rata-rata berbobot yang turun perlahan, sehingga satu hari terlewat tidak menghapus kemajuan.
- **Rekap tahun** ditawarkan 15 Desember sampai 10 Januari; selebihnya ada di menu Hari Ini.
- Tab Progres dan Pengaturan tersimpan di alamat, mis. `#progres/grafik` dan `#pengaturan/akun`.

### Perangkat, cadangan, dan keamanan (v1.5)

- **Tambah perangkat tanpa sandi**: Pengaturan › Akun › Tambah perangkat menampilkan QR + kode 8 karakter (berlaku 5 menit, sekali pakai). HP memindai QR; komputer/browser mengetik kodenya. QR berisi `https://server/#pasang=KODE`, jadi kamera HP biasa juga membuka versi web dan langsung masuk.
- **Perangkat masuk**: daftar sesi per perangkat; cabut satu atau semua yang lain. Ganti kata sandi mengeluarkan perangkat lain.
- **Kode pemulihan**: server tidak mengirim email; 8 kode sekali pakai untuk mengganti kata sandi yang terlupa.
- **Cadangan otomatis** harian/mingguan (14 terakhir): Windows/Linux di `Dokumen/Habit Tracker/Cadangan`, Android di `Documents/HabitTracker` (atau folder data aplikasi), web di penyimpanan browser. Pulihkan dari daftar; keadaan sebelum pulih dicadangkan dulu.
- **Titik pemulihan server**: salinan harian (gzip) selama 30 hari, dibuat otomatis saat sinkron pertama tiap hari.
- **Kunci aplikasi**: PIN (hash PBKDF2, lokal per perangkat) + sidik jari/wajah di Android.
- **Health Connect** (Android): kebiasaan bisa dicentang otomatis dari langkah, jarak, kalori aktif, tidur, mindfulness, atau olahraga. Hanya izin baca yang diminta. Sambungkan lewat **Pengaturan → Lainnya → Health Connect → Hubungkan**. Data Samsung Health masuk lewat Health Connect (langkah, jarak dan kalori olahraga, olahraga, tidur; kalori olahraga Samsung dihitung sebagai "Kalori aktif"). Samsung Health tidak mengirim mindfulness.
- **Impor** dari cadangan Loop Habit Tracker (`.zip` / `Habits.csv`) atau CSV umum (kolom tanggal, kebiasaan, nilai).
- **Sinkron setelan** (nama, tema, aksen, gaya huruf, ukuran teks, notifikasi) dan **gabung hitungan**: penambahan offline di dua perangkat dijumlahkan, bukan saling menimpa.
