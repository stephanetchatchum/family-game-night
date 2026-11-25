import { describe, expect, it } from 'vitest';
import {
  ACCESSORIES,
  DEFAULT_APPEARANCE,
  HAIR_STYLES,
  appearanceColors,
  randomAppearance,
  sanitizeAppearance,
} from './character.js';

describe('sanitizeAppearance', () => {
  it('keeps valid choices', () => {
    const look = { ...DEFAULT_APPEARANCE, hairStyle: 'locs', accessory: 'headphones' };
    expect(sanitizeAppearance(look)).toEqual(look);
  });

  it('replaces unknown or tampered values with defaults', () => {
    const result = sanitizeAppearance({ hairStyle: 'mohawk-9000', outfit: 42, skinTone: '<b>' });
    expect(result.hairStyle).toBe(DEFAULT_APPEARANCE.hairStyle);
    expect(result.outfit).toBe(DEFAULT_APPEARANCE.outfit);
    expect(result.skinTone).toBe(DEFAULT_APPEARANCE.skinTone);
  });

  it('handles garbage input', () => {
    expect(sanitizeAppearance(null)).toEqual(DEFAULT_APPEARANCE);
    expect(sanitizeAppearance('hello')).toEqual(DEFAULT_APPEARANCE);
  });

  it('drops extra fields', () => {
    expect(sanitizeAppearance({ evil: true })).not.toHaveProperty('evil');
  });
});

describe('randomAppearance', () => {
  it('is repeatable for the same seed', () => {
    expect(randomAppearance(1234)).toEqual(randomAppearance(1234));
  });

  it('always produces a valid appearance', () => {
    for (let seed = 0; seed < 200; seed++) {
      const look = randomAppearance(seed);
      expect(sanitizeAppearance(look)).toEqual(look);
      expect(HAIR_STYLES.some((h) => h.id === look.hairStyle)).toBe(true);
      expect(ACCESSORIES.some((a) => a.id === look.accessory)).toBe(true);
    }
  });
});

describe('appearanceColors', () => {
  it('returns hex colours', () => {
    const colors = appearanceColors(DEFAULT_APPEARANCE);
    expect(colors.skin).toMatch(/^#[0-9a-f]{6}$/i);
    expect(colors.outfit).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
