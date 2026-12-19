/**
 * The family lobby: the live fire circle where everyone online gathers.
 *
 * How Colyseus works, in one paragraph: the server owns `this.state`. Whenever we
 * change it, Colyseus sends only the CHANGES to every connected browser, which
 * keeps data use low. Browsers can never write to the state directly; they can
 * only send messages that the server checks first. That is what
 * "server-authoritative" means.
 *
 * Players are keyed by their account id, not by connection. So if a phone drops
 * and comes back (or the cousin reloads the page), they get the SAME seat back,
 * ready state and all. Opening the lobby in a second tab moves you there and
 * closes the first one.
 */
import { Room, ServerError, matchMaker, type AuthContext, type Client } from '@colyseus/core';
import { schema, t, type SchemaType } from '@colyseus/schema';
import { z } from 'zod';
import {
  DEFAULT_GAME_ID,
  CHAT_BURST,
  CHAT_HISTORY,
  CHAT_MAX_LENGTH,
  CHAT_WINDOW_MS,
  EMOTES,
  cleanChatText,
  type ChatMessage,
  KICK_COOLDOWN_MINUTES,
  LOBBY_CLOSE,
  gameById,
  isSelectable,
  LOBBY_MAX_PLAYERS,
  LOBBY_RECEIVE,
  LOBBY_SEND,
  RECONNECT_GRACE_SECONDS,
  CHECK_ROOM,
  COCHON_ROOM,
  MAX_COCHON_PLAYERS,
  MIN_COCHON_PLAYERS,
  sanitizeCochonSettings,
  botNickname,
  isBotId,
  randomAppearance,
  nicknameKey,
  MAX_PLAYERS,
  canManageLobby,
  sanitizeAppearance,
  sanitizeCheckSettings,
  canModerate,
  pickNextHost,
  type PublicUser,
} from '@fgn/shared';
import { userForToken } from '../accounts/sessions.js';
import { toPublic } from '../accounts/users.js';
import type { Db } from '../db/db.js';
import { disabledVoice, type VoiceService } from '../voice/voiceService.js';
import { TABLE_SERVER_KEY } from './tableKey.js';
import { openTables } from './tables.js';

export const LobbyPlayer = schema(
  {
    userId: t.number(),
    nickname: t.string(),
    /** CharacterAppearance as JSON (the browser parses and re-checks it). */
    appearance: t.string(),
    isAdmin: t.boolean(),
    ready: t.boolean().default(false),
    connected: t.boolean().default(true),
    mutedByHost: t.boolean().default(false),
    joinedAt: t.number(),
    /** Game table they're sitting at ('' = none), and which game it plays. */
    tableId: t.string().default(''),
    tableGame: t.string().default(''),
    /** A test bot (the server plays for it; never gets points). */
    isBot: t.boolean().default(false),
    /** Has the testing tools (bots, practice chase). */
    isTester: t.boolean().default(false),
  },
  'LobbyPlayer',
);
export type LobbyPlayer = SchemaType<typeof LobbyPlayer>;

export const LobbyState = schema(
  {
    /** Keyed by String(userId). */
    players: t.map(LobbyPlayer),
    /** 0 = no host (nobody connected). */
    hostUserId: t.number().default(0),
    selectedGame: t.string().default(DEFAULT_GAME_ID),
  },
  'LobbyState',
);
export type LobbyState = SchemaType<typeof LobbyState>;

/** Database and voice access for the lobby, set once at startup (see gameServer.ts). */
export const lobbyServices: {
  db: Db | null;
  voice: VoiceService;
  /** Nickname keys of the admins who get the testing tools. */
  testerKeys: Set<string>;
} = {
  db: null,
  voice: disabledVoice,
  testerKeys: new Set(),
};

/** Testing tools (bots, practice chase): only listed admins. */
const isTester = (user: { isAdmin: boolean; nickname: string }) =>
  user.isAdmin && lobbyServices.testerKeys.has(nicknameKey(user.nickname));

/** The running lobby (there is only ever one), so HTTP routes can check membership. */
let activeLobby: LobbyRoom | null = null;

/** Is this cousin in the lobby right now, and are they muted by the host? */
/** A table closed (everyone left or the host ended it): its players are free again. */
export function notifyTableEnded(roomId: string): void {
  if (!activeLobby) return;
  for (const player of activeLobby.state.players.values()) {
    if (player.tableId === roomId) {
      player.tableId = '';
      player.tableGame = '';
      if (player.isBot) player.ready = true; // bots are always up for another game
    }
  }
}

/** One cousin is done with their table (left a finished game): free them in the lobby. */
export function notifyLeftTable(roomId: string, userId: number): void {
  const player = activeLobby?.state.players.get(String(userId));
  if (player && player.tableId === roomId) {
    player.tableId = '';
    player.tableGame = '';
  }
}

/** Split cousins into tables of at most 6, as even as possible (7 -> 4 + 3). */
export function splitIntoTables<T>(players: T[], maxPerTable = MAX_PLAYERS): T[][] {
  const tables = Math.ceil(players.length / maxPerTable);
  const groups: T[][] = Array.from({ length: tables }, () => []);
  players.forEach((p, i) => groups[i % tables]!.push(p));
  return groups;
}

export function lobbyMembership(userId: number): { mutedByHost: boolean } | null {
  const player = activeLobby?.state.players.get(String(userId));
  return player ? { mutedByHost: player.mutedByHost } : null;
}

/**
 * Kicked cousins can't rejoin until this time (userId -> ms timestamp).
 * Kept outside the room so it survives the room closing when everyone leaves.
 */
const kickedUntil = new Map<number, number>();

/** Test bots get negative ids (-1, -2…), so they never clash with real accounts. */
let nextBotId = -1;

// Bots have negative ids, so any whole number (not 0) is a possible player.
const userIdBody = z.object({
  userId: z
    .number()
    .int()
    .refine((n) => n !== 0),
});
const emptyBody = z.unknown();
const practiceBody = z.object({
  role: z.enum(['runner', 'chaser']),
  bots: z
    .number()
    .int()
    .min(MIN_COCHON_PLAYERS - 1)
    .max(MAX_COCHON_PLAYERS - 1),
  autoFlap: z.boolean().optional(),
});
const addBotsBody = z.object({ count: z.number().int().min(1).max(LOBBY_MAX_PLAYERS) });
const readyBody = z.object({ ready: z.boolean() });
const gameBody = z.object({ gameId: z.string().max(40) });
const muteBody = z.object({ userId: z.number().int().positive(), muted: z.boolean() });
const emoteBody = z.object({ kind: z.enum(EMOTES) });
const chatBody = z.object({ text: z.string().max(CHAT_MAX_LENGTH * 2) });
const chatIdBody = z.object({ id: z.number().int().positive() });
const startCochonBody = z.object({ settings: z.unknown().optional() });
const startCheckBody = z.object({
  settings: z.unknown().optional(),
  dropPolicy: z.enum(['bot', 'auto-draw']).optional(),
});

/** A connected browser. `auth` is what onAuth returned: the signed-in cousin. */
type LobbyClient = Client<{ auth: PublicUser }>;

export class LobbyRoom extends Room<{ state: LobbyState; client: LobbyClient }> {
  // A little above the real limit (checked in onAuth) so a cousin replacing their
  // own old connection is never refused, and nobody spills into a second lobby.
  override maxClients = LOBBY_MAX_PLAYERS + 5;
  override state = new LobbyState();

  /** Which connection currently "owns" each player (userId -> sessionId). */
  private sessionOf = new Map<number, string>();
  private lastEmoteAt = new Map<number, number>();
  /** Recent chat, in memory only (never saved). */
  private chat: ChatMessage[] = [];
  private nextChatId = 1;
  private chatTimes = new Map<number, number[]>();
  /** Muted by the host: remembered even if they leave and come back, until unmuted. */
  private hostMuted = new Set<number>();

  override onCreate(): void {
    // Intentional: there's one family lobby, and HTTP routes need to find it.
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    activeLobby = this;

    this.onMessage(LOBBY_SEND.ready, readyBody, (client, { ready }) => {
      const player = this.playerFor(client);
      if (player) player.ready = ready;
    });

    this.onMessage(LOBBY_SEND.selectGame, gameBody, (client, { gameId }) => {
      const actor = this.playerFor(client);
      const game = gameById(gameId);
      if (!actor || !game || !isSelectable(game) || !canManageLobby(actor, this.hostId())) return;
      this.state.selectedGame = gameId;
    });

    this.onMessage(LOBBY_SEND.kick, userIdBody, (client, { userId }) => {
      const actor = this.playerFor(client);
      const target = this.state.players.get(String(userId));
      if (!actor || !target || !canModerate(actor, target, this.hostId())) return;
      if (target.isBot) {
        this.removePlayer(userId);
        return;
      }
      kickedUntil.set(userId, Date.now() + KICK_COOLDOWN_MINUTES * 60_000);
      const targetClient = this.clientOf(userId);
      // Remove the player now, so a held (dropped) seat can't come back either.
      this.removePlayer(userId);
      if (targetClient) {
        targetClient.send(LOBBY_RECEIVE.kicked, { by: actor.nickname });
        targetClient.leave(LOBBY_CLOSE.kicked);
      }
    });

    this.onMessage(LOBBY_SEND.mute, muteBody, (client, { userId, muted }) => {
      const actor = this.playerFor(client);
      const target = this.state.players.get(String(userId));
      if (!actor || !target || target.isBot || !canModerate(actor, target, this.hostId())) return;
      target.mutedByHost = muted;
      if (muted) this.hostMuted.add(userId);
      else this.hostMuted.delete(userId);
      // Enforced by LiveKit, so a modified browser can't get around it.
      void lobbyServices.voice.setCanPublish(userId, !muted);
    });

    this.onMessage(LOBBY_SEND.makeHost, userIdBody, (client, { userId }) => {
      const actor = this.playerFor(client);
      const target = this.state.players.get(String(userId));
      if (!actor || !target?.connected || target.isBot || !canManageLobby(actor, this.hostId()))
        return;
      this.state.hostUserId = userId;
      this.broadcast(LOBBY_RECEIVE.notice, { text: `${target.nickname} is now the host` });
    });

    // The host seats every ready cousin at Check Game tables (6 per table at most).
    this.onMessage(LOBBY_SEND.startCheck, startCheckBody, async (client, body) => {
      const actor = this.playerFor(client);
      if (!actor || !canManageLobby(actor, this.hostId())) return;
      const ready = [...this.state.players.values()].filter(
        (p) => p.ready && p.connected && !p.tableId,
      );
      if (ready.length < 2) {
        client.send(LOBBY_RECEIVE.notice, { text: 'At least 2 cousins need to be ready.' });
        return;
      }
      const settings = sanitizeCheckSettings(body.settings);
      for (const group of splitIntoTables(ready)) {
        // Bots only play alongside real cousins: a bots-only table would play to nobody.
        if (group.every((p) => p.isBot)) continue;
        // The lobby host hosts the table they sit at; other tables are hosted by their first cousin.
        const host = group.find((p) => p.userId === actor.userId) ?? group.find((p) => !p.isBot)!;
        const room = await matchMaker.createRoom(CHECK_ROOM, {
          serverKey: TABLE_SERVER_KEY,
          hostId: host.userId,
          seats: group.map((p) => ({
            userId: p.userId,
            nickname: p.nickname,
            appearance: sanitizeAppearance(JSON.parse(p.appearance)),
            isBot: p.isBot,
          })),
          settings,
          dropPolicy: body.dropPolicy ?? 'bot',
        });
        for (const p of group) {
          p.tableId = room.roomId;
          p.tableGame = 'check';
          p.ready = false;
        }
        this.broadcast(LOBBY_RECEIVE.tableStarted, {
          roomId: room.roomId,
          gameId: 'check',
          playerIds: group.map((p) => p.userId),
        });
      }
    });

    // The host seats every ready cousin at Cochon Tapé tables (3 to 8 per table).
    this.onMessage(LOBBY_SEND.startCochon, startCochonBody, async (client, body) => {
      const actor = this.playerFor(client);
      if (!actor || !canManageLobby(actor, this.hostId())) return;
      const ready = [...this.state.players.values()].filter(
        (p) => p.ready && p.connected && !p.tableId,
      );
      if (ready.length < MIN_COCHON_PLAYERS) {
        client.send(LOBBY_RECEIVE.notice, {
          text: `Cochon Tapé needs at least ${MIN_COCHON_PLAYERS} ready cousins.`,
        });
        return;
      }
      const settings = sanitizeCochonSettings(
        (body.settings ?? {}) as Parameters<typeof sanitizeCochonSettings>[0],
      );
      for (const group of splitIntoTables(ready, MAX_COCHON_PLAYERS)) {
        if (group.every((p) => p.isBot)) continue;
        const host = group.find((p) => p.userId === actor.userId) ?? group.find((p) => !p.isBot)!;
        const room = await matchMaker.createRoom(COCHON_ROOM, {
          serverKey: TABLE_SERVER_KEY,
          hostId: host.userId,
          seats: group.map((p) => ({
            userId: p.userId,
            nickname: p.nickname,
            appearance: sanitizeAppearance(JSON.parse(p.appearance)),
            isBot: p.isBot,
          })),
          settings,
        });
        for (const p of group) {
          p.tableId = room.roomId;
          p.tableGame = 'cochon';
          p.ready = false;
        }
        this.broadcast(LOBBY_RECEIVE.tableStarted, {
          roomId: room.roomId,
          gameId: 'cochon',
          playerIds: group.map((p) => p.userId),
        });
      }
    });

    // ---------------------------------------------------------------- test bots
    this.onMessage(LOBBY_SEND.addBots, addBotsBody, (client, { count }) => {
      const actor = this.playerFor(client);
      if (!actor?.isTester) return;
      const room = LOBBY_MAX_PLAYERS - this.state.players.size;
      if (room <= 0) {
        client.send(LOBBY_RECEIVE.notice, {
          text: `The fire circle is full (${LOBBY_MAX_PLAYERS}).`,
        });
        return;
      }
      for (let i = 0; i < Math.min(count, room); i++) {
        const userId = nextBotId--;
        const index = -userId - 1;
        this.state.players.set(
          String(userId),
          new LobbyPlayer({
            userId,
            nickname: botNickname(index),
            appearance: JSON.stringify(randomAppearance(index * 7919 + 13)),
            isAdmin: false,
            ready: true,
            connected: true,
            mutedByHost: false,
            joinedAt: Date.now(),
            isBot: true,
          }),
        );
      }
      if (count > room) {
        client.send(LOBBY_RECEIVE.notice, {
          text: `Only ${room} more fit in the fire circle (${LOBBY_MAX_PLAYERS} max).`,
        });
      }
    });

    this.onMessage(LOBBY_SEND.removeBots, emptyBody, (client) => {
      const actor = this.playerFor(client);
      if (!actor?.isTester) return;
      for (const p of [...this.state.players.values()]) {
        if (p.isBot) this.removePlayer(p.userId);
      }
    });

    // Practice chase: straight to the Cochon Tapé chase, you plus bots. No points.
    this.onMessage(LOBBY_SEND.startPractice, practiceBody, async (client, body) => {
      const actor = this.playerFor(client);
      if (!actor?.isTester || actor.tableId) return;
      const bots = Array.from({ length: body.bots }, () => {
        const userId = nextBotId--;
        const index = -userId - 1;
        return {
          userId,
          nickname: botNickname(index),
          appearance: randomAppearance(index * 7919 + 13),
          isBot: true,
        };
      });
      const room = await matchMaker.createRoom(COCHON_ROOM, {
        serverKey: TABLE_SERVER_KEY,
        hostId: actor.userId,
        seats: [
          {
            userId: actor.userId,
            nickname: actor.nickname,
            appearance: sanitizeAppearance(JSON.parse(actor.appearance)),
          },
          ...bots,
        ],
        settings: sanitizeCochonSettings({ autoFlap: body.autoFlap }),
        practice: { runnerId: body.role === 'runner' ? actor.userId : bots[0]!.userId },
      });
      actor.tableId = room.roomId;
      actor.tableGame = 'cochon';
      actor.ready = false;
      client.send(LOBBY_RECEIVE.tableStarted, {
        roomId: room.roomId,
        gameId: 'cochon',
        playerIds: [actor.userId],
      });
    });

    // Leave table: you're done with it, even if the game is still going (the table
    // carries on without you, and closes once every cousin has left).
    this.onMessage(LOBBY_SEND.leaveTable, emptyBody, (client) => {
      const player = this.playerFor(client);
      if (!player?.tableId) return;
      const roomId = player.tableId;
      player.tableId = '';
      player.tableGame = '';
      openTables.get(roomId)?.playerLeft(player.userId);
    });

    // ---------------------------------------------------------------- chat
    this.onMessage(LOBBY_SEND.chat, chatBody, (client, { text }) => {
      const player = this.playerFor(client);
      if (!player) return;
      if (player.mutedByHost) {
        client.send(LOBBY_RECEIVE.notice, {
          text: "The host muted you, so you can't chat right now.",
        });
        return;
      }
      const clean = cleanChatText(text).slice(0, CHAT_MAX_LENGTH);
      if (!clean) return;
      // Slow down floods: at most CHAT_BURST messages per CHAT_WINDOW_MS.
      const now = Date.now();
      const recent = (this.chatTimes.get(player.userId) ?? []).filter(
        (t) => now - t < CHAT_WINDOW_MS,
      );
      if (recent.length >= CHAT_BURST) {
        client.send(LOBBY_RECEIVE.notice, { text: 'Slow down a little 🙂' });
        return;
      }
      this.chatTimes.set(player.userId, [...recent, now]);
      const message: ChatMessage = {
        id: this.nextChatId++,
        userId: player.userId,
        nickname: player.nickname,
        text: clean,
        at: now,
      };
      this.chat = [...this.chat, message].slice(-CHAT_HISTORY);
      this.broadcast(LOBBY_RECEIVE.chatMessage, message);
    });

    // Messages sent during onJoin can arrive before the browser listens, so it asks.
    this.onMessage(LOBBY_SEND.chatSync, z.unknown(), (client) => {
      if (this.playerFor(client)) client.send(LOBBY_RECEIVE.chatHistory, this.chat);
    });

    // Delete: your own message, or anyone's if you're the host or an admin.
    this.onMessage(LOBBY_SEND.chatDelete, chatIdBody, (client, { id }) => {
      const actor = this.playerFor(client);
      const message = this.chat.find((m) => m.id === id);
      if (!actor || !message) return;
      if (message.userId !== actor.userId && !canManageLobby(actor, this.hostId())) return;
      this.chat = this.chat.filter((m) => m.id !== id);
      this.broadcast(LOBBY_RECEIVE.chatDeleted, { id });
    });

    // Report: saved for the admins (with a copy of the text, since chat isn't saved).
    this.onMessage(LOBBY_SEND.chatReport, chatIdBody, async (client, { id }) => {
      const reporter = this.playerFor(client);
      const message = this.chat.find((m) => m.id === id);
      const db = lobbyServices.db;
      if (!reporter || !message || !db || message.userId === reporter.userId) return;
      await db.query(
        'INSERT INTO reports (reporter_id, reported_user_id, message_text) VALUES ($1, $2, $3)',
        [reporter.userId, message.userId, message.text],
      );
      client.send(LOBBY_RECEIVE.notice, { text: 'Thanks. The admins will have a look.' });
      // Let any admin at the fire know straight away.
      for (const other of this.clients) {
        if (other.auth?.isAdmin && other.sessionId !== client.sessionId) {
          other.send(LOBBY_RECEIVE.notice, {
            text: 'A chat message was reported (see the admin page).',
          });
        }
      }
    });

    // Waves and celebrations: just for fun. At most one per second per cousin.
    this.onMessage(LOBBY_SEND.emote, emoteBody, (client, { kind }) => {
      const player = this.playerFor(client);
      if (!player) return;
      const now = Date.now();
      if (now - (this.lastEmoteAt.get(player.userId) ?? 0) < 1000) return;
      this.lastEmoteAt.set(player.userId, now);
      this.broadcast(LOBBY_RECEIVE.emote, { userId: player.userId, kind });
    });
  }

  /** Runs before onJoin: who is this, and may they come in? */
  override async onAuth(_client: Client, _options: unknown, context: AuthContext) {
    const db = lobbyServices.db;
    if (!db) throw new ServerError(500, 'The lobby is not ready yet. Try again.');
    const user = context.token ? await userForToken(db, context.token) : null;
    if (!user) throw new ServerError(401, 'Please sign in again.');

    const until = kickedUntil.get(user.id) ?? 0;
    if (until > Date.now()) {
      const minutes = Math.ceil((until - Date.now()) / 60_000);
      throw new ServerError(
        403,
        `You were asked to leave the lobby. You can come back in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
      );
    }

    const alreadyHere = this.state.players.has(String(user.id));
    if (!alreadyHere && this.state.players.size >= LOBBY_MAX_PLAYERS) {
      throw new ServerError(403, `The fire circle is full (${LOBBY_MAX_PLAYERS} cousins).`);
    }
    return toPublic(user); // becomes client.auth
  }

  override onJoin(client: LobbyClient): void {
    const user = client.auth;
    if (!user) return client.leave(); // can't happen: onAuth always sets it
    const key = String(user.id);
    const existing = this.state.players.get(key);

    if (existing) {
      // Same cousin again (reload, second tab, new phone): take over their seat.
      const oldClient = this.clientOf(user.id);
      if (oldClient && oldClient.sessionId !== client.sessionId) {
        oldClient.leave(LOBBY_CLOSE.replaced);
      }
      existing.connected = true;
      existing.nickname = user.nickname;
      existing.appearance = JSON.stringify(user.appearance); // may have just been edited
      existing.isTester = isTester(user);
    } else {
      this.state.players.set(
        key,
        new LobbyPlayer({
          userId: user.id,
          nickname: user.nickname,
          appearance: JSON.stringify(user.appearance),
          isAdmin: user.isAdmin,
          ready: false,
          connected: true,
          mutedByHost: this.hostMuted.has(user.id),
          joinedAt: Date.now(),
          isTester: isTester(user),
        }),
      );
    }
    this.sessionOf.set(user.id, client.sessionId);
    if (!this.hostId()) this.state.hostUserId = user.id; // first one in hosts
    client.send(LOBBY_RECEIVE.chatHistory, this.chat);
  }

  /** Connection lost (bad network, tab asleep, phone call): hold the seat for a while. */
  override async onDrop(client: LobbyClient): Promise<void> {
    if (!this.ownsSeat(client)) return;
    const player = this.state.players.get(String(client.auth!.id));
    if (player) player.connected = false;
    await this.allowReconnection(client, RECONNECT_GRACE_SECONDS);
  }

  override onReconnect(client: LobbyClient): void {
    if (!this.ownsSeat(client)) return;
    const player = this.state.players.get(String(client.auth!.id));
    if (player) player.connected = true;
  }

  /** They really left (or didn't come back in time). */
  override onLeave(client: LobbyClient): void {
    // If this connection was replaced by a newer one, the seat isn't theirs to free.
    if (!this.ownsSeat(client)) return;
    this.removePlayer(client.auth!.id);
  }

  // ------------------------------------------------------------------ helpers

  private hostId(): number | null {
    return this.state.hostUserId || null;
  }

  private ownsSeat(client: LobbyClient): boolean {
    const userId = client.auth?.id;
    return userId !== undefined && this.sessionOf.get(userId) === client.sessionId;
  }

  private playerFor(client: LobbyClient): LobbyPlayer | undefined {
    return this.ownsSeat(client) ? this.state.players.get(String(client.auth!.id)) : undefined;
  }

  private clientOf(userId: number): LobbyClient | undefined {
    const sessionId = this.sessionOf.get(userId);
    return sessionId ? this.clients.get(sessionId) : undefined;
  }

  override onDispose(): void {
    if (activeLobby === this) activeLobby = null;
  }

  private removePlayer(userId: number): void {
    const leaving = this.state.players.get(String(userId));
    // Out of the lobby means out of the lobby's voice chat too (bots never have voice).
    if (!isBotId(userId)) void lobbyServices.voice.remove(userId);
    this.state.players.delete(String(userId));
    this.sessionOf.delete(userId);
    // Bots only keep real cousins company: when the last cousin leaves, so do they.
    const players = [...this.state.players.values()];
    if (!isBotId(userId) && players.every((p) => p.isBot)) {
      for (const p of players) this.state.players.delete(String(p.userId));
    }
    this.lastEmoteAt.delete(userId);
    if (this.state.hostUserId === userId) {
      const next = pickNextHost([...this.state.players.values()], userId);
      this.state.hostUserId = next ?? 0;
      const nextPlayer = next ? this.state.players.get(String(next)) : undefined;
      if (nextPlayer && leaving) {
        this.broadcast(LOBBY_RECEIVE.notice, { text: `${nextPlayer.nickname} is now the host` });
      }
    }
  }
}
