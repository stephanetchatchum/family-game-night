/**
 * A playing card drawn in code (no image downloads).
 * Colour-blind friendly: every suit has its own shape, and Jokers say their colour in words.
 */
import type { Card, Suit } from '@fgn/shared';
import './cards.css';

export const SUIT_SYMBOL: Record<Suit, string> = {
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
  spades: '♠',
};

export const SUIT_NAME: Record<Suit, string> = {
  hearts: 'Hearts',
  diamonds: 'Diamonds',
  clubs: 'Clubs',
  spades: 'Spades',
};

/** "7 of Hearts", "Red Joker": for screen readers and toasts. */
export function cardName(card: Card): string {
  if (card.rank === 'JOKER') return `${card.colour === 'red' ? 'Red' : 'Black'} Joker`;
  const rank = { A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' }[card.rank as 'A'] ?? card.rank;
  return `${rank} of ${SUIT_NAME[card.suit!]}`;
}

/** Short label for toasts: "7♥", "J♠", "Joker (red)". */
export function cardShort(card: Card): string {
  return card.rank === 'JOKER'
    ? `Joker (${card.colour})`
    : `${card.rank}${SUIT_SYMBOL[card.suit!]}`;
}

interface Props {
  card: Card;
  size?: 'small' | 'normal' | 'big';
  playable?: boolean;
  dimmed?: boolean;
  onClick?: () => void;
}

export function CardFace({ card, size = 'normal', playable, dimmed, onClick }: Props) {
  const className = [
    'card-face',
    `card-${size}`,
    `card-${card.colour}`,
    playable ? 'is-playable' : '',
    dimmed ? 'is-dimmed' : '',
  ].join(' ');
  const inner =
    card.rank === 'JOKER' ? (
      <>
        <span className="card-joker-star" aria-hidden="true">
          ★
        </span>
        <span className="card-joker-word">JOKER</span>
        <span className="card-joker-colour">{card.colour === 'red' ? 'RED' : 'BLACK'}</span>
      </>
    ) : (
      <>
        <span className="card-corner" aria-hidden="true">
          {card.rank}
          <br />
          {SUIT_SYMBOL[card.suit!]}
        </span>
        <span className="card-centre" aria-hidden="true">
          {SUIT_SYMBOL[card.suit!]}
        </span>
        <span className="card-corner card-corner-bottom" aria-hidden="true">
          {card.rank}
          <br />
          {SUIT_SYMBOL[card.suit!]}
        </span>
      </>
    );

  if (onClick) {
    return (
      <button type="button" className={className} onClick={onClick} aria-label={cardName(card)}>
        {inner}
      </button>
    );
  }
  return (
    <span className={className} role="img" aria-label={cardName(card)}>
      {inner}
    </span>
  );
}

/** The back of a card (other players' hands, the bank). */
export function CardBack({ size = 'small' }: { size?: 'small' | 'normal' | 'big' }) {
  return <span className={`card-back card-${size}`} aria-hidden="true" />;
}
