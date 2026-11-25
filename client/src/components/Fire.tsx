/**
 * The fire at the centre of the lobby. Uses the fire sprite strip from the art
 * manifest when present, otherwise a simple flickering placeholder flame.
 */
import type { CSSProperties } from 'react';
import { ART } from '../art/manifest';

export function Fire({ height = 80 }: { height?: number }) {
  const art = ART.fire;
  if (art) {
    const scale = height / art.frameHeight;
    const frameW = art.frameWidth * scale;
    const style = {
      width: frameW,
      height,
      backgroundImage: `url("${art.src}")`,
      backgroundSize: `${art.frames * frameW}px ${height}px`,
      '--end-x': `${-(art.frames - 1) * frameW}px`,
      '--frames': art.frames,
      '--dur': `${art.frames / art.fps}s`,
    } as CSSProperties;
    return (
      <div className="fire" aria-hidden="true">
        <div className="fire-glow" />
        <div className="fire-sprite" style={style} />
      </div>
    );
  }
  return (
    <div className="fire" aria-hidden="true" style={{ height }}>
      <div className="fire-glow" />
      <svg className="fire-placeholder" viewBox="0 0 80 80" height={height}>
        <ellipse cx="40" cy="74" rx="28" ry="5" fill="#2a1a14" />
        <rect
          x="16"
          y="66"
          width="48"
          height="7"
          rx="3.5"
          fill="#5a3418"
          transform="rotate(-10 40 70)"
        />
        <rect
          x="16"
          y="66"
          width="48"
          height="7"
          rx="3.5"
          fill="#6b3e1f"
          transform="rotate(10 40 70)"
        />
        <path
          className="flame flame-outer"
          d="M40 8 C54 28 62 44 56 58 C52 68 28 68 24 58 C18 44 30 34 40 8Z"
          fill="#e2793b"
        />
        <path
          className="flame flame-inner"
          d="M40 30 C48 42 50 52 46 60 C44 64 36 64 34 60 C30 52 34 44 40 30Z"
          fill="#ffd166"
        />
      </svg>
    </div>
  );
}
