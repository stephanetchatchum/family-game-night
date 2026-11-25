/**
 * Shows a scene illustration from the art manifest, or a placeholder if the art
 * isn't there yet. In development, the placeholder shows the slot name so you can
 * see exactly where each piece of art will go.
 */
import type { ReactNode } from 'react';
import type { IllustrationArt } from './manifest';

interface Props {
  art: IllustrationArt | null;
  /** Slot name shown on the placeholder in development (e.g. "landingScene"). */
  slot: string;
  className?: string;
  /** Simple stand-in drawn when there is no art yet. */
  placeholder?: ReactNode;
}

export function Illustration({ art, slot, className = '', placeholder }: Props) {
  if (art) {
    return (
      <picture className={`illustration ${className}`}>
        {art.tall && <source media="(max-aspect-ratio: 4/5)" srcSet={art.tall} />}
        <img src={art.wide} alt={art.alt} decoding="async" />
      </picture>
    );
  }
  return (
    <div className={`illustration illustration-placeholder ${className}`} aria-hidden="true">
      {placeholder}
      {import.meta.env.DEV && <span className="art-slot-label">art: {slot}</span>}
    </div>
  );
}
