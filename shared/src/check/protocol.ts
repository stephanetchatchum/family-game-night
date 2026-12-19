/**
 * Messages between a Check Game table (server) and the players' browsers.
 *
 * Hidden information is never in shared room state: after every change the server
 * sends each player their own `CheckView` (their hand + public table info).
 */
import type { CharacterAppearance } from '../character.js';
import type { CheckSettings } from './engine.js';

export const CHECK_ROOM = 'check';

/** Browser → table. */
export const TABLE_SEND = {
  play: 'play', // { cardId: string, suit?: Suit }
  draw: 'draw',
  chooseSuit: 'chooseSuit', // { suit }
  sayCheck: 'sayCheck',
  sayGame: 'sayGame',
  catch: 'catch', // { targetId: number }   "Caught you!"
  rematch: 'rematch', // host/admin, after the match
  endGame: 'endGame', // host/admin, any time
  react: 'react', // { emoji: TableReaction }  quick reaction, everyone at the table sees it
  /** "I'm listening": sent right after joining, answered with info + your view. */
  hello: 'hello',
} as const;

/** Table → browser. */
export const TABLE_RECEIVE = {
  view: 'view', // CheckView (your private view)
  info: 'info', // TableInfo (seats, names, settings)
  events: 'events', // CheckEvent[] (for animations and toasts)
  refused: 'refused', // { reason: string } (an action wasn't allowed)
  ended: 'ended', // { by: string | null } (host ended the game)
  reaction: 'reaction', // { userId: number, emoji: TableReaction }
  pointsEarned: 'pointsEarned', // PointsEarned (when a game ends)
} as const;

/** Quick reactions at the table (no free text in games: voice is for talking). */
export const TABLE_REACTIONS = ['😂', '👏', '😮', '🔥'] as const;
export type TableReaction = (typeof TABLE_REACTIONS)[number];

/** What happens when a player's connection drops on their turn. */
export type DropPolicy = 'bot' | 'auto-draw';

/** How long a dropped player's turn waits before the drop policy kicks in. */
export const DROP_TIMEOUT_MS = 20_000;

export interface TableSeat {
  userId: number;
  nickname: string;
  appearance: CharacterAppearance;
  connected: boolean;
  /** A bot is playing for them (they dropped, host chose "bot"). */
  bot: boolean;
  /** A test bot (not a real cousin): the server always plays for it. */
  isBot?: boolean;
}

export interface TableInfo {
  roomId: string;
  hostId: number;
  seats: TableSeat[];
  settings: CheckSettings;
  dropPolicy: DropPolicy;
  /** Matches finished at this table (rematches count up). */
  matchNumber: number;
}

/** Leaderboard points each player just earned (test bots get none). */
export interface PointsEarned {
  totals: Record<number, number>;
  kind: 'game' | 'chase';
}

/** Close codes, so the browser can explain why it left the table. */
export const TABLE_CLOSE = {
  // Colyseus reserves 4000–4099 (4010 would make browsers try to reconnect).
  ended: 4110,
} as const;
