import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Compare two secrets (family code, admin code) in constant time, so an attacker
 * can't guess them character by character from response timing. Hashing first makes
 * both sides the same length, which timingSafeEqual requires.
 */
export function secretsMatch(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** A long random token, safe to put in an HTTP header. */
export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}
