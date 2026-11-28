/**
 * Database migrations: the list of changes that build the tables, in order.
 *
 * On startup the server runs any migration it hasn't run before and records it in
 * `schema_migrations`. RULES: never edit a migration that has already run on the real
 * database. To change a table, ADD a new migration at the end of the list.
 */
import type { Db } from './db.js';

interface Migration {
  id: number;
  name: string;
  sql: string;
}

const MIGRATIONS: Migration[] = [
  {
    id: 1,
    name: 'accounts',
    sql: `
      CREATE TABLE users (
        id            SERIAL PRIMARY KEY,
        nickname      TEXT NOT NULL,            -- as typed, e.g. "Big Bro"
        nickname_key  TEXT NOT NULL UNIQUE,     -- lower-case, for "is it taken?" checks
        password_hash TEXT NOT NULL,            -- argon2id hash, never the password itself
        is_admin      BOOLEAN NOT NULL DEFAULT FALSE,
        appearance    JSONB NOT NULL,           -- CharacterAppearance (option IDs only)
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_seen_at  TIMESTAMPTZ
      );

      -- One row per signed-in device. We store a HASH of the token, so a leaked
      -- database can't be used to sign in as anyone.
      CREATE TABLE sessions (
        token_hash  TEXT PRIMARY KEY,
        user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        expires_at  TIMESTAMPTZ NOT NULL
      );
      CREATE INDEX sessions_user_id_idx ON sessions(user_id);
    `,
  },
  {
    id: 2,
    name: 'leaderboard points',
    sql: `
      -- One row per award: "Bih got 10 points for a Check Game win".
      CREATE TABLE points (
        id          SERIAL PRIMARY KEY,
        user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        game_id     TEXT NOT NULL,              -- 'check', 'hide', 'werewolf'
        reason      TEXT NOT NULL,              -- PointsReason in shared/src/scoring.ts
        points      INTEGER NOT NULL,
        season      TEXT NOT NULL,              -- month, e.g. '2026-11'
        match_id    TEXT,                       -- groups the awards of one game
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        cleared_at  TIMESTAMPTZ                 -- set by an admin's monthly reset (kept, not deleted)
      );
      CREATE INDEX points_season_idx ON points(season);
      CREATE INDEX points_user_idx ON points(user_id);
    `,
  },
  {
    id: 3,
    name: 'admin tools',
    sql: `
      -- Set after an admin resets a password: the cousin must pick a new one.
      ALTER TABLE users ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT FALSE;

      -- Small key/value settings changed from the admin page (e.g. the family code).
      CREATE TABLE settings (
        key         TEXT PRIMARY KEY,
        value       TEXT NOT NULL,
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      -- What admins did, so the three admins can see each other's actions.
      CREATE TABLE admin_log (
        id          SERIAL PRIMARY KEY,
        admin_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
        action      TEXT NOT NULL,
        detail      TEXT NOT NULL DEFAULT '',
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `,
  },
  {
    id: 4,
    name: 'chat reports',
    sql: `
      -- A cousin reported a chat message to the admins. The message text is copied here
      -- because chat itself is never saved.
      CREATE TABLE reports (
        id               SERIAL PRIMARY KEY,
        reporter_id      INTEGER REFERENCES users(id) ON DELETE SET NULL,
        reported_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        message_text     TEXT NOT NULL,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
        resolved_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
        resolved_at      TIMESTAMPTZ
      );
    `,
  },
];

export async function runMigrations(db: Db): Promise<void> {
  await db.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id      INTEGER PRIMARY KEY,
      name    TEXT NOT NULL,
      run_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  const { rows } = await db.query<{ id: number }>('SELECT id FROM schema_migrations');
  const done = new Set(rows.map((row) => row.id));

  for (const migration of MIGRATIONS) {
    if (done.has(migration.id)) continue;
    // All-or-nothing: if any statement fails, none of the migration is kept.
    await db.transaction(async (tx) => {
      for (const statement of splitStatements(migration.sql)) await tx.query(statement);
      await tx.query('INSERT INTO schema_migrations (id, name) VALUES ($1, $2)', [
        migration.id,
        migration.name,
      ]);
    });
    if (process.env.NODE_ENV !== 'test') {
      console.log(`Database: applied migration ${migration.id} (${migration.name})`);
    }
  }
}

/** Split on semicolons at line ends (our migrations don't contain semicolons in strings). */
function splitStatements(sql: string): string[] {
  return sql
    .split(/;\s*$/m)
    .map((part) => part.replace(/--.*$/gm, '').trim())
    .filter((part) => part.length > 0);
}
