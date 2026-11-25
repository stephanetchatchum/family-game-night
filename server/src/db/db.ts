/**
 * The database connection.
 *
 * - Production: real Postgres (Neon free tier), via DATABASE_URL.
 * - Your laptop: PGlite, a full Postgres that runs inside Node and saves to a folder
 *   (server/.data/pglite). Nothing to install.
 * - Tests: PGlite in memory, wiped after each test file.
 *
 * Both speak the same SQL and return rows the same way, so the rest of the server
 * uses one tiny interface (`query`) and never cares which one it's talking to.
 * We write plain SQL (no ORM) so what runs is exactly what you read.
 */
import { mkdirSync } from 'node:fs';
import type { Pool, PoolClient } from 'pg';
import type { Config } from '../config.js';
import { runMigrations } from './migrations.js';

export interface Queryable {
  /** Run one SQL statement. Use $1, $2… placeholders for values, never string concatenation. */
  query<Row = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: Row[] }>;
}

export interface Db extends Queryable {
  /**
   * Run several statements all-or-nothing. Everything inside `work` must use `tx`,
   * not `db`, so it all happens on the same connection.
   */
  transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** Postgres error code for "unique constraint violated" (e.g. nickname taken). */
export const UNIQUE_VIOLATION = '23505';

export function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === UNIQUE_VIOLATION;
}

export async function openDb(config: Pick<Config, 'databaseUrl' | 'dataDir'>): Promise<Db> {
  const db = config.databaseUrl
    ? await openPostgres(config.databaseUrl)
    : await openPglite(config.dataDir);
  await runMigrations(db);
  return db;
}

async function openPostgres(url: string): Promise<Db> {
  const { default: pg } = await import('pg');
  // A small pool is plenty for one family; Neon's free tier limits connections.
  const pool = new pg.Pool({ connectionString: url, max: 5, idleTimeoutMillis: 30_000 });
  const wrap = (runner: Pool | PoolClient): Queryable => ({
    query: async <Row>(sql: string, params: unknown[] = []) => {
      const result = await runner.query(sql, params);
      return { rows: result.rows as Row[] };
    },
  });
  return {
    ...wrap(pool),
    transaction: async (work) => {
      const client = await pool.connect(); // one connection for the whole transaction
      try {
        await client.query('BEGIN');
        const result = await work(wrap(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

async function openPglite(dataDir: string | null): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dataDir) mkdirSync(dataDir, { recursive: true });
  const lite = dataDir ? new PGlite(dataDir) : new PGlite();
  await lite.waitReady;
  return {
    query: async <Row>(sql: string, params: unknown[] = []) => {
      const result = await lite.query<Row>(sql, params);
      return { rows: result.rows };
    },
    transaction: (work) =>
      lite.transaction((tx) =>
        work({
          query: async <Row>(sql: string, params: unknown[] = []) => {
            const result = await tx.query<Row>(sql, params);
            return { rows: result.rows };
          },
        }),
      ),
    close: () => lite.close(),
  };
}
