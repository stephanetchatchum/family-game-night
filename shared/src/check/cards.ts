/**
 * Check Game cards: a standard 52-card deck plus a red and a black Joker (54 cards).
 */

export const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'] as const;
export type Suit = (typeof SUITS)[number];
export type Colour = 'red' | 'black';

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export type Rank = (typeof RANKS)[number] | 'JOKER';

export interface Card {
  /** Unique id, e.g. "7H", "10S", "JKR" (red Joker), "JKB" (black Joker). */
  id: string;
  rank: Rank;
  /** null for Jokers. */
  suit: Suit | null;
  colour: Colour;
}

export const SUIT_COLOUR: Record<Suit, Colour> = {
  hearts: 'red',
  diamonds: 'red',
  clubs: 'black',
  spades: 'black',
};

const SUIT_LETTER: Record<Suit, string> = { hearts: 'H', diamonds: 'D', clubs: 'C', spades: 'S' };

export function makeCard(rank: Rank, suit: Suit | null, jokerColour?: Colour): Card {
  if (rank === 'JOKER') {
    const colour = jokerColour ?? 'red';
    return { id: colour === 'red' ? 'JKR' : 'JKB', rank, suit: null, colour };
  }
  return { id: `${rank}${SUIT_LETTER[suit!]}`, rank, suit, colour: SUIT_COLOUR[suit!] };
}

/** Shorthand for tests: card('7H'), card('JKB'). */
export function card(id: string): Card {
  if (id === 'JKR') return makeCard('JOKER', null, 'red');
  if (id === 'JKB') return makeCard('JOKER', null, 'black');
  const letter = id.slice(-1);
  const rank = id.slice(0, -1) as Rank;
  const suit = (Object.keys(SUIT_LETTER) as Suit[]).find((s) => SUIT_LETTER[s] === letter);
  if (!suit || !(RANKS as readonly string[]).includes(rank)) throw new Error(`Bad card id ${id}`);
  return makeCard(rank, suit);
}

export function fullDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) for (const rank of RANKS) deck.push(makeCard(rank, suit));
  deck.push(makeCard('JOKER', null, 'red'), makeCard('JOKER', null, 'black'));
  return deck;
}

/** A small, repeatable random number generator (same seed = same shuffle, for tests). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher–Yates shuffle, in place. */
export function shuffle<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}

export const isPenaltyCard = (c: Card) => c.rank === '7' || c.rank === 'JOKER';
export const isWild = (c: Card) => c.rank === 'J' || c.rank === 'JOKER';
