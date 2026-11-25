import { describe, expect, it } from 'vitest';
import {
  cleanNickname,
  nicknameKey,
  normalizeFamilyCode,
  validateNickname,
  validatePassword,
} from './accounts.js';

describe('nicknames', () => {
  it('trims and collapses spaces', () => {
    expect(cleanNickname('  Big   Bro ')).toBe('Big Bro');
  });

  it('treats different capitalisation as the same nickname', () => {
    expect(nicknameKey('Andin')).toBe(nicknameKey(' ANDIN '));
  });

  it('accepts accented names', () => {
    expect(validateNickname('Élodie').ok).toBe(true);
  });

  it('rejects names that are too short or too long', () => {
    expect(validateNickname('A').ok).toBe(false);
    expect(validateNickname('x'.repeat(21)).ok).toBe(false);
  });

  it('rejects names that start with a symbol', () => {
    expect(validateNickname('-cousin').ok).toBe(false);
    expect(validateNickname('<script>').ok).toBe(false);
  });
});

describe('passwords', () => {
  it('enforces a minimum length', () => {
    expect(validatePassword('12345').ok).toBe(false);
    expect(validatePassword('123456').ok).toBe(true);
  });
});

describe('family code', () => {
  it('ignores case, spaces and dash style', () => {
    const expected = normalizeFamilyCode('AB-CD-12');
    expect(normalizeFamilyCode(' ab cd 12 ')).toBe(expected);
    expect(normalizeFamilyCode('ab–cd—12')).toBe(expected); // en dash and em dash from phone keyboards
    expect(normalizeFamilyCode('ab_cd-12')).toBe(expected);
  });

  it('still tells different codes apart', () => {
    expect(normalizeFamilyCode('AB-CD-12')).not.toBe(normalizeFamilyCode('AB-CD-13'));
  });
});
