/**
 * ART MANIFEST: the one file to edit when real art arrives.
 *
 * Every picture on the site has a named slot here. A slot set to `null` shows a
 * simple placeholder. To use real art:
 *   1. Put the file in `client/public/art/...` (see docs/art-requests.md for names and sizes).
 *   2. Replace `null` with the file's path below.
 * No other code changes are needed.
 *
 * Paths start with "/art/" because files in client/public are served from the site root.
 */
import type { CharacterAnimation } from '@fgn/shared';

/** A still illustration, with an optional second crop for tall phone screens. */
export interface IllustrationArt {
  /** Wide version (laptops, phones in landscape). */
  wide: string;
  /** Tall version (phones in portrait). Falls back to `wide` if missing. */
  tall?: string;
  /** Short description for screen readers. */
  alt: string;
}

/** A looping sprite sheet: frames side by side in one image (left to right). */
export interface SpriteStripArt {
  src: string;
  frameWidth: number;
  frameHeight: number;
  frames: number;
  fps: number;
}

/**
 * Character sprite-sheet layout. Every character layer file (body, each hair style,
 * each outfit, each accessory) uses this SAME grid, so layers line up perfectly when
 * stacked. One row per animation, frames left to right, unused cells left empty.
 */
export const CHARACTER_SHEET = {
  frameWidth: 96,
  frameHeight: 128,
  columns: 8,
  animations: {
    idle: { row: 0, frames: 4, fps: 6, loop: true },
    walk: { row: 1, frames: 8, fps: 12, loop: true },
    wave: { row: 2, frames: 6, fps: 10, loop: true },
    arrive: { row: 3, frames: 6, fps: 10, loop: false },
    celebrate: { row: 4, frames: 8, fps: 12, loop: true },
  } satisfies Record<
    CharacterAnimation,
    { row: number; frames: number; fps: number; loop: boolean }
  >,
} as const;

/**
 * A character layer file.
 * `tint`: which colour the code paints onto it. Tinted layers are drawn in GREYSCALE
 * (white = full colour, darker grey = shading, near-black = outlines), so one file
 * works for every skin tone / hair colour / clothing colour.
 * Untinted layers (tint: null) keep their own colours, e.g. glasses.
 */
export interface CharacterLayerArt {
  src: string;
  tint: 'skin' | 'hair' | 'outfit' | 'accent' | null;
}

export interface ArtManifest {
  logo: string | null;
  landingScene: IllustrationArt | null;
  lobbyBackdrop: IllustrationArt | null;
  fire: SpriteStripArt | null;
  character: {
    /** Body + face, tinted with skin tone. Required before any sprite art is used. */
    body: CharacterLayerArt | null;
    /** Keyed by option IDs from shared/src/character.ts. A style can have several layers. */
    hair: Record<string, CharacterLayerArt[]>;
    outfit: Record<string, CharacterLayerArt[]>;
    accessory: Record<string, CharacterLayerArt[]>;
  };
}

export const ART: ArtManifest = {
  logo: null, // e.g. '/art/ui/logo.svg'
  landingScene: null, // e.g. { wide: '/art/scenes/landing-wide.webp', tall: '/art/scenes/landing-tall.webp', alt: 'A village at dusk under the palaver tree' }
  lobbyBackdrop: {
    wide: '/art/scenes/lobby-wide.webp',
    tall: '/art/scenes/lobby-tall.webp',
    alt: 'A village clearing at dusk under the palaver tree',
  },
  fire: null, // e.g. { src: '/art/fx/fire.webp', frameWidth: 128, frameHeight: 160, frames: 8, fps: 10 }
  character: {
    body: null, // e.g. { src: '/art/character/body.webp', tint: 'skin' }
    hair: {
      // afro: [{ src: '/art/character/hair-afro.webp', tint: 'hair' }],
    },
    outfit: {
      // toghu: [
      //   { src: '/art/character/outfit-toghu.webp', tint: 'outfit' },
      //   { src: '/art/character/outfit-toghu-accent.webp', tint: 'accent' },
      // ],
    },
    accessory: {
      // glasses: [{ src: '/art/character/acc-glasses.webp', tint: null }],
    },
  },
};
