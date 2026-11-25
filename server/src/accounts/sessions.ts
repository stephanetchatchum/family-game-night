/**
 * Sign-in sessions. Signing in creates a random token that the browser keeps and
 * sends with every request. We store only a hash of it (like a password), so the
 * database alone can't be used to sign in as anyone.
 *
 * Sessions last 60 days and renew themselves while used, so cousins rarely need to
 * type their password again.
 */
import type { Queryable } from '../db/db.js';
import { newToken, sha256 } from './secrets.js';
import { findUserById, type StoredUser } from './users.js';

export const SESSION_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

function expiryFromNow(): Date {
  return new Date(Date.now() + SESSION_DAYS * DAY_MS);
}

export async function createSession(db: Queryable, userId: number): Promise<string> {
  const token = newToken();
  await db.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)', [
    sha256(token),
    userId,
    expiryFromNow(),
  ]);
  return token;
}

/** The user a token belongs to, or null if the token is unknown or expired. */
export async function userForToken(db: Queryable, token: string): Promise<StoredUser | null> {
  const tokenHash = sha256(token);
  const { rows } = await db.query<{ user_id: number; expires_at: Date }>(
    'SELECT user_id, expires_at FROM sessions WHERE token_hash = $1',
    [tokenHash],
  );
  const session = rows[0];
  if (!session) return null;
  const expiresAt = new Date(session.expires_at);
  if (expiresAt.getTime() < Date.now()) {
    await db.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
    return null;
  }
  // Sliding expiry: renew at most once a day to avoid a database write per request.
  if (expiresAt.getTime() - Date.now() < (SESSION_DAYS - 1) * DAY_MS) {
    await db.query('UPDATE sessions SET expires_at = $2 WHERE token_hash = $1', [
      tokenHash,
      expiryFromNow(),
    ]);
  }
  return findUserById(db, session.user_id);
}

export async function deleteSession(db: Queryable, token: string): Promise<void> {
  await db.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
}

/** Sign a cousin out everywhere (used when an admin resets their password). */
export async function deleteAllSessions(db: Queryable, userId: number): Promise<void> {
  await db.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
}
