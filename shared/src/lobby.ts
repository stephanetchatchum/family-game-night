/**
 * The live family lobby: what the server and the website agree on.
 *
 * There is ONE lobby for the whole family (the fire circle). The server owns its
 * state; browsers only send the requests below, and the server checks each one
 * (e.g. only the host or an admin may kick someone).
 */
import type { CharacterAppearance } from './character.js';

export interface LobbyGame {
  id: string;
  name: string;
  detail: string;
  icon: string;
  available: boolean;
}

export const LOBBY_GAMES: readonly LobbyGame[] = [
  { id: 'check', name: 'Check Game', detail: '2–6 per table', icon: '🃏', available: true },
  { id: 'hide', name: 'Hide and Seek', detail: 'Coming soon', icon: '🙈', available: false },
  { id: 'werewolf', name: 'Werewolf', detail: 'Coming soon', icon: '🌙', available: false },
];

export const DEFAULT_GAME_ID = 'check';

/** Messages a browser can send to the lobby. */
export const LOBBY_SEND = {
  ready: 'ready', // { ready: boolean }
  selectGame: 'selectGame', // { gameId: string }            host or admin
  kick: 'kick', // { userId: number }                         host or admin
  mute: 'mute', // { userId: number, muted: boolean }         host or admin
  makeHost: 'makeHost', // { userId: number }                  host or admin
  emote: 'emote', // { kind: Emote }
  startCheck: 'startCheck', // { settings, dropPolicy }  host or admin: seat ready cousins at tables
} as const;

/** Messages the lobby sends to browsers. */
export const LOBBY_RECEIVE = {
  emote: 'emote', // { userId: number, kind: Emote }
  notice: 'notice', // { text: string }  e.g. "Andin is now the host"
  kicked: 'kicked', // { by: string }   sent just before removing you
  tableStarted: 'tableStarted', // { roomId: string, playerIds: number[] }
} as const;

export const EMOTES = ['wave', 'celebrate'] as const;
export type Emote = (typeof EMOTES)[number];

/**
 * WebSocket close codes the lobby uses, so the website can explain what happened.
 * Colyseus reserves 4000–4099 for itself (e.g. 4010 = "try to reconnect"), so ours start at 4100.
 */
export const LOBBY_CLOSE = {
  kicked: 4101,
  /** You opened the lobby on another phone or tab; this one was closed. */
  replaced: 4102,
} as const;

/** How long a kicked cousin has to wait before rejoining. */
export const KICK_COOLDOWN_MINUTES = 10;

/** A cousin in the lobby, as every browser sees them. */
export interface LobbyPlayerView {
  userId: number;
  nickname: string;
  appearance: CharacterAppearance;
  isAdmin: boolean;
  isHost: boolean;
  ready: boolean;
  /** False while their connection has dropped and the server is holding their seat. */
  connected: boolean;
  /** Muted by the host or an admin (voice enforces this from milestone 4). */
  mutedByHost: boolean;
  joinedAt: number;
  /** The Check Game table they're sitting at ('' = none). */
  tableId: string;
}

export interface LobbyView {
  players: LobbyPlayerView[];
  hostUserId: number | null;
  selectedGame: string;
}
