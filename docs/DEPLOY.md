# Memasang server sinkronisasi

Server (`apps/server`) menyimpan akun dan data kebiasaan agar HP, laptop, dan web saling sinkron.
Pilih salah satu cara di bawah. Semua memberi alamat **HTTPS** (wajib untuk aplikasi Android).

| Cara | Biaya | Database | Catatan |
|---|---|---|---|
| **Vercel + Supabase** (dipakai) | Gratis | Postgres Supabase | Selalu online, tanpa server yang dirawat |
| Fly.io | ± US$3/bulan | SQLite di volume | `fly.toml` di root repo |
| VPS + Caddy | ± Rp50–80 rb/bulan | SQLite | `deploy/vps/` |
| Komputer sendiri + Cloudflare Tunnel | Gratis | SQLite | `deploy/rumah/`, sinkron hanya saat PC menyala |

Server memilih database dari variabel lingkungan: `DATABASE_URL=postgres://...` memakai Postgres,
selain itu file SQLite di `DB_PATH`.

## Vercel + Supabase

**Server yang sedang berjalan:** `https://habit-tracker-sync.vercel.app` (proyek Vercel `habit-tracker-sync`, region `sin1`;
database = skema `habit` milik user `habit_app` di proyek Supabase *catatku*, region Singapura, pooler
`aws-1-ap-southeast-1.pooler.supabase.com:6543`). Proyek Vercel ini belum terhubung ke GitHub, jadi perubahan server
belum ter-deploy otomatis: hubungkan repo di Vercel > Settings > Git (setelah aplikasi Vercel di GitHub diberi akses ke repo ini)
agar setiap push ke `main` langsung ter-deploy.

Langkah memasang dari awal:

1. **Database.** Di proyek Supabase, buat skema dan user khusus (SQL Editor):

   ```sql
   CREATE SCHEMA habit;
   CREATE ROLE habit_app LOGIN PASSWORD '<sandi-acak-panjang>';
   GRANT USAGE, CREATE ON SCHEMA habit TO habit_app;
   ALTER ROLE habit_app SET search_path = habit;
   ```

   Tabel dibuat otomatis oleh server saat pertama jalan (milik `habit_app`, RLS aktif, tidak terbuka lewat Data API).
2. **Alamat database** (pooler mode transaksi, port 6543):
   `postgres://habit_app.<project-ref>:<sandi>@aws-<n>-<region>.pooler.supabase.com:6543/postgres`
   (host pooler bisa dilihat di Supabase > Connect).
3. **Vercel.** Impor repo ini (root direktori = root repo; `vercel.json` sudah mengatur build, fungsi `/api`, dan region `sin1`).
   Isi Environment Variables (Production):
   - `DATABASE_URL` = alamat langkah 2
   - `JWT_SECRET` = `openssl rand -hex 32`
   - opsional: `RELEASE_URL`, `DOWNLOAD_ANDROID_URL`, `DOWNLOAD_WINDOWS_URL`, `DOWNLOAD_LINUX_URL`
4. Cek `https://<proyek>.vercel.app/api/health` → `{"ok":true,...}`.
5. Di aplikasi: **Pengaturan > Sinkronisasi > Alamat server** isi `https://<proyek>.vercel.app`.
   Agar build Android/desktop berikutnya langsung memakai server ini, set variabel repo GitHub
   `DEFAULT_SERVER_URL` ke alamat yang sama.

Catatan: proyek Supabase gratis dijeda bila 7 hari tanpa aktivitas; pemakaian harian membuatnya tetap aktif.
Bila terjeda, aktifkan lagi dari dasbor Supabase (data tidak hilang). Data di HP tetap aman selama server
tidak bisa dihubungi dan tersinkron begitu server aktif kembali.

## Fly.io

```bash
fly launch --no-deploy --copy-config   # sekali, pakai fly.toml yang ada
fly volumes create habit_data --region sin --size 1
fly secrets set JWT_SECRET=$(openssl rand -hex 32)
fly deploy
```

## VPS + Caddy

Arahkan record A domain ke IP VPS, lalu:

```bash
cd deploy/vps && cp .env.example .env   # isi DOMAIN dan JWT_SECRET
docker compose up -d --build
```

## Komputer sendiri + Cloudflare Tunnel

Buat tunnel di Cloudflare Zero Trust (Networks > Tunnels), public hostname diarahkan ke `http://habit:8787`, lalu:

```bash
cd deploy/rumah && cp .env.example .env   # isi JWT_SECRET dan TUNNEL_TOKEN
docker compose up -d --build
```

## Tes server di Postgres

```bash
TEST_DATABASE_URL='postgres://postgres@localhost:5432/postgres?sslmode=disable' npx vitest run --no-file-parallelism   # di apps/server
```
