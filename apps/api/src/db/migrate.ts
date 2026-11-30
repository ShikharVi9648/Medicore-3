import fs from 'node:fs/promises';
import path from 'node:path';
import { Pool } from 'pg';
import { createDbPool, withTransaction } from './pool';

export async function runMigrations(
  pool: Pool,
  migrationsDir = path.resolve(process.cwd(), 'db/migrations'),
): Promise<string[]> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const files = (await fs.readdir(migrationsDir))
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const applied: string[] = [];

  for (const file of files) {
    const existing = await pool.query<{ version: string }>(
      'SELECT version FROM schema_migrations WHERE version = $1',
      [file],
    );
    if (existing.rowCount && existing.rowCount > 0) {
      continue;
    }

    const sql = await fs.readFile(path.join(migrationsDir, file), 'utf8');
    await withTransaction(pool, async (client) => {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [
        file,
      ]);
    });
    applied.push(file);
  }

  return applied;
}

if (require.main === module) {
  const pool = createDbPool();
  runMigrations(pool)
    .then((applied) => {
      console.info(
        JSON.stringify({
          level: 'info',
          action: 'db_migrate',
          appliedCount: applied.length,
          applied,
        }),
      );
      return pool.end();
    })
    .catch(async (err) => {
      console.error('Migration failed:', err);
      await pool.end();
      process.exit(1);
    });
}
