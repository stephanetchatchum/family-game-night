/**
 * What one Cochon Tapé player may see. The server sends each player ONLY this:
 * other players' hands are just counts, and during the HIDE race nobody learns who
 * hid first until the race is over.
 */
import type { Card } from '../check/cards.js';
import {
  cochonStandings,
  familyIn,
  type CochonPhase,
  type CochonSettings,
  type CochonState,
  type RoundResult,
} from './engine.js';

export interface CochonPlayerView {
  id: number;
  cardCount: number;
  /** 0–4 syllables of CO-CHON-TA-PÉ. */
  syllables: number;
  isTurn: boolean;
}

export interface CochonView {
  you: number;
  phase: CochonPhase;
  settings: CochonSettings;
  round: number;
  players: CochonPlayerView[];
  /** Your cards. */
  hand: Card[];
  /** The card you just received: you can't pass it on straight away (greyed out). */
  justReceived: string | null;
  /** You hold a complete family right now. */
  youHaveFamily: boolean;
  turnPlayerId: number | null;
  /** When the current pass turn times out (server clock), or null. */
  deadline: number | null;
  /** During the race: how many have hidden, and whether you have. */
  race: { hiddenCount: number; youHid: boolean; youCanLose: boolean } | null;
  results: RoundResult[];
  cochonTapeId: number | null;
  /** After the game: fewest syllables first. */
  standings: { playerId: number; syllables: number; place: number }[] | null;
  /** The server's clock when this was sent (countdowns use it, not the phone's clock). */
  serverNow: number;
}

export function cochonViewFor(state: CochonState, viewerId: number, now = Date.now()): CochonView {
  const me = state.players.find((p) => p.id === viewerId);
  const turnPlayer = state.phase === 'passing' ? state.players[state.turn] : undefined;
  const race = state.race;
  return {
    you: viewerId,
    phase: state.phase,
    settings: state.settings,
    round: state.round,
    players: state.players.map((p) => ({
      id: p.id,
      cardCount: p.hand.length,
      syllables: p.syllables,
      isTurn: p === turnPlayer,
    })),
    hand: me ? [...me.hand] : [],
    justReceived: me?.justReceived ?? null,
    youHaveFamily: !!me && familyIn(me.hand) !== null,
    turnPlayerId: turnPlayer?.id ?? null,
    deadline: state.deadline,
    race: race
      ? {
          hiddenCount: race.hides.length,
          youHid: race.hides.some((h) => h.playerId === viewerId),
          youCanLose: race.eligible.includes(viewerId),
        }
      : null,
    results: [...state.results],
    cochonTapeId: state.cochonTapeId,
    standings: state.phase === 'game-over' ? cochonStandings(state) : null,
    serverNow: now,
  };
}
