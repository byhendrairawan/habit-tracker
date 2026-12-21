import { DatabaseSync } from 'node:sqlite';

export type DB = DatabaseSync;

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
];

export function openDb(path: string): DB {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec('CREATE TABLE IF NOT EXISTS schema_version (v INTEGER NOT NULL)');
  const row = db.prepare('SELECT v FROM schema_version').get() as { v: number } | undefined;
  let v = row?.v ?? 0;
  if (!row) db.exec('INSERT INTO schema_version VALUES (0)');
  for (; v < MIGRATIONS.length; v++) {
    tx(db, () => {
      db.exec(MIGRATIONS[v]!);
      db.prepare('UPDATE schema_version SET v = ?').run(v + 1);
    });
  }
  return db;
}

export function tx<T>(db: DB, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export function nextSeq(db: DB): number {
  const r = db.prepare("UPDATE counter SET value = value + 1 WHERE name = 'seq' RETURNING value").get() as { value: number };
  return r.value;
}
