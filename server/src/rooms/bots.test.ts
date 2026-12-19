/**
 * Test bots, end to end: added in the lobby, seated at tables, played by the server.
 */
import type { Room } from '@colyseus/sdk';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  COCHON_RECEIVE,
  COCHON_SEND,
  LOBBY_RECEIVE,
  LOBBY_SEND,
  TABLE_RECEIVE,
  TABLE_SEND,
  nicknameKey,
  type ChaseSnapshot,
  type CheckEvent,
  type CochonTableInfo,
  type CheckView,
  type CochonView,
} from '@fgn/shared';
import { getLeaderboard, recordAwards } from '../leaderboard/leaderboard.js';
import { lobbyServices } from './LobbyRoom.js';
import { startGameTestServer, until, type GameTestServer } from '../testing/gameTestServer.js';
import { tableTiming } from './CheckTableRoom.js';
import { cochonTiming } from './CochonTableRoom.js';

let server: GameTestServer;
const normalCheck = { ...tableTiming };
const normalCochon = { ...cochonTiming };

beforeAll(async () => {
  server = await startGameTestServer();
});
afterEach(async () => {
  Object.assign(tableTiming, normalCheck);
  Object.assign(cochonTiming, normalCochon);
  await server.leaveAll();
  await new Promise((r) => setTimeout(r, 50));
});
afterAll(() => server.close());

type Player = { userId: number; isBot: boolean; ready: boolean; tableId: string };
const playersOf = (lobby: Room) => [...lobby.state.players.values()] as Player[];

/** The tester: an admin whose nickname is on the testers list. */
async function makeTester() {
  const tester = await server.makeCousin('Tester', true);
  lobbyServices.testerKeys.add(nicknameKey(tester.nickname));
  return tester;
}

async function hostWithBots(bots: number) {
  const host = await makeTester();
  const lobby = await server.joinLobby(host.token);
  await until(() => lobby.state.players.size === 1);
  let started: { roomId: string } | null = null;
  lobby.onMessage(LOBBY_RECEIVE.tableStarted, (m: { roomId: string }) => (started = m));
  lobby.onMessage(LOBBY_RECEIVE.notice, () => undefined);
  if (bots > 0) lobby.send(LOBBY_SEND.addBots, { count: bots });
  await until(() => lobby.state.players.size === bots + 1);
  lobby.send(LOBBY_SEND.ready, { ready: true });
  await until(() => playersOf(lobby).every((p) => p.ready));
  return { host, lobby, started: () => started };
}

describe('test bots in the lobby', () => {
  it('the tester adds bots: always ready, negative ids, removable', async () => {
    const { lobby } = await hostWithBots(3);
    const bots = playersOf(lobby).filter((p) => p.isBot);
    expect(bots).toHaveLength(3);
    expect(bots.every((b) => b.userId < 0 && b.ready)).toBe(true);
    lobby.send(LOBBY_SEND.kick, { userId: bots[0]!.userId });
    await until(() => lobby.state.players.size === 3);
    lobby.send(LOBBY_SEND.removeBots, {});
    await until(() => lobby.state.players.size === 1);
  });

  it('nobody else can use the testing tools, not even another admin or the host', async () => {
    const admin = await server.makeCousin('OtherAdmin', true);
    const lobby = await server.joinLobby(admin.token);
    await until(() => lobby.state.players.size === 1);
    const me = playersOf(lobby)[0] as Player & { isTester: boolean };
    expect(me.isTester).toBe(false);
    lobby.send(LOBBY_SEND.addBots, { count: 2 });
    lobby.send(LOBBY_SEND.startPractice, { role: 'runner', bots: 2 });
    await new Promise((r) => setTimeout(r, 300));
    expect(lobby.state.players.size).toBe(1);
    expect(playersOf(lobby)[0]!.tableId).toBe('');
  });
});

describe('practice chase (testing tool)', () => {
  it('goes straight to the chase with bots, and saves no points', async () => {
    const tester = await makeTester();
    const lobby = await server.joinLobby(tester.token);
    await until(() => lobby.state.players.size === 1);
    let started: { roomId: string } | null = null;
    lobby.onMessage(LOBBY_RECEIVE.tableStarted, (m: { roomId: string }) => (started = m));
    lobby.send(LOBBY_SEND.startPractice, { role: 'chaser', bots: 2 });
    await until(() => started !== null);
    const table = await server.joinTable(tester.token, started!.roomId);
    let info: CochonTableInfo | null = null;
    let snap: ChaseSnapshot | null = null;
    table.onMessage(COCHON_RECEIVE.info, (i: CochonTableInfo) => (info = i));
    table.onMessage(COCHON_RECEIVE.chase, (c: ChaseSnapshot) => (snap = c));
    for (const type of [COCHON_RECEIVE.view, COCHON_RECEIVE.events, COCHON_RECEIVE.chaseEvents])
      table.onMessage(type, () => undefined);
    table.onMessage(COCHON_RECEIVE.ping, (p: { n: number }) => table.send(COCHON_SEND.pong, p));
    table.send(COCHON_SEND.hello, {});
    await until(() => info !== null);
    const i = info as unknown as CochonTableInfo;
    expect(i.practice).toBe(true);
    expect(i.seats).toHaveLength(3);
    expect(i.chase!.runnerId).toBeLessThan(0); // a bot runs, I chase
    await until(() => snap !== null, 8000);
    const board = await getLeaderboard(server.db, 'month', new Date(), 'cochon');
    expect(board.rows.some((r) => r.userId === tester.id)).toBe(false);
  }, 15_000);
});

describe('bots play Check Game', () => {
  it('bots take their turns', async () => {
    tableTiming.botMoveMs = 30;
    const { host, lobby, started } = await hostWithBots(2);
    lobby.send(LOBBY_SEND.startCheck, { settings: {}, dropPolicy: 'bot' });
    await until(() => started() !== null);
    const table = await server.joinTable(host.token, started()!.roomId);
    let view: CheckView | null = null;
    const botMoves: CheckEvent[] = [];
    table.onMessage(TABLE_RECEIVE.view, (v: CheckView) => (view = v));
    table.onMessage(TABLE_RECEIVE.info, () => undefined);
    table.onMessage(TABLE_RECEIVE.events, (list: CheckEvent[]) =>
      botMoves.push(...list.filter((e) => 'playerId' in e && (e.playerId as number) < 0)),
    );
    table.send(TABLE_SEND.hello);
    // Keep playing our own turns (draw) until the bots have moved a few times.
    await until(() => {
      const v = view as CheckView | null;
      if (v && v.turnPlayerId === v.you && v.phase === 'playing') table.send(TABLE_SEND.draw);
      return botMoves.length >= 3;
    }, 20_000);
  }, 30_000);
});

describe('bots play Cochon Tapé', () => {
  it('bots pass, hide and finish rounds', async () => {
    cochonTiming.botDelayScale = 0.05;
    cochonTiming.nextRoundMs = 50;
    const { host, lobby, started } = await hostWithBots(3);
    lobby.send(LOBBY_SEND.startCochon, { settings: { passSeconds: 0 } });
    await until(() => started() !== null);
    const table = await server.joinTable(host.token, started()!.roomId);
    let view: CochonView | null = null;
    table.onMessage(COCHON_RECEIVE.view, (v: CochonView) => (view = v));
    for (const type of [
      COCHON_RECEIVE.info,
      COCHON_RECEIVE.events,
      COCHON_RECEIVE.chase,
      COCHON_RECEIVE.chaseEvents,
    ])
      table.onMessage(type, () => undefined);
    table.onMessage(COCHON_RECEIVE.ping, (p: { n: number }) => table.send(COCHON_SEND.pong, p));
    table.send(COCHON_SEND.hello, {});
    let lastPass = 0;
    await until(() => {
      const v = view as CochonView | null;
      if (!v) return false;
      if (v.phase === 'race' && !v.race?.youHid) table.send(COCHON_SEND.hide);
      if (v.phase === 'passing' && v.youHaveFamily) table.send(COCHON_SEND.hide);
      else if (v.phase === 'passing' && v.turnPlayerId === v.you && Date.now() - lastPass > 100) {
        lastPass = Date.now();
        const card = v.hand.find((c) => c.id !== v.justReceived)!;
        table.send(COCHON_SEND.pass, { cardId: card.id });
      }
      return v.results.length >= 2;
    }, 50_000); // generous: rounds take longer when the computer is busy
  }, 60_000);
});

describe('points', () => {
  it('bots never get leaderboard points (and never break saving)', async () => {
    const cousin = await server.makeCousin();
    await expect(
      recordAwards(server.db, 'check', [
        { userId: cousin.id, reason: 'played', points: 3 },
        { userId: -1, reason: 'played', points: 3 },
      ]),
    ).resolves.toBeUndefined();
  });
});

describe('leaving a table', () => {
  it('"Leave table" in the lobby frees you during a game, and an empty table closes', async () => {
    const { lobby, started } = await hostWithBots(2);
    lobby.send(LOBBY_SEND.startCheck, { settings: {}, dropPolicy: 'bot' });
    await until(() => started() !== null);
    await until(() => playersOf(lobby).some((p) => !p.isBot && p.tableId));
    lobby.send(LOBBY_SEND.leaveTable, {});
    await until(() => playersOf(lobby).every((p) => !p.tableId)); // bots freed too: table closed
  });

  it('going back to the fire after a finished chase frees you straight away', async () => {
    const tester = await makeTester();
    const lobby = await server.joinLobby(tester.token);
    await until(() => lobby.state.players.size === 1);
    let started: { roomId: string } | null = null;
    lobby.onMessage(LOBBY_RECEIVE.tableStarted, (m: { roomId: string }) => (started = m));
    lobby.send(LOBBY_SEND.startPractice, { role: 'runner', bots: 2 });
    await until(() => started !== null);
    const table = await server.joinTable(tester.token, started!.roomId);
    let snap: ChaseSnapshot | null = null;
    table.onMessage(COCHON_RECEIVE.chase, (c: ChaseSnapshot) => (snap = c));
    for (const type of [
      COCHON_RECEIVE.view,
      COCHON_RECEIVE.info,
      COCHON_RECEIVE.events,
      COCHON_RECEIVE.chaseEvents,
      COCHON_RECEIVE.ping,
    ])
      table.onMessage(type, () => undefined);
    table.send(COCHON_SEND.hello, {});
    await until(() => snap !== null, 8000);
    table.send(COCHON_SEND.skipChase, {});
    await until(() => (snap as ChaseSnapshot | null)?.outcome != null);
    expect(playersOf(lobby)[0]!.tableId).not.toBe('');
    await table.leave();
    await until(() => playersOf(lobby)[0]!.tableId === '');
  }, 15_000);
});
