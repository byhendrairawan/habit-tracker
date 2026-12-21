import postgres from 'postgres';

/**
 * Tes berjalan di SQLite (memori) secara default. Set TEST_DATABASE_URL=postgres://... untuk
 * menjalankan tes yang sama di Postgres (skema public dikosongkan sebelum setiap tes).
 */
export const TEST_DB = process.env.TEST_DATABASE_URL ?? ':memory:';

export async function resetDb() {
  if (TEST_DB === ':memory:') return;
  const sql = postgres(TEST_DB, { onnotice: () => {}, max: 1 });
  await sql.unsafe('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  await sql.end();
}
