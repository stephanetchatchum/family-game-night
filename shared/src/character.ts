/**
 * Character appearance: ONE description of how a cousin looks, used everywhere:
 * the lobby fire circle, the card table, and later the 3D village.
 *
 * How it stays flexible:
 * - An appearance only stores option IDs ("afro", "toghu", "glasses"), never pixels.
 *   Each place that draws a character (2D sprite, 3D model, placeholder) looks the
 *   IDs up in its own art. So the same saved character works in 2D and 3D.
 * - Colours are also IDs from fixed palettes, so art is drawn in greyscale once and
 *   tinted in code (one hair file serves every hair colour).
 * - Adding a new option = add one line to the catalog below + drop in the art files.
 *   Old saved characters keep working; unknown IDs fall back to the default.
 */

export const CHARACTER_FORMAT_VERSION = 1;

/**
 * Animation names. 2D sprite sheets and 3D models use exactly these names, so game
 * code can say "play wave" without caring how the character is drawn.
 */
export const CHARACTER_ANIMATIONS = ['idle', 'walk', 'wave', 'arrive', 'celebrate'] as const;
export type CharacterAnimation = (typeof CHARACTER_ANIMATIONS)[number];

export interface ColorOption {
  id: string;
  label: string;
  hex: string;
}

export interface StyleOption {
  id: string;
  label: string;
}

/** Skin tones: tinted onto the greyscale body art. */
export const SKIN_TONES: readonly ColorOption[] = [
  { id: 'skin1', label: 'Deep', hex: '#4a2a17' },
  { id: 'skin2', label: 'Dark', hex: '#6b3e1f' },
  { id: 'skin3', label: 'Brown', hex: '#8d5524' },
  { id: 'skin4', label: 'Warm brown', hex: '#a8693a' },
  { id: 'skin5', label: 'Light brown', hex: '#c68642' },
  { id: 'skin6', label: 'Light', hex: '#e0ac69' },
];

export const HAIR_COLORS: readonly ColorOption[] = [
  { id: 'black', label: 'Black', hex: '#1b120c' },
  { id: 'darkbrown', label: 'Dark brown', hex: '#3b2414' },
  { id: 'auburn', label: 'Auburn', hex: '#7a3a1d' },
  { id: 'blonde', label: 'Blonde', hex: '#d9a74a' },
  { id: 'grey', label: 'Grey', hex: '#9a958e' },
];

/** Bright, friendly clothing colours (shared by outfit and accent). */
export const CLOTHING_COLORS: readonly ColorOption[] = [
  { id: 'terracotta', label: 'Terracotta', hex: '#c4532d' },
  { id: 'sun', label: 'Sun yellow', hex: '#f5c04a' },
  { id: 'leaf', label: 'Leaf green', hex: '#3fae7a' },
  { id: 'indigo', label: 'Indigo', hex: '#3b4fa0' },
  { id: 'plum', label: 'Plum', hex: '#8e3b8a' },
  { id: 'sky', label: 'Sky blue', hex: '#4aa3df' },
  { id: 'coral', label: 'Coral', hex: '#ff7a5c' },
  { id: 'white', label: 'White', hex: '#f4efe6' },
  { id: 'charcoal', label: 'Charcoal', hex: '#3a3a40' },
];

export const HAIR_STYLES: readonly StyleOption[] = [
  { id: 'short', label: 'Short' },
  { id: 'afro', label: 'Afro' },
  { id: 'braids', label: 'Braids' },
  { id: 'locs', label: 'Locs' },
  { id: 'bun', label: 'Bun' },
  { id: 'bald', label: 'Bald' },
];

export const OUTFITS: readonly StyleOption[] = [
  { id: 'tee', label: 'T-shirt' },
  { id: 'hoodie', label: 'Hoodie' },
  { id: 'dress', label: 'Dress' },
  { id: 'toghu', label: 'Toghu top' }, // embroidered North-West Cameroon top: a subtle touch
];

export const ACCESSORIES: readonly StyleOption[] = [
  { id: 'none', label: 'None' },
  { id: 'glasses', label: 'Glasses' },
  { id: 'cap', label: 'Cap' },
  { id: 'headwrap', label: 'Head wrap' },
  { id: 'headphones', label: 'Headphones' },
  { id: 'earrings', label: 'Earrings' },
];

export interface CharacterAppearance {
  v: typeof CHARACTER_FORMAT_VERSION;
  skinTone: string;
  hairStyle: string;
  hairColor: string;
  outfit: string;
  outfitColor: string;
  /** Second clothing colour (trim, embroidery, sleeves) where the outfit art has one. */
  accentColor: string;
  accessory: string;
}

export const DEFAULT_APPEARANCE: CharacterAppearance = {
  v: CHARACTER_FORMAT_VERSION,
  skinTone: 'skin3',
  hairStyle: 'short',
  hairColor: 'black',
  outfit: 'tee',
  outfitColor: 'terracotta',
  accentColor: 'sun',
  accessory: 'none',
};

/** Which catalog each field is checked against. */
const FIELD_OPTIONS: Record<Exclude<keyof CharacterAppearance, 'v'>, readonly { id: string }[]> = {
  skinTone: SKIN_TONES,
  hairStyle: HAIR_STYLES,
  hairColor: HAIR_COLORS,
  outfit: OUTFITS,
  outfitColor: CLOTHING_COLORS,
  accentColor: CLOTHING_COLORS,
  accessory: ACCESSORIES,
};

const APPEARANCE_FIELDS = Object.keys(FIELD_OPTIONS) as (keyof typeof FIELD_OPTIONS)[];

/**
 * Turn anything (saved JSON, a message from a browser) into a valid appearance.
 * Unknown or missing values fall back to the default, so a removed option or a
 * tampered request can never break rendering. The server runs this on every save.
 */
export function sanitizeAppearance(input: unknown): CharacterAppearance {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  const result: CharacterAppearance = { ...DEFAULT_APPEARANCE };
  for (const field of APPEARANCE_FIELDS) {
    const value = raw[field];
    if (typeof value === 'string' && FIELD_OPTIONS[field].some((option) => option.id === value)) {
      result[field] = value;
    }
  }
  return result;
}

/** Look up the hex colour for a colour field (always returns something drawable). */
export function appearanceColors(appearance: CharacterAppearance) {
  const find = (list: readonly ColorOption[], id: string) =>
    (list.find((c) => c.id === id) ?? list[0])!.hex;
  return {
    skin: find(SKIN_TONES, appearance.skinTone),
    hair: find(HAIR_COLORS, appearance.hairColor),
    outfit: find(CLOTHING_COLORS, appearance.outfitColor),
    accent: find(CLOTHING_COLORS, appearance.accentColor),
  };
}

/**
 * A random but repeatable appearance from a number (e.g. a hash of the nickname),
 * so new cousins start with a unique look they can then change.
 */
export function randomAppearance(seed: number): CharacterAppearance {
  let state = Math.abs(Math.floor(seed)) % 2147483647 || 1;
  const next = () => (state = (state * 48271) % 2147483647); // tiny deterministic PRNG
  const pick = (list: readonly { id: string }[]) => list[next() % list.length]!.id;
  return {
    v: CHARACTER_FORMAT_VERSION,
    skinTone: pick(SKIN_TONES),
    hairStyle: pick(HAIR_STYLES),
    hairColor: next() % 4 === 0 ? pick(HAIR_COLORS) : 'black',
    outfit: pick(OUTFITS),
    outfitColor: pick(CLOTHING_COLORS),
    accentColor: pick(CLOTHING_COLORS),
    accessory: next() % 2 === 0 ? 'none' : pick(ACCESSORIES),
  };
}
