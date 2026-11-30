import { Pool, PoolClient } from 'pg';

const DEFAULT_DEV_DB_URL =
  'postgresql://medicore_app:medicore_dev_pass@localhost:5432/medicore';

let sharedPool: Pool | null = null;

export function createDbPool(connectionString?: string): Pool {
  const url = connectionString ?? process.env.DATABASE_URL ?? DEFAULT_DEV_DB_URL;
  return new Pool({
    connectionString: url,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
}

export function getDbPool(): Pool {
  if (!sharedPool) {
    sharedPool = createDbPool();
  }
  return sharedPool;
}

export async function withTransaction<T>(
  pool: Pool,
  fn: (client: PoolClient) => Promise<T>,
  isolationLevel: 'READ COMMITTED' | 'SERIALIZABLE' = 'READ COMMITTED',
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query(`BEGIN ISOLATION LEVEL ${isolationLevel}`);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function isPostgresReady(pool: Pool = getDbPool()): Promise<boolean> {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

export async function closeDbPool(): Promise<void> {
  if (sharedPool) {
    await sharedPool.end();
    sharedPool = null;
  }
}
