/**
 * The live family lobby: what the server and the website agree on.
 *
 * There is ONE lobby for the whole family (the fire circle). The server owns its
 * state; browsers only send the requests below, and the server checks each one
 * (e.g. only the host or an admin may kick someone).
 */
import type { CharacterAppearance } from './character.js';

/** Messages a browser can send to the lobby. */
export const LOBBY_SEND = {
  ready: 'ready', // { ready: boolean }
  selectGame: 'selectGame', // { gameId: string }            host or admin
  kick: 'kick', // { userId: number }                         host or admin
  mute: 'mute', // { userId: number, muted: boolean }         host or admin
  makeHost: 'makeHost', // { userId: number }                  host or admin
  emote: 'emote', // { kind: Emote }
  startCheck: 'startCheck', // { settings, dropPolicy }  host or admin: seat ready cousins at tables
  addBots: 'addBots', // { count: number }  tester: test bots join the fire circle
  removeBots: 'removeBots', // tester: all test bots leave
  startPractice: 'startPractice', // tester: { role, bots, autoFlap } straight to a practice chase
  startCochon: 'startCochon', // { settings }  host or admin: Cochon Tapé tables (3–8 each)
  leaveTable: 'leaveTable', // you're done with your table (it carries on without you)
  chat: 'chat', // { text: string }
  chatDelete: 'chatDelete', // { id: number }   your own message, or host/admin
  chatReport: 'chatReport', // { id: number }   tell the admins about a message
  chatSync: 'chatSync', // "I'm listening": answered with chatHistory
} as const;

/** Messages the lobby sends to browsers. */
export const LOBBY_RECEIVE = {
  emote: 'emote', // { userId: number, kind: Emote }
  notice: 'notice', // { text: string }  e.g. "Andin is now the host"
  kicked: 'kicked', // { by: string }   sent just before removing you
  tableStarted: 'tableStarted', // { roomId: string, gameId: string, playerIds: number[] }
  chatHistory: 'chatHistory', // ChatMessage[]  (sent when you arrive)
  chatMessage: 'chatMessage', // ChatMessage
  chatDeleted: 'chatDeleted', // { id: number }
} as const;

/**
 * Lobby chat. Kept small and safe for ages 13+: lobby only (games use voice), only the
 * last CHAT_HISTORY messages kept, in server memory only (nothing saved), the host and
 * admins can delete any message, a host mute also mutes chat, and anyone can report a
 * message to the admins.
 */
export const CHAT_MAX_LENGTH = 300;
export const CHAT_HISTORY = 50;
/** At most this many messages per cousin in CHAT_WINDOW_MS. */
export const CHAT_BURST = 5;
export const CHAT_WINDOW_MS = 10_000;

export interface ChatMessage {
  id: number;
  userId: number;
  nickname: string;
  text: string;
  /** ms timestamp */
  at: number;
}

/** Trim, collapse runs of blank lines, strip invisible control characters. */
/** Code points of invisible characters we strip: controls, zero-width and text-direction tricks. */
const INVISIBLE_RANGES: [number, number][] = [
  [0x00, 0x08],
  [0x0b, 0x1f],
  [0x7f, 0x7f],
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2066, 0x2069],
];
const INVISIBLE = new RegExp(
  `[${INVISIBLE_RANGES.map(([a, b]) => `${String.fromCharCode(a)}-${String.fromCharCode(b)}`).join('')}]`,
  'g',
);

export function cleanChatText(raw: string): string {
  return raw
    .replace(INVISIBLE, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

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
  /** The game table they're sitting at ('' = none). */
  tableId: string;
  /** Which game that table plays ('check', 'cochon'; '' = none). */
  tableGame: string;
  /** A test bot (played by the server, never gets points). */
  isBot: boolean;
  /** Has the testing tools (only Stephane). */
  isTester: boolean;
}

export interface LobbyView {
  players: LobbyPlayerView[];
  hostUserId: number | null;
  selectedGame: string;
}
