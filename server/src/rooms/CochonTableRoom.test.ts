/**
 * Cochon Tapé tables, end to end: started from the lobby, joined by real connections.
 * (The rules themselves are tested in shared/src/cochon.)
 */
import type { Room } from '@colyseus/sdk';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  COCHON_RECEIVE,
  COCHON_SEND,
  LOBBY_RECEIVE,
  LOBBY_SEND,
  type ChaseSnapshot,
  type CochonTableInfo,
  type CochonView,
} from '@fgn/shared';
import { getLeaderboard } from '../leaderboard/leaderboard.js';
import { startGameTestServer, until, type GameTestServer } from '../testing/gameTestServer.js';
import { cochonTiming } from './CochonTableRoom.js';

let server: GameTestServer;
const normalTiming = { ...cochonTiming };

beforeAll(async () => {
  server = await startGameTestServer();
});
afterEach(async () => {
  Object.assign(cochonTiming, normalTiming);
  await server.leaveAll();
  await new Promise((r) => setTimeout(r, 50));
});
afterAll(() => server.close());

async function startTable(count: number, settings: object = {}) {
  const cousins = [];
  for (let i = 0; i < count; i++) cousins.push(await server.makeCousin());
  const lobbies: Room[] = [];
  for (const c of cousins) lobbies.push(await server.joinLobby(c.token));
  await until(() => lobbies[0]!.state.players.size === count);
  let started: { roomId: string; gameId: string; playerIds: number[] } | null = null;
  const notices: string[] = [];
  lobbies[0]!.onMessage(LOBBY_RECEIVE.tableStarted, (m: typeof started) => (started = m));
  lobbies[0]!.onMessage(LOBBY_RECEIVE.notice, (m: { text: string }) => notices.push(m.text));
  for (const lobby of lobbies) lobby.send(LOBBY_SEND.ready, { ready: true });
  await until(() =>
    [...lobbies[0]!.state.players.values()].every((p: { ready: boolean }) => p.ready),
  );
  lobbies[0]!.send(LOBBY_SEND.startCochon, { settings });
  return { cousins, lobbies, started: () => started, notices };
}

async function sit(token: string, roomId: string) {
  const room = await server.joinTable(token, roomId);
  const seen = {
    view: null as CochonView | null,
    info: null as CochonTableInfo | null,
    chase: null as ChaseSnapshot | null,
    refused: null as string | null,
  };
  room.onMessage(COCHON_RECEIVE.view, (v: CochonView) => (seen.view = v));
  room.onMessage(COCHON_RECEIVE.info, (i: CochonTableInfo) => (seen.info = i));
  room.onMessage(COCHON_RECEIVE.chase, (c: ChaseSnapshot) => (seen.chase = c));
  room.onMessage(COCHON_RECEIVE.refused, (r: { reason: string }) => (seen.refused = r.reason));
  room.onMessage(COCHON_RECEIVE.ping, (p: { n: number }) => room.send(COCHON_SEND.pong, p));
  for (const type of [COCHON_RECEIVE.events, COCHON_RECEIVE.chaseEvents, COCHON_RECEIVE.reaction])
    room.onMessage(type, () => undefined);
  room.send(COCHON_SEND.hello, {});
  await until(() => seen.view !== null && seen.info !== null);
  return { room, seen };
}

describe('Cochon Tapé tables', () => {
  it('needs at least 3 ready cousins', async () => {
    const { notices, started } = await startTable(2);
    await until(() => notices.length > 0);
    expect(notices[0]).toMatch(/at least 3/);
    expect(started()).toBeNull();
  });

  it('deals private hands: you see your cards, others only as counts', async () => {
    const { cousins, started, lobbies } = await startTable(3);
    await until(() => started() !== null);
    const { roomId, gameId } = started()!;
    expect(gameId).toBe('cochon');
    const firstPlayer = () => [...lobbies[0]!.state.players.values()][0] as { tableGame: string };
    await until(() => firstPlayer().tableGame === 'cochon');
    const seats = await Promise.all(cousins.map((c) => sit(c.token, roomId)));
    for (const { seen } of seats) {
      const v = seen.view!;
      expect(v.hand.length).toBeGreaterThanOrEqual(4);
      expect(JSON.stringify(v)).not.toContain('"hand":[{'.repeat(2)); // only one hand inside
      expect(v.players.every((p) => typeof p.cardCount === 'number')).toBe(true);
    }
    expect(seats.map((s) => s.seen.view!.hand.length).sort()).toEqual([4, 4, 5]);
  });

  it('passing goes round, and the card just received is refused', async () => {
    const { cousins, started } = await startTable(3, { passSeconds: 0 });
    await until(() => started() !== null);
    const seats = await Promise.all(cousins.map((c) => sit(c.token, started()!.roomId)));
    const starterId = seats[0]!.seen.view!.turnPlayerId!;
    const starter = seats.find((s) => s.seen.view!.you === starterId)!;
    const cardId = starter.seen.view!.hand[0]!.id;
    starter.room.send(COCHON_SEND.pass, { cardId });
    const receiver = await (async () => {
      await until(() => seats.some((s) => s.seen.view!.justReceived === cardId));
      return seats.find((s) => s.seen.view!.justReceived === cardId)!;
    })();
    expect(receiver.seen.view!.turnPlayerId).toBe(receiver.seen.view!.you);
    receiver.room.send(COCHON_SEND.pass, { cardId });
    await until(() => receiver.seen.refused !== null);
    expect(receiver.seen.refused).toMatch(/can't pass back/);
  });

  it('four false HIDEs: Cochon Tapé, points saved, then the chase (host can stop it)', async () => {
    cochonTiming.nextRoundMs = 50;
    cochonTiming.chaseDelayMs = 100;
    const { cousins, started } = await startTable(3, { passSeconds: 0 });
    await until(() => started() !== null);
    const seats = await Promise.all(cousins.map((c) => sit(c.token, started()!.roomId)));
    const loser = seats[2]!;
    for (let round = 1; round <= 4; round++) {
      await until(() => loser.seen.view!.phase === 'passing' && loser.seen.view!.round === round);
      loser.room.send(COCHON_SEND.hide, {});
      await until(() => loser.seen.view!.results.length === round);
    }
    await until(() => loser.seen.view!.phase === 'game-over');
    expect(loser.seen.view!.cochonTapeId).toBe(loser.seen.view!.you);
    expect(loser.seen.view!.standings!.at(-1)!.playerId).toBe(loser.seen.view!.you);

    const board = await getLeaderboard(server.db, 'month', new Date(), 'cochon');
    const loserRow = board.rows.find((r) => r.userId === loser.seen.view!.you)!;
    expect(loserRow.gamesPlayed).toBe(1);

    // The chase starts after the reveal.
    await until(() => seats[0]!.seen.chase !== null);
    expect(seats[0]!.seen.chase!.runnerId).toBe(loser.seen.view!.you);
    const host = seats.find((s) => s.seen.view!.you === s.seen.info!.hostId)!;
    host.room.send(COCHON_SEND.skipChase, {});
    await until(() => seats[0]!.seen.chase?.outcome === 'timeout');
  });
});
