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
      {/* Sparks drifting up from the fire. */}
      <div className="fire-sparks">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <span key={i} className="spark" style={{ '--i': i } as CSSProperties} />
        ))}
      </div>
      <svg className="fire-drawn" viewBox="0 0 100 100" height={height} width={height}>
        <defs>
          <radialGradient id="ember-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="#ffb347" stopOpacity="0.9" />
            <stop offset="1" stopColor="#ff6a1a" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="flame-outer" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#d9381e" />
            <stop offset="0.6" stopColor="#f06a24" />
            <stop offset="1" stopColor="#ff9a3c" stopOpacity="0.85" />
          </linearGradient>
          <linearGradient id="flame-mid" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#ff7a1f" />
            <stop offset="1" stopColor="#ffc04a" />
          </linearGradient>
          <linearGradient id="flame-inner" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#ffd45c" />
            <stop offset="1" stopColor="#fff3b0" />
          </linearGradient>
        </defs>

        {/* Light on the ground. */}
        <ellipse cx="50" cy="90" rx="44" ry="8" fill="url(#ember-glow)" className="ground-light" />

        {/* Ring of stones. */}
        <g fill="#5b5164" stroke="#2b2433" strokeWidth="1">
          <ellipse cx="18" cy="88" rx="7" ry="4.5" />
          <ellipse cx="31" cy="92" rx="7" ry="4.5" />
          <ellipse cx="69" cy="92" rx="7" ry="4.5" />
          <ellipse cx="82" cy="88" rx="7" ry="4.5" />
        </g>

        {/* Crossed logs with lighter cut ends. */}
        <g>
          <rect
            x="20"
            y="80"
            width="60"
            height="9"
            rx="4.5"
            fill="#6b3e1f"
            transform="rotate(-14 50 84)"
          />
          <rect
            x="20"
            y="80"
            width="60"
            height="9"
            rx="4.5"
            fill="#7a4726"
            transform="rotate(14 50 84)"
          />
          <ellipse cx="21" cy="91" rx="3.5" ry="4" fill="#c58b55" />
          <ellipse cx="79" cy="91" rx="3.5" ry="4" fill="#c58b55" />
          {/* Glowing embers on the logs. */}
          <ellipse cx="44" cy="84" rx="6" ry="2.2" fill="#ff8a2a" className="ember" />
          <ellipse cx="57" cy="85" rx="5" ry="2" fill="#ffb347" className="ember ember-2" />
        </g>

        {/* Flames: four layers flickering at different speeds. */}
        <path
          className="flame flame-1"
          d="M50 6 C55 18 60 25 63 33 C65 27 69 24 72 20 C75 38 80 52 72 68 C66 82 34 82 28 68 C21 54 25 41 29 33 C32 39 35 41 38 43 C38 29 44 19 50 6Z"
          fill="url(#flame-outer)"
        />
        <path
          className="flame flame-2"
          d="M66 30 C70 42 70 54 64 66 C60 58 60 46 66 30Z"
          fill="url(#flame-outer)"
        />
        <path
          className="flame flame-3"
          d="M50 28 C60 42 66 54 62 68 C58 78 42 78 38 68 C34 56 44 46 50 28Z"
          fill="url(#flame-mid)"
        />
        <path
          className="flame flame-4"
          d="M50 46 C56 54 58 62 55 70 C53 75 47 75 45 70 C42 62 46 56 50 46Z"
          fill="url(#flame-inner)"
        />
      </svg>
    </div>
  );
}
