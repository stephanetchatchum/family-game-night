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
import { cpSync, mkdirSync, renameSync, rmSync } from 'node:fs';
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

/**
 * Move a folder out of the way. Windows can briefly refuse while files are still
 * being released, so retry; as a last resort copy it, then empty the original.
 */
async function setAside(from: string, to: string): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      renameSync(from, to);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }
  cpSync(from, to, { recursive: true });
  rmSync(from, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
}

/**
 * Opens the local (laptop-only) database.
 *
 * PGlite can be damaged if the server is killed in the middle of a write (closing
 * the terminal window, the laptop shutting down). That data is only local test
 * accounts, so instead of refusing to start we move the damaged folder aside
 * (kept, not deleted) and start a fresh one. Production uses Neon, never this.
 */
async function openPglite(dataDir: string | null): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  let lite: InstanceType<typeof PGlite>;
  if (!dataDir) {
    lite = new PGlite();
    await lite.waitReady;
  } else {
    mkdirSync(dataDir, { recursive: true });
    let failed: InstanceType<typeof PGlite> | null = null;
    try {
      failed = new PGlite(dataDir);
      await failed.waitReady;
      lite = failed;
    } catch (error) {
      // Let go of the files the failed attempt opened (Windows won't move open files).
      await failed?.close().catch(() => undefined);
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const brokenDir = `${dataDir}-damaged-${stamp}`;
      await setAside(dataDir, brokenDir);
      console.warn(
        `\nDatabase: the local database in ${dataDir} was damaged (${(error as Error).message}).\n` +
          `  This happens if the server is stopped in the middle of saving.\n` +
          `  Moved it to ${brokenDir} and started a fresh one: local test accounts\n` +
          `  need to be created again. You can delete the damaged folder.\n`,
      );
      mkdirSync(dataDir, { recursive: true });
      lite = new PGlite(dataDir);
      await lite.waitReady;
    }
  }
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
