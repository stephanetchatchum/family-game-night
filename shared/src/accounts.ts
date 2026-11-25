/**
 * Account rules shared by the sign-up form (instant feedback) and the server
 * (the real check — never trust the browser alone).
 */

export const NICKNAME_MIN_LENGTH = 2;
export const NICKNAME_MAX_LENGTH = 20;
export const PASSWORD_MIN_LENGTH = 6;
export const PASSWORD_MAX_LENGTH = 128;

/** Letters (any language, so accents like "Élodie" work), digits, space, dash, underscore, dot. */
const NICKNAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} _.-]*$/u;

export type ValidationResult = { ok: true } | { ok: false; reason: string };

/** Trim and collapse inner whitespace: "  Big   Bro " -> "Big Bro". */
export function cleanNickname(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/**
 * The key we use to check whether a nickname is already taken.
 * Case-insensitive, so "Andin" and "andin" can't both exist and confuse people.
 */
export function nicknameKey(raw: string): string {
  return cleanNickname(raw).toLocaleLowerCase('en');
}

export function validateNickname(raw: string): ValidationResult {
  const name = cleanNickname(raw);
  // Count user-visible characters, not UTF-16 code units, so accents/emoji count once.
  const length = [...name].length;
  if (length < NICKNAME_MIN_LENGTH) {
    return { ok: false, reason: `Nickname needs at least ${NICKNAME_MIN_LENGTH} characters.` };
  }
  if (length > NICKNAME_MAX_LENGTH) {
    return { ok: false, reason: `Nickname can be at most ${NICKNAME_MAX_LENGTH} characters.` };
  }
  if (!NICKNAME_PATTERN.test(name)) {
    return {
      ok: false,
      reason:
        'Use letters, numbers, spaces, dots, dashes or underscores, starting with a letter or number.',
    };
  }
  return { ok: true };
}

export function validatePassword(password: string): ValidationResult {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return { ok: false, reason: `Password needs at least ${PASSWORD_MIN_LENGTH} characters.` };
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return { ok: false, reason: `Password can be at most ${PASSWORD_MAX_LENGTH} characters.` };
  }
  return { ok: true };
}

/**
 * Family codes are typed on phones, so we forgive case, spaces and dash style:
 * " sunny–mango 42 " matches "SUNNY-MANGO-42".
 */
export function normalizeFamilyCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[\s_‐-―-]+/g, '') // spaces, underscores and every kind of dash
    .trim();
}
