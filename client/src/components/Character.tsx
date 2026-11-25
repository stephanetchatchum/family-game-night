/**
 * Draws one cousin's character.
 *
 * - With real art (ART.character.body set in the manifest): stacks the sprite-sheet
 *   layers (body, outfit, hair, accessory), tints each one with the cousin's colours,
 *   and plays the requested animation row.
 * - Without art: a simple placeholder marker in the cousin's colours, with CSS
 *   motion standing in for each animation.
 *
 * Game code only says WHICH animation to play; how it's drawn is this file's job.
 */
import type { CSSProperties } from 'react';
import { appearanceColors, type CharacterAnimation, type CharacterAppearance } from '@fgn/shared';
import { ART, CHARACTER_SHEET, type CharacterLayerArt } from '../art/manifest';
import './character.css';

interface Props {
  appearance: CharacterAppearance;
  animation?: CharacterAnimation;
  facing?: 'left' | 'right';
  /** Display height in CSS pixels. */
  height?: number;
}

export function Character({
  appearance,
  animation = 'idle',
  facing = 'right',
  height = 72,
}: Props) {
  const flip = facing === 'left' ? ' is-flipped' : '';
  return (
    <div
      className={`character anim-${animation}${flip}`}
      style={{ height, width: (height * CHARACTER_SHEET.frameWidth) / CHARACTER_SHEET.frameHeight }}
    >
      {ART.character.body ? (
        <SpriteCharacter appearance={appearance} animation={animation} height={height} />
      ) : (
        <PlaceholderCharacter appearance={appearance} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ real art */

function layersFor(appearance: CharacterAppearance): CharacterLayerArt[] {
  const { character } = ART;
  // Order = drawing order, back to front.
  return [
    ...(character.body ? [character.body] : []),
    ...(character.outfit[appearance.outfit] ?? []),
    ...(character.hair[appearance.hairStyle] ?? []),
    ...(character.accessory[appearance.accessory] ?? []),
  ];
}

function SpriteCharacter({
  appearance,
  animation,
  height,
}: {
  appearance: CharacterAppearance;
  animation: CharacterAnimation;
  height: number;
}) {
  const colors = appearanceColors(appearance);
  const scale = height / CHARACTER_SHEET.frameHeight;
  const anim = CHARACTER_SHEET.animations[animation];
  const frameW = CHARACTER_SHEET.frameWidth * scale;

  return (
    <div className="sprite-stack">
      {layersFor(appearance).map((layer) => {
        const style = {
          '--img': `url("${layer.src}")`,
          '--tint': layer.tint ? colors[layer.tint] : 'transparent',
          '--sheet-w': `${CHARACTER_SHEET.columns * frameW}px`,
          '--sheet-h': `${Object.keys(CHARACTER_SHEET.animations).length * height}px`,
          '--y': `${-anim.row * height}px`,
          '--end-x': `${-(anim.frames - 1) * frameW}px`,
          '--frames': anim.frames,
          '--dur': `${anim.frames / anim.fps}s`,
          '--iter': anim.loop ? 'infinite' : '1',
        } as CSSProperties;
        return (
          <div
            key={layer.src}
            className={`sprite-layer${layer.tint ? ' is-tinted' : ''}`}
            style={style}
          />
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------------------- placeholder */

/*
 * Deliberately plain stand-ins until real art arrives: just different enough that
 * each option is recognisable in the character creator.
 */
const OUTLINE = '#1a0f08';

function placeholderHairBehind(style: string, color: string) {
  switch (style) {
    case 'afro':
      return <circle cx="48" cy="40" r="32" fill={color} />;
    case 'braids':
    case 'locs':
      return (
        <g fill={color}>
          <rect x="22" y="36" width={style === 'locs' ? 9 : 6} height="40" rx="4" />
          <rect
            x={style === 'locs' ? 65 : 68}
            y="36"
            width={style === 'locs' ? 9 : 6}
            height="40"
            rx="4"
          />
        </g>
      );
    default:
      return null;
  }
}

function placeholderHairFront(style: string, color: string) {
  const cap = 'M24 46 Q24 20 48 20 Q72 20 72 46 Q64 32 48 32 Q32 32 24 46Z';
  switch (style) {
    case 'bald':
      return null;
    case 'afro':
      return <path d="M24 44 Q30 30 48 30 Q66 30 72 44 Q72 18 48 16 Q24 18 24 44Z" fill={color} />;
    case 'bun':
      return (
        <g fill={color}>
          <circle cx="48" cy="16" r="10" />
          <path d={cap} />
        </g>
      );
    case 'braids':
      return (
        <g>
          <path d={cap} fill={color} />
          <path
            d="M40 22 V32 M48 21 V32 M56 22 V32"
            stroke={OUTLINE}
            strokeWidth="1.5"
            opacity="0.5"
          />
        </g>
      );
    default: // short, locs
      return <path d={cap} fill={color} />;
  }
}

function placeholderAccessory(id: string, accent: string, outfit: string) {
  switch (id) {
    case 'glasses':
      return (
        <g fill="none" stroke={OUTLINE} strokeWidth="2.5">
          <circle cx="40" cy="50" r="6" />
          <circle cx="56" cy="50" r="6" />
          <path d="M46 50 H50" />
        </g>
      );
    case 'cap':
      return (
        <path
          d="M24 34 Q26 16 48 16 Q70 16 72 34 Z M66 32 H84 V36 H66Z"
          fill={outfit}
          stroke={OUTLINE}
          strokeWidth="2"
        />
      );
    case 'headwrap':
      return (
        <path
          d="M22 38 Q22 8 48 8 Q74 8 74 38 Q60 28 48 28 Q36 28 22 38Z"
          fill={accent}
          stroke={OUTLINE}
          strokeWidth="2"
        />
      );
    case 'headphones':
      return (
        <g stroke={OUTLINE} strokeWidth="2">
          <path d="M22 46 Q22 18 48 18 Q74 18 74 46" fill="none" strokeWidth="4" />
          <rect x="18" y="40" width="9" height="16" rx="4" fill={accent} />
          <rect x="69" y="40" width="9" height="16" rx="4" fill={accent} />
        </g>
      );
    case 'earrings':
      return (
        <g fill="#f5c04a" stroke={OUTLINE} strokeWidth="1.5">
          <circle cx="24" cy="60" r="3.5" />
          <circle cx="72" cy="60" r="3.5" />
        </g>
      );
    default:
      return null;
  }
}

function placeholderOutfit(id: string, outfit: string, accent: string) {
  switch (id) {
    case 'dress':
      return (
        <g>
          <path d="M26 124 L34 76 Q48 70 62 76 L70 124Z" fill={outfit} />
          <path d="M34 96 H62" stroke={accent} strokeWidth="4" />
        </g>
      );
    case 'hoodie':
      return (
        <g>
          <path d="M20 124 Q20 74 48 74 Q76 74 76 124Z" fill={outfit} />
          <path d="M30 78 Q48 92 66 78" fill="none" stroke={accent} strokeWidth="5" />
          <rect x="38" y="100" width="20" height="10" rx="3" fill={accent} opacity="0.8" />
        </g>
      );
    case 'toghu':
      return (
        <g>
          <path d="M20 124 Q20 74 48 74 Q76 74 76 124Z" fill={outfit} />
          <path
            d="M30 88 L36 82 L42 88 L48 82 L54 88 L60 82 L66 88"
            fill="none"
            stroke={accent}
            strokeWidth="3"
          />
          <path
            d="M28 104 L34 98 L40 104 L46 98 L52 104 L58 98 L64 104 L68 100"
            fill="none"
            stroke={accent}
            strokeWidth="3"
          />
        </g>
      );
    default: // tee
      return (
        <g>
          <path d="M20 124 Q20 74 48 74 Q76 74 76 124Z" fill={outfit} />
          <path d="M40 76 L48 90 L56 76Z" fill={accent} />
        </g>
      );
  }
}

function PlaceholderCharacter({ appearance }: { appearance: CharacterAppearance }) {
  const c = appearanceColors(appearance);
  return (
    <svg className="placeholder-character" viewBox="0 0 96 128" aria-hidden="true">
      <ellipse cx="48" cy="124" rx="26" ry="4" fill="rgba(0,0,0,.25)" />
      {placeholderHairBehind(appearance.hairStyle, c.hair)}
      {placeholderOutfit(appearance.outfit, c.outfit, c.accent)}
      <circle cx="48" cy="48" r="24" fill={c.skin} />
      {placeholderHairFront(appearance.hairStyle, c.hair)}
      <g className="placeholder-eyes">
        <circle cx="40" cy="50" r="3" fill={OUTLINE} />
        <circle cx="56" cy="50" r="3" fill={OUTLINE} />
      </g>
      <path
        d="M40 60 Q48 66 56 60"
        fill="none"
        stroke={OUTLINE}
        strokeWidth="3"
        strokeLinecap="round"
      />
      {placeholderAccessory(appearance.accessory, c.accent, c.outfit)}
    </svg>
  );
}
