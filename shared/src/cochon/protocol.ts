/**
 * Messages between a Cochon Tapé table (server) and the players' browsers.
 *
 * Like Check Game, hidden information never goes into shared room state: after every
 * change the server sends each player their own `CochonView`.
 */
import type { TableSeat } from '../check/protocol.js';
import type { CochonSettings } from './engine.js';

export const COCHON_ROOM = 'cochon';

/** Browser → table. */
export const COCHON_SEND = {
  pass: 'pass', // { cardId: string }
  hide: 'hide', // HIDE! (no body: the server times it)
  pong: 'pong', // { n: number }  answer to the server's ping (latency for fair hides)
  move: 'move', // { x: number, y: number }  chase joystick direction, length ≤ 1
  rematch: 'rematch', // host/admin, after the game
  endGame: 'endGame', // host/admin, any time
  skipChase: 'skipChase', // host/admin, during the chase
  boost: 'boost', // chase: sprint for a moment (recharges)
  flap: 'flap', // chase, chasers only: swing the banana leaf
  react: 'react', // { emoji: TableReaction }
  hello: 'hello', // "I'm listening": answered with info + your view
} as const;

/** Table → browser. */
export const COCHON_RECEIVE = {
  view: 'view', // CochonView
  info: 'info', // CochonTableInfo
  events: 'events', // CochonEvent[]
  chase: 'chase', // ChaseSnapshot (many times a second during the chase)
  chaseEvents: 'chaseEvents', // ChaseEvent[]
  ping: 'ping', // { n: number }  answer with pong
  refused: 'refused', // { reason: string }
  ended: 'ended', // { by: string | null }
  reaction: 'reaction', // { userId, emoji }
  pointsEarned: 'pointsEarned', // PointsEarned (game end, chase end)
} as const;

export interface CochonTableInfo {
  roomId: string;
  hostId: number;
  seats: Omit<TableSeat, 'bot'>[];
  settings: CochonSettings;
  matchNumber: number;
  /** The chase is on (or null). */
  chase: { runnerId: number; startsAt: number } | null;
  /** A practice chase (testing tool): no cards, no points. */
  practice: boolean;
}

/** How long the round result stays up before the next deal. */
export const COCHON_NEXT_ROUND_MS = 5_000;
/** How long the "Cochon Tapé!" reveal plays before the chase starts. */
export const COCHON_CHASE_DELAY_MS = 6_000;
