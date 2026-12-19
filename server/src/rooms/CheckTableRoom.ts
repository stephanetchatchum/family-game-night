/**
 * One Check Game table (2 to 6 cousins).
 *
 * The server holds the whole game (the rules engine's CheckState). Players never get
 * that state: after every change each one receives only their own `CheckView`, so
 * nobody's cards can leak through browser dev tools.
 *
 * Seats belong to accounts, not connections: a dropped phone can come back to the same
 * seat. While someone is away, the host's choice applies when it's their turn:
 * a fair bot plays for them, or they simply draw.
 */
import { Room, ServerError, type AuthContext, type Client } from '@colyseus/core';
import { z } from 'zod';
import {
  BOT_DELAY_MS,
  DROP_TIMEOUT_MS,
  SUITS,
  TABLE_CLOSE,
  TABLE_RECEIVE,
  TABLE_REACTIONS,
  TABLE_SEND,
  act,
  botAction,
  checkGamePoints,
  isBotId,
  totalsByPlayer,
  createCheckGame,
  finishOrder,
  startNextRound,
  tick,
  viewFor,
  type CheckAction,
  type CheckEvent,
  type CheckSettings,
  type CheckState,
  type DropPolicy,
  type PublicUser,
  type TableInfo,
  type TableSeat,
} from '@fgn/shared';
import { userForToken } from '../accounts/sessions.js';
import { toPublic } from '../accounts/users.js';
import { recordAwards } from '../leaderboard/leaderboard.js';
import { lobbyServices, notifyLeftTable, notifyTableEnded } from './LobbyRoom.js';
import { openTables } from './tables.js';
import { TABLE_SERVER_KEY } from './tableKey.js';

export interface CreateTableOptions {
  serverKey: string;
  hostId: number;
  seats: Omit<TableSeat, 'connected' | 'bot'>[];
  settings: CheckSettings;
  dropPolicy: DropPolicy;
  /** Tests only: a fixed shuffle. */
  seed?: number;
}

type TableClient = Client<{ auth: PublicUser }>;

/** Table timings. Tests shorten them; the game itself uses these defaults. */
export const tableTiming = {
  tickMs: 250,
  /** Elimination: pause between rounds so everyone can see who's out. */
  nextRoundDelayMs: 5000,
  /** How long an away player's turn waits before the drop policy plays it. */
  dropTimeoutMs: DROP_TIMEOUT_MS,
  /** The table closes after this long with nobody at it. */
  abandonMs: 5 * 60_000,
  /** Pause between test-bot moves. */
  botMoveMs: BOT_DELAY_MS.check as number,
};
/** Seconds a dropped player's seat waits for a quick reconnect. */
const RECONNECT_SECONDS = 120;
/** A finished table closes after this long, so nobody stays stuck at it. */
const FINISHED_CLOSE_MS = 90_000;

const suitBody = z.object({ suit: z.enum(SUITS) });
const playBody = z.object({ cardId: z.string().max(4), suit: z.enum(SUITS).optional() });
const catchBody = z.object({ targetId: z.number().int().positive() });
const emptyBody = z.unknown();
const reactBody = z.object({ emoji: z.enum(TABLE_REACTIONS) });

export class CheckTableRoom extends Room<{ client: TableClient }> {
  override maxClients = 12; // 6 seats, plus room for a cousin replacing their own old connection
  private game!: CheckState;
  private info!: TableInfo;
  private sessionOf = new Map<number, string>();
  private droppedSince = new Map<number, number>();
  private pointsRecorded = false;
  private roundOverAt: number | null = null;
  private seed: number | undefined;
  private lastRoundSent = 1;
  private emptySince: number | null = null;
  /** Set while the table is closing, so nobody's seat is held for reconnection. */
  private closing = false;
  private lastReactionAt = new Map<number, number>();
  /** Cousins who chose to leave this table (they won't be back). */
  private leftForGood = new Set<number>();
  /** When the game finished (finished tables close after a while). */
  private finishedSince: number | null = null;
  private lastBotMoveAt = 0;

  override onCreate(options: CreateTableOptions): void {
    if (options?.serverKey !== TABLE_SERVER_KEY) {
      throw new ServerError(403, 'Tables are started by the host in the lobby.');
    }
    openTables.set(this.roomId, { playerLeft: (userId) => this.playerLeft(userId) });
    void this.setPrivate(true); // never listed or matched: you join by invitation only
    // Stay open when everyone steps out for a moment (e.g. back to the lobby);
    // onTick closes the table after a while with nobody at it.
    this.autoDispose = false;
    this.emptySince = Date.now();
    this.seed = options.seed;
    this.info = {
      roomId: this.roomId,
      hostId: options.hostId,
      // Test bots are always "here", and always played by the server.
      seats: options.seats.map((s) => ({
        ...s,
        isBot: !!s.isBot,
        connected: !!s.isBot,
        bot: !!s.isBot,
      })),
      settings: options.settings,
      dropPolicy: options.dropPolicy,
      matchNumber: 1,
    };
    this.game = createCheckGame(
      this.info.seats.map((s) => s.userId),
      options.settings,
      this.seed,
    );
    // Everyone starts "away" until they arrive, so the drop timer covers no-shows too.
    const now = Date.now();
    for (const s of this.info.seats) if (!s.isBot) this.droppedSince.set(s.userId, now);

    // Each request is checked twice: its shape here (zod), then the game rules in act().
    this.onMessage(TABLE_SEND.play, playBody, (client, b) =>
      this.applyFor(client, (playerId) => ({
        type: 'play',
        playerId,
        cardId: b.cardId,
        ...(b.suit ? { suit: b.suit } : {}),
      })),
    );
    this.onMessage(TABLE_SEND.draw, emptyBody, (client) =>
      this.applyFor(client, (playerId) => ({ type: 'draw', playerId })),
    );
    this.onMessage(TABLE_SEND.chooseSuit, suitBody, (client, b) =>
      this.applyFor(client, (playerId) => ({ type: 'chooseSuit', playerId, suit: b.suit })),
    );
    this.onMessage(TABLE_SEND.sayCheck, emptyBody, (client) =>
      this.applyFor(client, (playerId) => ({ type: 'sayCheck', playerId })),
    );
    this.onMessage(TABLE_SEND.sayGame, emptyBody, (client) =>
      this.applyFor(client, (playerId) => ({ type: 'sayGame', playerId })),
    );
    this.onMessage(TABLE_SEND.catch, catchBody, (client, b) =>
      this.applyFor(client, (playerId) => ({ type: 'catch', playerId, targetId: b.targetId })),
    );
    // Messages sent during onJoin can arrive before the browser is listening, so the
    // browser asks for its first view once it's ready.
    this.onMessage(TABLE_SEND.hello, emptyBody, (client) => {
      if (!this.ownsSeat(client)) return;
      client.send(TABLE_RECEIVE.info, this.info);
      client.send(TABLE_RECEIVE.view, viewFor(this.game, client.auth!.id));
    });
    // Quick reactions: at most one per second each, so nobody can flood the table.
    this.onMessage(TABLE_SEND.react, reactBody, (client, { emoji }) => {
      const userId = this.seatOf(client);
      if (userId === null) return;
      const now = Date.now();
      if (now - (this.lastReactionAt.get(userId) ?? 0) < 1000) return;
      this.lastReactionAt.set(userId, now);
      this.broadcast(TABLE_RECEIVE.reaction, { userId, emoji });
    });
    this.onMessage(TABLE_SEND.rematch, emptyBody, (client) => this.rematch(client));
    this.onMessage(TABLE_SEND.endGame, emptyBody, (client) => this.endGame(client));

    this.clock.setInterval(() => this.onTick(), tableTiming.tickMs);
  }

  override async onAuth(_client: Client, _options: unknown, context: AuthContext) {
    const db = lobbyServices.db;
    const user = db && context.token ? await userForToken(db, context.token) : null;
    if (!user) throw new ServerError(401, 'Please sign in again.');
    if (!this.info.seats.some((s) => s.userId === user.id)) {
      throw new ServerError(403, "You're not seated at this table.");
    }
    return toPublic(user);
  }

  override onJoin(client: TableClient): void {
    const user = client.auth!;
    const old = this.sessionOf.get(user.id);
    if (old && old !== client.sessionId) this.clients.get(old)?.leave(); // newest tab wins
    this.sessionOf.set(user.id, client.sessionId);
    this.leftForGood.delete(user.id);
    this.markConnected(user.id, true);
    client.send(TABLE_RECEIVE.info, this.info);
    client.send(TABLE_RECEIVE.view, viewFor(this.game, user.id));
  }

  override async onDrop(client: TableClient): Promise<void> {
    if (this.closing || !this.ownsSeat(client)) return;
    this.markConnected(client.auth!.id, false);
    await this.allowReconnection(client, RECONNECT_SECONDS);
  }

  override onReconnect(client: TableClient): void {
    if (!this.ownsSeat(client)) return;
    this.markConnected(client.auth!.id, true);
    client.send(TABLE_RECEIVE.info, this.info);
    client.send(TABLE_RECEIVE.view, viewFor(this.game, client.auth!.id));
  }

  override onLeave(client: TableClient): void {
    if (!this.ownsSeat(client)) return;
    const userId = client.auth!.id;
    this.sessionOf.delete(userId);
    this.markConnected(userId, false);
    // The game is over: going back to the fire means you're done here.
    if (this.isFinished()) this.playerLeft(userId);
  }

  /** Has this game (and, for Cochon Tapé, the chase) finished? */
  private isFinished(): boolean {
    return this.game.phase === 'match-over';
  }

  /** A cousin is done with this table. When every cousin is, the table closes. */
  private playerLeft(userId: number): void {
    this.leftForGood.add(userId);
    notifyLeftTable(this.roomId, userId);
    const humans = this.info.seats.filter((s) => !s.isBot);
    if (humans.every((s) => this.leftForGood.has(s.userId))) this.close();
  }

  override onDispose(): void {
    openTables.delete(this.roomId);
    notifyTableEnded(this.roomId);
  }

  // ------------------------------------------------------------------ helpers

  private ownsSeat(client: TableClient): boolean {
    const id = client.auth?.id;
    return id !== undefined && this.sessionOf.get(id) === client.sessionId;
  }

  private seatOf(client: TableClient): number | null {
    return this.ownsSeat(client) ? client.auth!.id : null;
  }

  private isHostOrAdmin(client: TableClient): boolean {
    return !!client.auth && (client.auth.id === this.info.hostId || client.auth.isAdmin);
  }

  private markConnected(userId: number, connected: boolean): void {
    const seat = this.info.seats.find((s) => s.userId === userId);
    if (!seat) return;
    seat.connected = connected;
    if (connected) {
      seat.bot = false;
      this.droppedSince.delete(userId);
    } else if (!this.droppedSince.has(userId)) {
      this.droppedSince.set(userId, Date.now());
    }
    this.broadcast(TABLE_RECEIVE.info, this.info);
  }

  /** Build the action for this player's seat (ignored if they don't own a seat). */
  private applyFor(client: TableClient, build: (playerId: number) => CheckAction): void {
    const playerId = this.seatOf(client);
    if (playerId !== null) this.apply(build(playerId), client);
  }

  /** Run one action through the rules; tell the player if it wasn't allowed. */
  private apply(action: CheckAction, client?: TableClient): void {
    const result = act(this.game, action, Date.now());
    if (!result.ok) {
      client?.send(TABLE_RECEIVE.refused, { reason: result.reason });
      return;
    }
    this.afterChange(result.events);
  }

  private afterChange(events: CheckEvent[]): void {
    if (events.length) this.broadcast(TABLE_RECEIVE.events, events);
    if (this.game.phase === 'round-over' && this.roundOverAt === null)
      this.roundOverAt = Date.now();
    if (this.game.phase === 'match-over') void this.recordPoints();
    this.sendViews();
  }

  /** Everyone gets their own private view (nothing else). */
  private sendViews(): void {
    for (const client of this.clients) {
      if (this.ownsSeat(client))
        client.send(TABLE_RECEIVE.view, viewFor(this.game, client.auth!.id));
    }
  }

  private onTick(): void {
    const now = Date.now();
    if (!this.isFinished()) this.finishedSince = null;
    else if (this.finishedSince === null) this.finishedSince = now;
    else if (now - this.finishedSince >= FINISHED_CLOSE_MS) {
      this.close();
      return;
    }
    if (this.clients.length > 0) this.emptySince = null;
    else if (this.emptySince === null) this.emptySince = now;
    else if (now - this.emptySince >= tableTiming.abandonMs) {
      this.close();
      return;
    }
    const events = tick(this.game, now);

    if (
      this.game.phase === 'round-over' &&
      this.roundOverAt !== null &&
      now - this.roundOverAt >= tableTiming.nextRoundDelayMs
    ) {
      startNextRound(this.game);
      this.roundOverAt = null; // everyone's new hand arrives with their next view
    }

    // Test bots: one move at a time, with a pause so humans can follow.
    if (now - this.lastBotMoveAt >= tableTiming.botMoveMs) {
      for (const seat of this.info.seats) {
        if (!seat.isBot) continue;
        const action = botAction(this.game, seat.userId);
        if (!action) continue;
        const result = act(this.game, action, now);
        if (result.ok) events.push(...result.events);
        this.lastBotMoveAt = now;
        break;
      }
    }

    // Away players: after the timeout, the host's drop policy plays their turn.
    for (const seat of this.info.seats) {
      const since = this.droppedSince.get(seat.userId);
      if (since === undefined || now - since < tableTiming.dropTimeoutMs) continue;
      const action = this.awayAction(seat.userId);
      if (!action) continue;
      if (this.info.dropPolicy === 'bot' && !seat.bot) {
        seat.bot = true;
        this.broadcast(TABLE_RECEIVE.info, this.info);
      }
      const result = act(this.game, action, now);
      if (result.ok) events.push(...result.events);
      break; // one automatic move per tick keeps things readable for the humans
    }

    if (events.length || this.game.round !== this.lastRoundSent) {
      this.lastRoundSent = this.game.round;
      this.afterChange(events);
    }
  }

  private awayAction(userId: number): CheckAction | null {
    const suggestion = botAction(this.game, userId);
    if (!suggestion) return null;
    if (this.info.dropPolicy === 'bot') return suggestion;
    // "auto-draw": no clever moves, just keep the game going.
    if (suggestion.type === 'chooseSuit') return suggestion;
    if (suggestion.type === 'play' || suggestion.type === 'draw')
      return { type: 'draw', playerId: userId };
    return null;
  }

  private async recordPoints(): Promise<void> {
    if (this.pointsRecorded || !lobbyServices.db) return;
    this.pointsRecorded = true;
    const awards = checkGamePoints(
      finishOrder(this.game),
      this.game.settings.format === 'elimination',
    );
    this.broadcast(TABLE_RECEIVE.pointsEarned, {
      totals: totalsByPlayer(awards.filter((a) => !isBotId(a.userId))),
      kind: 'game',
    });
    try {
      await recordAwards(lobbyServices.db, 'check', awards, {
        matchId: `${this.roomId}-${this.info.matchNumber}`,
      });
    } catch (error) {
      console.error('Could not save Check Game points:', error);
    }
  }

  private rematch(client: TableClient): void {
    if (!this.isHostOrAdmin(client) || this.game.phase !== 'match-over') return;
    this.info.matchNumber += 1;
    this.game = createCheckGame(
      this.info.seats.map((s) => s.userId),
      this.info.settings,
      this.seed === undefined ? undefined : this.seed + this.info.matchNumber,
    );
    this.pointsRecorded = false;
    this.roundOverAt = null;
    this.broadcast(TABLE_RECEIVE.info, this.info);
    this.sendViews();
  }

  private endGame(client: TableClient): void {
    if (!this.isHostOrAdmin(client)) return;
    this.broadcast(TABLE_RECEIVE.ended, { by: client.auth!.nickname });
    this.close();
  }

  /** Close the table and free its players in the lobby straight away. */
  private close(): void {
    if (this.closing) return;
    this.closing = true;
    notifyTableEnded(this.roomId);
    void this.disconnect(TABLE_CLOSE.ended);
  }
}
