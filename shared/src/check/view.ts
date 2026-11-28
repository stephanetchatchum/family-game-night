/**
 * What one player is allowed to see. The server sends each player ONLY this, never the
 * full state: other players' hands are just counts, and the bank's order stays secret.
 * That's why peeking with browser dev tools can't reveal anyone's cards.
 */
import type { Card, Suit } from './cards.js';
import {
  canPlayCard,
  topCard,
  type CheckAction,
  type CheckPhase,
  type CheckSettings,
  type CheckState,
} from './engine.js';

export interface CheckPlayerView {
  id: number;
  cardCount: number;
  status: 'playing' | 'finished' | 'eliminated';
  isTurn: boolean;
}

export interface CheckView {
  you: number;
  phase: CheckPhase;
  settings: CheckSettings;
  round: number;
  players: CheckPlayerView[];
  /** Your own cards (empty if you're watching). */
  hand: Card[];
  /** Ids of your cards you could play right now (for highlighting). */
  playable: string[];
  top: Card | null;
  discardCount: number;
  bankCount: number;
  commandedSuit: Suit | null;
  pendingDraw: number;
  turnPlayerId: number | null;
  callouts: {
    kind: 'check' | 'game';
    playerId: number;
    stage: 'grace' | 'catchable';
    catchUntil: number | null;
  }[];
  /** Did you already say CHECK / GAME in advance? */
  youSaidCheck: boolean;
  youArmedGame: boolean;
  winnerId: number | null;
  roundFinishers: number[];
  eliminatedOrder: number[];
}

export function viewFor(state: CheckState, viewerId: number): CheckView {
  const me = state.players.find((p) => p.id === viewerId);
  const turnPlayer = state.players[state.turn];
  const myTurn =
    state.phase === 'playing' &&
    turnPlayer?.id === viewerId &&
    !state.callouts.some((c) => c.kind === 'game');
  return {
    you: viewerId,
    phase: state.phase,
    settings: state.settings,
    round: state.round,
    players: state.players.map((p) => ({
      id: p.id,
      cardCount: p.hand.length,
      status: p.status,
      isTurn: p === turnPlayer && (state.phase === 'playing' || state.phase === 'first-suit'),
    })),
    hand: me ? [...me.hand] : [],
    playable: me && myTurn ? me.hand.filter((c) => canPlayCard(state, c)).map((c) => c.id) : [],
    top: topCard(state) ?? null,
    discardCount: state.discard.length,
    bankCount: state.bank.length,
    commandedSuit: state.commandedSuit,
    pendingDraw: state.pendingDraw,
    turnPlayerId: turnPlayer?.id ?? null,
    callouts: state.callouts.map((c) => ({
      kind: c.kind,
      playerId: c.playerId,
      stage: c.stage,
      catchUntil: c.catchUntil,
    })),
    youSaidCheck: me?.saidCheck ?? false,
    youArmedGame: me?.armedGame ?? false,
    winnerId: state.winnerId,
    roundFinishers: [...state.roundFinishers],
    eliminatedOrder: [...state.eliminatedOrder],
  };
}

/** The suit a player holds most of (used by the bot to name a suit). */
function favouriteSuit(hand: Card[]): Suit {
  const counts = new Map<Suit, number>();
  for (const c of hand) if (c.suit) counts.set(c.suit, (counts.get(c.suit) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'hearts';
}

/**
 * A simple, fair move for a player whose connection dropped (host option "bot takes
 * over"). It never cheats: it only uses that player's own cards and the visible table.
 * Returns null when the player has nothing to do right now.
 */
export function botAction(state: CheckState, playerId: number): CheckAction | null {
  const me = state.players.find((p) => p.id === playerId);
  if (!me || me.status !== 'playing') return null;
  const mine = state.callouts.find((c) => c.playerId === playerId && c.stage === 'grace');
  if (mine) return { type: mine.kind === 'check' ? 'sayCheck' : 'sayGame', playerId };

  const myTurn = state.players[state.turn]?.id === playerId;
  if (!myTurn) return null;
  if (state.phase === 'first-suit')
    return { type: 'chooseSuit', playerId, suit: favouriteSuit(me.hand) };
  if (state.phase !== 'playing' || state.callouts.some((c) => c.kind === 'game')) return null;

  const playable = me.hand.filter((c) => canPlayCard(state, c));
  if (playable.length === 0) return { type: 'draw', playerId };
  if (me.hand.length === 2 && state.settings.checkPenalty > 0 && !me.saidCheck) {
    return { type: 'sayCheck', playerId };
  }
  if (me.hand.length === 1 && state.settings.gamePenalty > 0 && !me.armedGame) {
    return { type: 'sayGame', playerId };
  }
  // Keep wild cards for later: play an ordinary card if possible.
  const choice = playable.find((c) => c.rank !== 'J' && c.rank !== 'JOKER') ?? playable[0]!;
  const rest = me.hand.filter((c) => c !== choice);
  return choice.rank === 'J' && state.pendingDraw === 0
    ? {
        type: 'play',
        playerId,
        cardId: choice.id,
        suit: favouriteSuit(rest.length ? rest : me.hand),
      }
    : { type: 'play', playerId, cardId: choice.id };
}
