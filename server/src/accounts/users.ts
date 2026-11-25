/**
 * Reading and writing cousins' accounts. All SQL for the users table lives here.
 */
import { sanitizeAppearance, type CharacterAppearance, type PublicUser } from '@fgn/shared';
import type { Queryable } from '../db/db.js';

interface UserRow {
  id: number;
  nickname: string;
  password_hash: string;
  is_admin: boolean;
  appearance: unknown;
}

export interface StoredUser extends PublicUser {
  passwordHash: string;
}

function fromRow(row: UserRow): StoredUser {
  return {
    id: row.id,
    nickname: row.nickname,
    isAdmin: row.is_admin,
    // Re-check on the way out too: old rows may contain options we've since removed.
    appearance: sanitizeAppearance(row.appearance),
    passwordHash: row.password_hash,
  };
}

/** Strip private fields before sending a user to any browser. */
export function toPublic(user: StoredUser): PublicUser {
  return {
    id: user.id,
    nickname: user.nickname,
    isAdmin: user.isAdmin,
    appearance: user.appearance,
  };
}

export async function findUserByNicknameKey(
  db: Queryable,
  nicknameKey: string,
): Promise<StoredUser | null> {
  const { rows } = await db.query<UserRow>('SELECT * FROM users WHERE nickname_key = $1', [
    nicknameKey,
  ]);
  return rows[0] ? fromRow(rows[0]) : null;
}

export async function findUserById(db: Queryable, id: number): Promise<StoredUser | null> {
  const { rows } = await db.query<UserRow>('SELECT * FROM users WHERE id = $1', [id]);
  return rows[0] ? fromRow(rows[0]) : null;
}

/** Throws a unique-violation error if the nickname is taken (checked by the database). */
export async function createUser(
  db: Queryable,
  input: {
    nickname: string;
    nicknameKey: string;
    passwordHash: string;
    isAdmin: boolean;
    appearance: CharacterAppearance;
  },
): Promise<StoredUser> {
  const { rows } = await db.query<UserRow>(
    `INSERT INTO users (nickname, nickname_key, password_hash, is_admin, appearance, last_seen_at)
     VALUES ($1, $2, $3, $4, $5, now())
     RETURNING *`,
    [
      input.nickname,
      input.nicknameKey,
      input.passwordHash,
      input.isAdmin,
      JSON.stringify(input.appearance),
    ],
  );
  return fromRow(rows[0]!);
}

export async function updateAppearance(
  db: Queryable,
  userId: number,
  appearance: CharacterAppearance,
): Promise<void> {
  await db.query('UPDATE users SET appearance = $2 WHERE id = $1', [
    userId,
    JSON.stringify(appearance),
  ]);
}

export async function touchLastSeen(db: Queryable, userId: number): Promise<void> {
  await db.query('UPDATE users SET last_seen_at = now() WHERE id = $1', [userId]);
}
