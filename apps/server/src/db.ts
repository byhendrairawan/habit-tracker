import { DatabaseSync } from 'node:sqlite';
import postgres from 'postgres';

/**
 * Lapisan database async dengan dua driver:
 * - SQLite (node:sqlite) untuk Docker/VPS/komputer sendiri dan tes.
 * - Postgres (mis. Supabase) untuk hosting serverless seperti Vercel.
 * SQL ditulis dengan placeholder `?`; driver Postgres mengubahnya ke $1, $2, ...
 */
export interface DB {
  readonly dialect: 'sqlite' | 'pg';
  get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]>;
  run(sql: string, ...params: unknown[]): Promise<{ changes: number }>;
  /** Jalankan fn dalam satu transaksi; gunakan `t` (bukan db) di dalamnya. */
  tx<T>(fn: (t: DB) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** Subquery daftar string dari parameter JSON array, untuk `x IN (...)`. */
export const jsonList = (db: DB) => (db.dialect === 'pg' ? 'SELECT jsonb_array_elements_text(?::text::jsonb)' : 'SELECT value FROM json_each(?)');

const MIGRATIONS: string[] = [
  `CREATE TABLE users (
     id TEXT PRIMARY KEY,
     email TEXT NOT NULL UNIQUE COLLATE NOCASE,
     password_hash TEXT NOT NULL,
     created_at INTEGER NOT NULL
   );
   CREATE TABLE habits (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     id TEXT NOT NULL,
     data TEXT NOT NULL,
     updated_at INTEGER NOT NULL,
     deleted INTEGER NOT NULL DEFAULT 0,
     seq INTEGER NOT NULL,
     PRIMARY KEY (user_id, id)
   );
   CREATE INDEX habits_seq ON habits(user_id, seq);
   CREATE TABLE checkins (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     id TEXT NOT NULL,
     habit_id TEXT NOT NULL,
     date TEXT NOT NULL,
     value REAL NOT NULL,
     updated_at INTEGER NOT NULL,
     deleted INTEGER NOT NULL DEFAULT 0,
     seq INTEGER NOT NULL,
     PRIMARY KEY (user_id, id)
   );
   CREATE INDEX checkins_seq ON checkins(user_id, seq);
   CREATE TABLE counter (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
   INSERT INTO counter VALUES ('seq', 0);`,
  // v1.3.0: catatan dan suasana hati per check-in.
  `ALTER TABLE checkins ADD COLUMN note TEXT;
   ALTER TABLE checkins ADD COLUMN mood INTEGER;`,
  // v1.5.0: kategori & preferensi tersinkron, sesi perangkat, pasangan QR, titik pemulihan, kode pemulihan.
  `CREATE TABLE items (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     kind TEXT NOT NULL,
     id TEXT NOT NULL,
     data TEXT NOT NULL,
     updated_at INTEGER NOT NULL,
     deleted INTEGER NOT NULL DEFAULT 0,
     seq INTEGER NOT NULL,
     PRIMARY KEY (user_id, kind, id)
   );
   CREATE INDEX items_seq ON items(user_id, seq);
   ALTER TABLE users ADD COLUMN tokens_valid_after INTEGER NOT NULL DEFAULT 0;
   CREATE TABLE sessions (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     platform TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     last_seen INTEGER NOT NULL,
     revoked_at INTEGER
   );
   CREATE INDEX sessions_user ON sessions(user_id);
   CREATE TABLE pair_codes (
     code TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expires_at INTEGER NOT NULL
   );
   CREATE TABLE snapshots (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     day TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     habits INTEGER NOT NULL,
     checkins INTEGER NOT NULL,
     data BLOB NOT NULL,
     PRIMARY KEY (user_id, day)
   );
   CREATE TABLE recovery_codes (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     hash TEXT NOT NULL,
     used_at INTEGER,
     PRIMARY KEY (user_id, hash)
   );`,
  // v1.10.0: hari yang diselesaikan lewat versi kecil.
  'ALTER TABLE checkins ADD COLUMN mini INTEGER;',
  // v1.14.1: hitungan terakhir per perangkat, supaya kiriman ulang tidak dihitung dua kali.
  'ALTER TABLE checkins ADD COLUMN op TEXT;',
  // v1.14.3: percobaan masuk per akun.
  'CREATE TABLE login_tries (key TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at INTEGER NOT NULL);',
  // v1.21.0: langkah yang dicentang, foto pada catatan, dan teman penyemangat.
  `ALTER TABLE checkins ADD COLUMN ticks INTEGER;
   ALTER TABLE checkins ADD COLUMN photo TEXT;
   CREATE TABLE photos (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     id TEXT NOT NULL,
     data BLOB NOT NULL,
     size INTEGER NOT NULL,
     created_at INTEGER NOT NULL,
     PRIMARY KEY (user_id, id)
   );
   CREATE TABLE buddies (
     id TEXT PRIMARY KEY,
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     viewer_id TEXT REFERENCES users(id) ON DELETE CASCADE,
     code TEXT UNIQUE,
     code_expires INTEGER,
     habits TEXT NOT NULL,
     share TEXT,
     owner_name TEXT NOT NULL,
     viewer_name TEXT,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE INDEX buddies_owner ON buddies(owner_id);
   CREATE INDEX buddies_viewer ON buddies(viewer_id);
   CREATE TABLE cheers (
     id TEXT PRIMARY KEY,
     buddy_id TEXT NOT NULL REFERENCES buddies(id) ON DELETE CASCADE,
     text TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     seen INTEGER NOT NULL DEFAULT 0
   );
   CREATE INDEX cheers_buddy ON cheers(buddy_id, created_at);`,
];


// Skema Postgres setara dengan migrasi SQLite di atas; yang pertama merangkum semuanya sampai v1.5.0. Waktu dalam milidetik -> BIGINT.
const PG_MIGRATIONS: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
     id TEXT PRIMARY KEY,
     email TEXT NOT NULL UNIQUE,
     password_hash TEXT NOT NULL,
     created_at BIGINT NOT NULL,
     tokens_valid_after BIGINT NOT NULL DEFAULT 0
   );
   CREATE TABLE IF NOT EXISTS habits (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     id TEXT NOT NULL,
     data TEXT NOT NULL,
     updated_at BIGINT NOT NULL,
     deleted INTEGER NOT NULL DEFAULT 0,
     seq BIGINT NOT NULL,
     PRIMARY KEY (user_id, id)
   );
   CREATE INDEX IF NOT EXISTS habits_seq ON habits(user_id, seq);
   CREATE TABLE IF NOT EXISTS checkins (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     id TEXT NOT NULL,
     habit_id TEXT NOT NULL,
     date TEXT NOT NULL,
     value DOUBLE PRECISION NOT NULL,
     updated_at BIGINT NOT NULL,
     deleted INTEGER NOT NULL DEFAULT 0,
     seq BIGINT NOT NULL,
     note TEXT,
     mood INTEGER,
     PRIMARY KEY (user_id, id)
   );
   CREATE INDEX IF NOT EXISTS checkins_seq ON checkins(user_id, seq);
   CREATE TABLE IF NOT EXISTS counter (name TEXT PRIMARY KEY, value BIGINT NOT NULL);
   INSERT INTO counter VALUES ('seq', 0) ON CONFLICT DO NOTHING;
   CREATE TABLE IF NOT EXISTS items (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     kind TEXT NOT NULL,
     id TEXT NOT NULL,
     data TEXT NOT NULL,
     updated_at BIGINT NOT NULL,
     deleted INTEGER NOT NULL DEFAULT 0,
     seq BIGINT NOT NULL,
     PRIMARY KEY (user_id, kind, id)
   );
   CREATE INDEX IF NOT EXISTS items_seq ON items(user_id, seq);
   CREATE TABLE IF NOT EXISTS sessions (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     name TEXT NOT NULL,
     platform TEXT NOT NULL,
     created_at BIGINT NOT NULL,
     last_seen BIGINT NOT NULL,
     revoked_at BIGINT
   );
   CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
   CREATE TABLE IF NOT EXISTS pair_codes (
     code TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expires_at BIGINT NOT NULL
   );
   CREATE TABLE IF NOT EXISTS snapshots (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     day TEXT NOT NULL,
     created_at BIGINT NOT NULL,
     habits INTEGER NOT NULL,
     checkins INTEGER NOT NULL,
     data BYTEA NOT NULL,
     PRIMARY KEY (user_id, day)
   );
   CREATE TABLE IF NOT EXISTS recovery_codes (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     hash TEXT NOT NULL,
     used_at BIGINT,
     PRIMARY KEY (user_id, hash)
   );
   -- Supabase membuka skema public lewat Data API: kunci semua tabel dengan RLS tanpa policy.
   -- Server (pemilik tabel) tidak terkena RLS, peran anon/authenticated tidak bisa membaca apa pun.
   ALTER TABLE users ENABLE ROW LEVEL SECURITY;
   ALTER TABLE habits ENABLE ROW LEVEL SECURITY;
   ALTER TABLE checkins ENABLE ROW LEVEL SECURITY;
   ALTER TABLE counter ENABLE ROW LEVEL SECURITY;
   ALTER TABLE items ENABLE ROW LEVEL SECURITY;
   ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
   ALTER TABLE pair_codes ENABLE ROW LEVEL SECURITY;
   ALTER TABLE snapshots ENABLE ROW LEVEL SECURITY;
   ALTER TABLE recovery_codes ENABLE ROW LEVEL SECURITY;`,
  'ALTER TABLE checkins ADD COLUMN IF NOT EXISTS mini INTEGER;',
  'ALTER TABLE checkins ADD COLUMN IF NOT EXISTS op TEXT;',
  `CREATE TABLE IF NOT EXISTS login_tries (key TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at BIGINT NOT NULL);
   ALTER TABLE login_tries ENABLE ROW LEVEL SECURITY;`,
  // v1.21.0: langkah yang dicentang, foto pada catatan, dan teman penyemangat.
  `ALTER TABLE checkins ADD COLUMN IF NOT EXISTS ticks BIGINT;
   ALTER TABLE checkins ADD COLUMN IF NOT EXISTS photo TEXT;
   CREATE TABLE IF NOT EXISTS photos (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     id TEXT NOT NULL,
     data BYTEA NOT NULL,
     size INTEGER NOT NULL,
     created_at BIGINT NOT NULL,
     PRIMARY KEY (user_id, id)
   );
   CREATE TABLE IF NOT EXISTS buddies (
     id TEXT PRIMARY KEY,
     owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     viewer_id TEXT REFERENCES users(id) ON DELETE CASCADE,
     code TEXT UNIQUE,
     code_expires BIGINT,
     habits TEXT NOT NULL,
     share TEXT,
     owner_name TEXT NOT NULL,
     viewer_name TEXT,
     created_at BIGINT NOT NULL,
     updated_at BIGINT NOT NULL
   );
   CREATE INDEX IF NOT EXISTS buddies_owner ON buddies(owner_id);
   CREATE INDEX IF NOT EXISTS buddies_viewer ON buddies(viewer_id);
   CREATE TABLE IF NOT EXISTS cheers (
     id TEXT PRIMARY KEY,
     buddy_id TEXT NOT NULL REFERENCES buddies(id) ON DELETE CASCADE,
     text TEXT NOT NULL,
     created_at BIGINT NOT NULL,
     seen INTEGER NOT NULL DEFAULT 0
   );
   CREATE INDEX IF NOT EXISTS cheers_buddy ON cheers(buddy_id, created_at);
   ALTER TABLE photos ENABLE ROW LEVEL SECURITY;
   ALTER TABLE buddies ENABLE ROW LEVEL SECURITY;
   ALTER TABLE cheers ENABLE ROW LEVEL SECURITY;`,
];

/** Buka database: URL postgres://... memakai Postgres, selain itu path file SQLite (atau ':memory:'). */
export async function openDb(target: string): Promise<DB> {
  return /^postgres(ql)?:\/\//.test(target) ? openPg(target) : openSqlite(target);
}

function openSqlite(path: string): DB {
  const raw = new DatabaseSync(path);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  raw.exec('CREATE TABLE IF NOT EXISTS schema_version (v INTEGER NOT NULL)');
  const row = raw.prepare('SELECT v FROM schema_version').get() as { v: number } | undefined;
  let v = row?.v ?? 0;
  if (!row) raw.exec('INSERT INTO schema_version VALUES (0)');
  for (; v < MIGRATIONS.length; v++) {
    raw.exec('BEGIN IMMEDIATE');
    try {
      raw.exec(MIGRATIONS[v]!);
      raw.prepare('UPDATE schema_version SET v = ?').run(v + 1);
      raw.exec('COMMIT');
    } catch (e) {
      raw.exec('ROLLBACK');
      throw e;
    }
  }

  // SQLite hanya punya satu koneksi: transaksi async harus eksklusif, jadi query lain menunggu giliran.
  let lock: Promise<unknown> = Promise.resolve();
  const p = (params: unknown[]) => params as (string | number | bigint | null | Uint8Array)[];
  const make = (inTx: boolean): DB => {
    /** Jalankan setelah semua transaksi selesai, termasuk yang mulai mengantre selama menunggu. */
    const run = async <R>(fn: () => R): Promise<R> => {
      if (!inTx) for (let l: unknown = null; l !== lock; ) await (l = lock);
      return fn();
    };
    return {
      dialect: 'sqlite',
      async get<T>(sql: string, ...params: unknown[]) {
        return run(() => raw.prepare(sql).get(...p(params)) as T | undefined);
      },
      async all<T>(sql: string, ...params: unknown[]) {
        return run(() => raw.prepare(sql).all(...p(params)) as T[]);
      },
      async run(sql: string, ...params: unknown[]) {
        return run(() => ({ changes: Number(raw.prepare(sql).run(...p(params)).changes) }));
      },
      async tx<T>(fn: (t: DB) => Promise<T>) {
        if (inTx) return fn(this);
        const prev = lock;
        let release!: () => void;
        lock = new Promise<void>((r) => (release = r));
        await prev;
        try {
          raw.exec('BEGIN IMMEDIATE');
          try {
            const r = await fn(make(true));
            raw.exec('COMMIT');
            return r;
          } catch (e) {
            raw.exec('ROLLBACK');
            throw e;
          }
        } finally {
          release();
        }
      },
      async close() {
        await lock;
        raw.close();
      },
    };
  };
  return make(false);
}

/** `?` -> `$n` (SQL di proyek ini tidak memakai `?` di dalam string literal). */
const toPg = (sql: string) => {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
};

async function openPg(url: string): Promise<DB> {
  const sql = postgres(url, {
    // Pooler mode transaksi (Supabase port 6543) tidak mendukung prepared statement.
    prepare: false,
    max: Number(process.env.DB_POOL_MAX ?? 3),
    idle_timeout: 20,
    connect_timeout: 10,
    onnotice: () => {},
    // BIGINT (waktu ms, seq, COUNT) dibaca sebagai number biasa.
    types: { bigint: { to: 20, from: [20], serialize: (x: number) => String(x), parse: (x: string) => Number(x) } },
    ssl: /sslmode=disable|@(localhost|127\.0\.0\.1)[:/]/.test(url) ? false : 'require',
  });
  type Q = { unsafe: (q: string, p?: unknown[]) => Promise<Record<string, unknown>[] & { count: number }> };
  /** Postgres menolak karakter NUL di dalam teks; satu catatan berisi NUL tidak boleh menghentikan sinkron. */
  const clean = (params: unknown[]) => params.map((x) => (typeof x === 'string' ? x.replaceAll('\0', '') : x)) as never[];
  const make = (q: Q): DB => ({
    dialect: 'pg',
    async get<T>(s: string, ...params: unknown[]) {
      return (await q.unsafe(toPg(s), clean(params)))[0] as T | undefined;
    },
    async all<T>(s: string, ...params: unknown[]) {
      return [...(await q.unsafe(toPg(s), clean(params)))] as T[];
    },
    async run(s: string, ...params: unknown[]) {
      return { changes: (await q.unsafe(toPg(s), clean(params))).count };
    },
    async tx<T>(fn: (t: DB) => Promise<T>) {
      return sql.begin((t) => fn(make(t as unknown as Q))) as Promise<T>;
    },
    async close() {
      await sql.end({ timeout: 5 });
    },
  });
  const db = make(sql as unknown as Q);
  // Migrasi sekali jalan; kunci advisory mencegah dua instance serverless bermigrasi bersamaan.
  await sql.begin(async (t) => {
    await t.unsafe('SELECT pg_advisory_xact_lock(726354)');
    await t.unsafe('CREATE TABLE IF NOT EXISTS schema_version (v INTEGER NOT NULL)');
    const rows = await t.unsafe('SELECT v FROM schema_version');
    let v = (rows[0]?.v as number | undefined) ?? 0;
    if (!rows.length) await t.unsafe('INSERT INTO schema_version VALUES (0)');
    for (; v < PG_MIGRATIONS.length; v++) {
      await t.unsafe(PG_MIGRATIONS[v]!);
      await t.unsafe('UPDATE schema_version SET v = $1', [v + 1]);
    }
  });
  return db;
}
