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

/** Deliberately plain: a stand-in until real character art arrives. */
function PlaceholderCharacter({ appearance }: { appearance: CharacterAppearance }) {
  const c = appearanceColors(appearance);
  const bald = appearance.hairStyle === 'bald';
  return (
    <svg className="placeholder-character" viewBox="0 0 96 128" aria-hidden="true">
      <ellipse cx="48" cy="124" rx="26" ry="4" fill="rgba(0,0,0,.25)" />
      {/* body */}
      <path d="M20 124 Q20 74 48 74 Q76 74 76 124Z" fill={c.outfit} />
      <path d="M40 76 L48 90 L56 76Z" fill={c.accent} />
      {/* head */}
      <circle cx="48" cy="48" r="24" fill={c.skin} />
      {!bald && (
        <path d="M24 46 Q24 20 48 20 Q72 20 72 46 Q64 32 48 32 Q32 32 24 46Z" fill={c.hair} />
      )}
      <g className="placeholder-eyes">
        <circle cx="40" cy="50" r="3" fill="#1a0f08" />
        <circle cx="56" cy="50" r="3" fill="#1a0f08" />
      </g>
      <path
        d="M40 60 Q48 66 56 60"
        fill="none"
        stroke="#1a0f08"
        strokeWidth="3"
        strokeLinecap="round"
      />
      {appearance.accessory !== 'none' && (
        <circle cx="72" cy="28" r="6" fill={c.accent} stroke="#1a0f08" strokeWidth="2" />
      )}
    </svg>
  );
}
