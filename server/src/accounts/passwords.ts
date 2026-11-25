/**
 * Password hashing with argon2id, the current recommended algorithm.
 *
 * We never store passwords, only a slow, salted hash. Even if someone copied the
 * database, turning hashes back into passwords would take a very long time.
 * The library's defaults (19 MiB memory, 2 passes) follow OWASP guidance and take
 * ~50 ms per check: unnoticeable for a cousin, very slow for an attacker.
 */
import { hash, verify } from '@node-rs/argon2';

export function hashPassword(password: string): Promise<string> {
  return hash(password);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false; // malformed hash: treat as "wrong password", never crash
  }
}

/**
 * A real hash of a random password, checked when the nickname doesn't exist, so
 * "unknown nickname" takes as long as "wrong password". Otherwise the response time
 * would reveal which nicknames exist.
 */
let dummyHash: Promise<string> | null = null;
export function dummyPasswordCheck(password: string): Promise<boolean> {
  dummyHash ??= hash(`dummy-${Math.random()}`);
  return dummyHash.then((h) => verifyPassword(h, password));
}
