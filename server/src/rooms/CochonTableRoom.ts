/**
 * One Cochon Tapé table (3 to 8 cousins), then the chase.
 *
 * The server holds the whole game. Each player only ever receives their own
 * `CochonView`, so nobody's hand can leak. For the HIDE race the server measures
 * each player's round-trip time (ping/pong every couple of seconds) and adjusts their
 * hide time by it, so a cousin on a slow connection isn't unfairly last. Client clocks
 * are never trusted.
 *
 * Seats belong to accounts, not connections: a dropped phone comes back to its seat.
 * While someone is away, their card is passed for them and they're left out of the
 * race (host option).
 */
import { Room, ServerError, type AuthContext, type Client } from '@colyseus/core';
import { z } from 'zod';
import {
  BOT_DELAY_MS,
  botDelay,
  boost,
  chaseBotButtons,
  chaseBotDirection,
  flap,
  cochonBotAction,
  cochonBotIntent,
  COCHON_CHASE_DELAY_MS,
  COCHON_NEXT_ROUND_MS,
  COCHON_RECEIVE,
  COCHON_SEND,
  TABLE_CLOSE,
  TABLE_REACTIONS,
  adjustedHideTime,
  chaseSnapshot,
  cochonAct,
  chasePoints,
  cochonGamePoints,
  isBotId,
  totalsByPlayer,
  type ChaseEvent,
  cochonNextRound,
  cochonStandings,
  cochonTick,
  cochonViewFor,
  createChase,
  createCochonGame,
  seededRandom,
  setInput,
  stepChase,
  type ChaseState,
  type CochonAction,
  type CochonEvent,
  type CochonSettings,
  type CochonState,
  type CochonTableInfo,
  type PublicUser,
  type TableSeat,
} from '@fgn/shared';
import { userForToken } from '../accounts/sessions.js';
import { toPublic } from '../accounts/users.js';
import { recordAwards } from '../leaderboard/leaderboard.js';
import { lobbyServices, notifyLeftTable, notifyTableEnded } from './LobbyRoom.js';
import { openTables } from './tables.js';
import { TABLE_SERVER_KEY } from './tableKey.js';

export interface CreateCochonOptions {
  serverKey: string;
  hostId: number;
  seats: Omit<TableSeat, 'connected' | 'bot'>[];
  settings: CochonSettings;
  /** Tests only: a fixed shuffle. */
  seed?: number;
  /** Testing tool: skip the cards and go straight to the chase, with this runner. */
  practice?: { runnerId: number };
}

type TableClient = Client<{ auth: PublicUser }>;

/** Timings. Tests shorten them; the game uses these defaults. */
export const cochonTiming = {
  tickMs: 100,
  chaseStepMs: 66, // ~15 updates a second
  pingMs: 2000,
  nextRoundMs: COCHON_NEXT_ROUND_MS,
  chaseDelayMs: COCHON_CHASE_DELAY_MS,
  abandonMs: 5 * 60_000,
  /** Bots' thinking time is multiplied by this (tests speed them up). */
  botDelayScale: 1,
};
const RECONNECT_SECONDS = 120;
/** A finished table closes after this long, so nobody stays stuck at it. */
const FINISHED_CLOSE_MS = 90_000;
/** Practice chase: a short countdown before it starts. */
const PRACTICE_COUNTDOWN_MS = 3000;
/** Until we've measured someone, assume this round trip. */
const DEFAULT_RTT = 150;

const passBody = z.object({ cardId: z.string().max(4) });
const pongBody = z.object({ n: z.number().int().nonnegative() });
const moveBody = z.object({ x: z.number().min(-1.5).max(1.5), y: z.number().min(-1.5).max(1.5) });
const helloBody = z.object({ lowData: z.boolean().optional() }).optional();
const reactBody = z.object({ emoji: z.enum(TABLE_REACTIONS) });
const emptyBody = z.unknown();

export class CochonTableRoom extends Room<{ client: TableClient }> {
  override maxClients = 16;
  private game!: CochonState;
  private info!: CochonTableInfo;
  private random!: () => number;
  private chase: ChaseState | null = null;
  private lastChaseStep = 0;
  private sessionOf = new Map<number, string>();
  /** Measured round-trip times (smoothed), per player. */
  private rtt = new Map<number, number>();
  private pingSent = new Map<number, { n: number; at: number }>();
  private pingCounter = 0;
  private lowData = new Set<number>();
  private chaseFrame = 0;
  private roundOverAt: number | null = null;
  private gameOverAt: number | null = null;
  private pointsRecorded = false;
  private chasePointsRecorded = false;
  /** Flaps landed per chaser in the current chase. */
  private flapsBy: Record<number, number> = {};
  private emptySince: number | null = null;
  private closing = false;
  private lastReactionAt = new Map<number, number>();
  /** Cousins who chose to leave this table (they won't be back). */
  private leftForGood = new Set<number>();
  /** When the game finished (finished tables close after a while). */
  private finishedSince: number | null = null;
  /** Practice chase runner (testing tool), or null for a real game. */
  private practiceRunner: number | null = null;
  /** Per bot: what it means to do, and when (a human-like pause first). */
  private botPlans = new Map<number, { key: string; at: number }>();

  override onCreate(options: CreateCochonOptions): void {
    if (options?.serverKey !== TABLE_SERVER_KEY) {
      throw new ServerError(403, 'Tables are started by the host in the lobby.');
    }
    openTables.set(this.roomId, { playerLeft: (userId) => this.playerLeft(userId) });
    void this.setPrivate(true);
    this.autoDispose = false;
    this.emptySince = Date.now();
    this.random = options.seed === undefined ? Math.random : seededRandom(options.seed);
    this.info = {
      roomId: this.roomId,
      hostId: options.hostId,
      // Test bots are always "here", and played by the server.
      seats: options.seats.map((s) => ({ ...s, isBot: !!s.isBot, connected: !!s.isBot })),
      settings: options.settings,
      matchNumber: 1,
      chase: null,
      practice: !!options.practice,
    };
    this.practiceRunner = options.practice?.runnerId ?? null;
    this.newGame();

    this.onMessage(COCHON_SEND.pass, passBody, (client, b) =>
      this.applyFor(client, (playerId) => ({ type: 'pass', playerId, cardId: b.cardId })),
    );
    this.onMessage(COCHON_SEND.hide, emptyBody, (client) => {
      const arrival = Date.now();
      this.applyFor(client, (playerId) => {
        const rtt = this.rtt.get(playerId) ?? DEFAULT_RTT;
        return { type: 'hide', playerId, at: adjustedHideTime(arrival, rtt), rtt };
      });
    });
    this.onMessage(COCHON_SEND.pong, pongBody, (client, { n }) => {
      const userId = this.seatOf(client);
      const sent = userId === null ? undefined : this.pingSent.get(userId);
      if (userId === null || !sent || sent.n !== n) return;
      const sample = Date.now() - sent.at;
      const old = this.rtt.get(userId);
      // Smooth it, so one slow moment doesn't swing the result.
      this.rtt.set(userId, old === undefined ? sample : old * 0.7 + sample * 0.3);
      this.pingSent.delete(userId);
    });
    this.onMessage(COCHON_SEND.move, moveBody, (client, dir) => {
      const userId = this.seatOf(client);
      if (userId !== null && this.chase) setInput(this.chase, userId, dir);
    });
    this.onMessage(COCHON_SEND.hello, helloBody, (client, body) => {
      const userId = this.seatOf(client);
      if (userId === null) return;
      if (body?.lowData) this.lowData.add(userId);
      else this.lowData.delete(userId);
      client.send(COCHON_RECEIVE.info, this.info);
      client.send(COCHON_RECEIVE.view, cochonViewFor(this.game, userId));
      if (this.chase) client.send(COCHON_RECEIVE.chase, chaseSnapshot(this.chase, Date.now()));
    });
    this.onMessage(COCHON_SEND.react, reactBody, (client, { emoji }) => {
      const userId = this.seatOf(client);
      if (userId === null) return;
      const now = Date.now();
      if (now - (this.lastReactionAt.get(userId) ?? 0) < 1000) return;
      this.lastReactionAt.set(userId, now);
      this.broadcast(COCHON_RECEIVE.reaction, { userId, emoji });
    });
    this.onMessage(COCHON_SEND.rematch, emptyBody, (client) => this.rematch(client));
    this.onMessage(COCHON_SEND.endGame, emptyBody, (client) => this.endGame(client));
    this.onMessage(COCHON_SEND.boost, emptyBody, (client) => {
      const userId = this.seatOf(client);
      if (userId === null || !this.chase) return;
      const e = boost(this.chase, userId, Date.now());
      if (e) {
        this.noteChaseEvents([e]);
        this.broadcast(COCHON_RECEIVE.chaseEvents, [e]);
      }
    });
    this.onMessage(COCHON_SEND.flap, emptyBody, (client) => {
      const userId = this.seatOf(client);
      if (userId === null || !this.chase) return;
      const e = flap(this.chase, userId, Date.now());
      if (e) {
        this.noteChaseEvents([e]);
        this.broadcast(COCHON_RECEIVE.chaseEvents, [e]);
      }
    });
    this.onMessage(COCHON_SEND.skipChase, emptyBody, (client) => {
      if (!this.isHostOrAdmin(client) || !this.chase || this.chase.outcome) return;
      this.chase.outcome = 'timeout';
      this.chase.endedAt = Date.now();
      this.broadcast(COCHON_RECEIVE.chaseEvents, [{ type: 'timeout' }]);
      void this.recordChasePoints();
      this.broadcast(COCHON_RECEIVE.chase, chaseSnapshot(this.chase, Date.now()));
    });

    this.clock.setInterval(() => this.onTick(), cochonTiming.tickMs);
    this.clock.setInterval(() => this.onChaseStep(), cochonTiming.chaseStepMs);
    this.clock.setInterval(() => this.sendPings(), cochonTiming.pingMs);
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
    client.send(COCHON_RECEIVE.info, this.info);
    client.send(COCHON_RECEIVE.view, cochonViewFor(this.game, user.id));
  }

  override async onDrop(client: TableClient): Promise<void> {
    if (this.closing || !this.ownsSeat(client)) return;
    this.markConnected(client.auth!.id, false);
    await this.allowReconnection(client, RECONNECT_SECONDS);
  }

  override onReconnect(client: TableClient): void {
    if (!this.ownsSeat(client)) return;
    this.markConnected(client.auth!.id, true);
    client.send(COCHON_RECEIVE.info, this.info);
    client.send(COCHON_RECEIVE.view, cochonViewFor(this.game, client.auth!.id));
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
    return this.game.phase === 'game-over' && (!this.info.chase || this.chase?.outcome != null);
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

  private newGame(): void {
    this.game = createCochonGame(
      this.info.seats.map((s) => s.userId),
      this.info.settings,
      this.random,
    );
    this.game.away = this.info.seats.filter((s) => !s.connected).map((s) => s.userId);
    this.chase = null;
    this.info.chase = null;
    this.roundOverAt = null;
    this.gameOverAt = null;
    this.pointsRecorded = false;
    this.chasePointsRecorded = false;
    this.flapsBy = {};
    if (this.practiceRunner !== null) this.setUpPractice(this.practiceRunner);
  }

  /** Practice chase: no cards, the runner is "already" the Cochon Tapé, no points. */
  private setUpPractice(runnerId: number): void {
    const now = Date.now();
    const runner = this.game.players.find((p) => p.id === runnerId);
    if (runner) runner.syllables = 4;
    this.game.phase = 'game-over';
    this.game.cochonTapeId = runnerId;
    this.game.deadline = null;
    this.gameOverAt = now;
    this.pointsRecorded = true; // never saved
    this.info.chase = { runnerId, startsAt: now + PRACTICE_COUNTDOWN_MS };
  }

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
    this.game.away = this.info.seats.filter((s) => !s.connected).map((s) => s.userId);
    if (!connected && this.chase) setInput(this.chase, userId, { x: 0, y: 0 });
    this.broadcast(COCHON_RECEIVE.info, this.info);
  }

  private applyFor(client: TableClient, build: (playerId: number) => CochonAction): void {
    const playerId = this.seatOf(client);
    if (playerId === null) return;
    const result = cochonAct(this.game, build(playerId), this.random, Date.now());
    if (!result.ok) {
      client.send(COCHON_RECEIVE.refused, { reason: result.reason });
      return;
    }
    this.afterChange(result.events);
  }

  private afterChange(events: CochonEvent[]): void {
    if (events.length) this.broadcast(COCHON_RECEIVE.events, events);
    const now = Date.now();
    if (this.game.phase === 'round-over' && this.roundOverAt === null) this.roundOverAt = now;
    if (this.game.phase === 'game-over' && this.gameOverAt === null) {
      this.gameOverAt = now;
      void this.recordPoints();
      if (this.game.settings.chase && this.game.cochonTapeId !== null) {
        this.info.chase = {
          runnerId: this.game.cochonTapeId,
          startsAt: now + cochonTiming.chaseDelayMs,
        };
        this.broadcast(COCHON_RECEIVE.info, this.info);
      }
    }
    this.sendViews();
  }

  private sendViews(): void {
    for (const client of this.clients) {
      if (this.ownsSeat(client))
        client.send(COCHON_RECEIVE.view, cochonViewFor(this.game, client.auth!.id));
    }
  }

  private sendPings(): void {
    for (const client of this.clients) {
      const userId = this.seatOf(client);
      if (userId === null) continue;
      const n = ++this.pingCounter;
      this.pingSent.set(userId, { n, at: Date.now() });
      client.send(COCHON_RECEIVE.ping, { n });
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
    else if (now - this.emptySince >= cochonTiming.abandonMs) {
      this.close();
      return;
    }

    const events = cochonTick(this.game, this.random, now);
    if (
      this.game.phase === 'round-over' &&
      this.roundOverAt !== null &&
      now - this.roundOverAt >= cochonTiming.nextRoundMs
    ) {
      this.roundOverAt = null;
      events.push(...cochonNextRound(this.game, this.random, now));
    }
    events.push(...this.botMoves(now));
    if (events.length) this.afterChange(events);

    // The chase starts once the "Cochon Tapé!" reveal has played.
    const plan = this.info.chase;
    if (plan && !this.chase && now >= plan.startsAt) {
      const chasers = this.info.seats.map((s) => s.userId).filter((id) => id !== plan.runnerId);
      this.chase = createChase(
        plan.runnerId,
        chasers,
        {
          headStartMs: this.info.settings.chaseHeadStart * 1000,
          timeLimitMs: this.info.settings.chaseSeconds * 1000,
          autoFlap: this.info.settings.autoFlap,
        },
        now,
      );
      this.lastChaseStep = now;
    }
  }

  private onChaseStep(): void {
    const chase = this.chase;
    if (!chase || chase.outcome) return;
    const now = Date.now();
    for (const seat of this.info.seats) {
      if (!seat.isBot) continue;
      // Route planning is the costly part: bots re-plan 5 times a second.
      if (this.chaseFrame % 3 === 0) {
        setInput(chase, seat.userId, chaseBotDirection(chase, seat.userId, this.random));
      }
      const buttons = chaseBotButtons(chase, seat.userId, this.random);
      const pressed = [
        buttons.boost ? boost(chase, seat.userId, now) : null,
        buttons.flap ? flap(chase, seat.userId, now) : null,
      ].filter((e) => e !== null);
      if (pressed.length) {
        this.noteChaseEvents(pressed);
        this.broadcast(COCHON_RECEIVE.chaseEvents, pressed);
      }
    }
    const events = stepChase(chase, now - this.lastChaseStep, now, this.random);
    this.lastChaseStep = now;
    if (events.length) {
      this.noteChaseEvents(events);
      this.broadcast(COCHON_RECEIVE.chaseEvents, events);
    }
    if (chase.outcome) void this.recordChasePoints();
    // Low data mode: every other frame (the browser smooths the gaps).
    this.chaseFrame += 1;
    const snapshot = chaseSnapshot(chase, now);
    for (const client of this.clients) {
      const userId = this.seatOf(client);
      if (userId === null) continue;
      if (this.lowData.has(userId) && this.chaseFrame % 2 === 1 && !chase.outcome) continue;
      client.send(COCHON_RECEIVE.chase, snapshot);
    }
  }

  /** Test bots: decide, wait a moment like a person would, then act. */
  private botMoves(now: number): CochonEvent[] {
    const events: CochonEvent[] = [];
    for (const seat of this.info.seats) {
      if (!seat.isBot) continue;
      const intent = cochonBotIntent(this.game, seat.userId);
      if (!intent) {
        this.botPlans.delete(seat.userId);
        continue;
      }
      const key = `${this.game.round}:${this.game.phase}:${JSON.stringify(intent)}`;
      const plan = this.botPlans.get(seat.userId);
      if (plan?.key !== key) {
        const range =
          intent.kind === 'pass'
            ? BOT_DELAY_MS.pass
            : intent.kind === 'hideWithFamily'
              ? BOT_DELAY_MS.hideWithFamily
              : BOT_DELAY_MS.hideInRace;
        this.botPlans.set(seat.userId, {
          key,
          at: now + botDelay(range, this.random) * cochonTiming.botDelayScale,
        });
        continue;
      }
      if (now < plan.at) continue;
      this.botPlans.delete(seat.userId);
      const result = cochonAct(
        this.game,
        cochonBotAction(intent, seat.userId, now),
        this.random,
        now,
      );
      if (result.ok) events.push(...result.events);
    }
    return events;
  }

  private async recordPoints(): Promise<void> {
    if (this.pointsRecorded || !lobbyServices.db) return;
    this.pointsRecorded = true;
    const awards = cochonGamePoints(cochonStandings(this.game), this.game.cochonTapeId);
    this.broadcast(COCHON_RECEIVE.pointsEarned, {
      totals: totalsByPlayer(awards.filter((a) => !isBotId(a.userId))),
      kind: 'game',
    });
    try {
      await recordAwards(lobbyServices.db, 'cochon', awards, {
        matchId: `${this.roomId}-${this.info.matchNumber}`,
      });
    } catch (error) {
      console.error('Could not save Cochon Tapé points:', error);
    }
  }

  /** Count flaps per chaser as they happen (for chase points). */
  private noteChaseEvents(events: ChaseEvent[]): void {
    for (const e of events) {
      if (e.type === 'bonk') this.flapsBy[e.by] = (this.flapsBy[e.by] ?? 0) + 1;
    }
  }

  /** The chase ended: +3 for reaching the tree, +1 per flap (max 3). Not in practice. */
  private async recordChasePoints(): Promise<void> {
    const chase = this.chase;
    if (!chase?.outcome || this.chasePointsRecorded || this.practiceRunner !== null) return;
    this.chasePointsRecorded = true;
    const awards = chasePoints(chase.runnerId, chase.outcome === 'safe', this.flapsBy).filter(
      (a) => !isBotId(a.userId),
    );
    this.broadcast(COCHON_RECEIVE.pointsEarned, { totals: totalsByPlayer(awards), kind: 'chase' });
    if (!lobbyServices.db || !awards.length) return;
    try {
      await recordAwards(lobbyServices.db, 'cochon', awards, {
        matchId: `${this.roomId}-${this.info.matchNumber}-chase`,
      });
    } catch (error) {
      console.error('Could not save chase points:', error);
    }
  }

  private rematch(client: TableClient): void {
    if (!this.isHostOrAdmin(client) || this.game.phase !== 'game-over') return;
    this.info.matchNumber += 1;
    this.newGame();
    this.broadcast(COCHON_RECEIVE.info, this.info);
    this.sendViews();
  }

  private endGame(client: TableClient): void {
    if (!this.isHostOrAdmin(client)) return;
    this.broadcast(COCHON_RECEIVE.ended, { by: client.auth!.nickname });
    this.close();
  }

  private close(): void {
    if (this.closing) return;
    this.closing = true;
    notifyTableEnded(this.roomId);
    void this.disconnect(TABLE_CLOSE.ended);
  }
}
