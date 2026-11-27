/**
 * A short burst of confetti. Change `burstKey` (e.g. increment a counter) to fire it.
 * Pieces are plain divs animated by CSS: cheap even on old phones, and removed
 * after the burst. Skipped entirely when the device asks for reduced motion.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { getSettings } from '../settings';

const COLORS = ['#f5c04a', '#ff7a5c', '#3fae7a', '#fdf1dc', '#4aa3df'];
const PIECES = 36;
const LIFETIME_MS = 1600;

interface Piece {
  id: number;
  style: CSSProperties;
}

function makePieces(seed: number): Piece[] {
  return Array.from({ length: PIECES }, (_, i) => {
    const angle = (i / PIECES) * Math.PI * 2 + Math.random() * 0.4;
    const distance = 90 + Math.random() * 140;
    return {
      id: seed * 1000 + i,
      style: {
        background: COLORS[i % COLORS.length],
        borderRadius: i % 3 === 0 ? '50%' : '2px',
        '--dx': `${Math.cos(angle) * distance}px`,
        '--dy': `${Math.sin(angle) * distance - 60}px`,
        '--rot': `${Math.random() * 720 - 360}deg`,
        animationDelay: `${Math.random() * 120}ms`,
      } as CSSProperties,
    };
  });
}

export function Celebration({ burstKey }: { burstKey: number }) {
  const [pieces, setPieces] = useState<Piece[]>([]);

  useEffect(() => {
    if (burstKey === 0) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (getSettings().lowData) return; // low data mode: no confetti
    const start = requestAnimationFrame(() => setPieces(makePieces(burstKey)));
    const clear = setTimeout(() => setPieces([]), LIFETIME_MS);
    return () => {
      cancelAnimationFrame(start);
      clearTimeout(clear);
    };
  }, [burstKey]);

  if (pieces.length === 0) return null;
  return (
    <div className="celebration" aria-hidden="true">
      {pieces.map((piece) => (
        <span key={piece.id} className="confetto" style={piece.style} />
      ))}
    </div>
  );
}
