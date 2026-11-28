/**
 * Check Game tables, end to end: started from the lobby, joined by real connections.
 */
import { Client, type Room } from '@colyseus/sdk';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  CHECK_ROOM,
  LOBBY_RECEIVE,
  LOBBY_SEND,
  TABLE_CLOSE,
  TABLE_RECEIVE,
  TABLE_SEND,
  type CheckView,
  type TableInfo,
} from '@fgn/shared';
import { startGameTestServer, until, type GameTestServer } from '../testing/gameTestServer.js';
import { tableTiming } from './CheckTableRoom.js';
import { splitIntoTables } from './LobbyRoom.js';

let server: GameTestServer;
const normalTiming = { ...tableTiming };

beforeAll(async () => {
  server = await startGameTestServer();
});
afterEach(async () => {
  Object.assign(tableTiming, normalTiming);
  await server.leaveAll();
  await new Promise((r) => setTimeout(r, 50));
});
afterAll(() => server.close());

/** Everyone in the lobby, all ready; the first one (host) starts Check Game. */
async function startTable(count: number, settings: object = {}, dropPolicy = 'bot') {
  const cousins = [];
  for (let i = 0; i < count; i++) cousins.push(await server.makeCousin());
  const lobbies: Room[] = [];
  for (const c of cousins) lobbies.push(await server.joinLobby(c.token));
  await until(() => lobbies[0]!.state.players.size === count);
  let started: { roomId: string; playerIds: number[] } | null = null;
  lobbies[0]!.onMessage(
    LOBBY_RECEIVE.tableStarted,
    (msg: { roomId: string; playerIds: number[] }) => {
      started = msg;
    },
  );
  for (const lobby of lobbies) lobby.send(LOBBY_SEND.ready, { ready: true });
  await until(() =>
    [...lobbies[0]!.state.players.values()].every((p: { ready: boolean }) => p.ready),
  );
  lobbies[0]!.send(LOBBY_SEND.startCheck, { settings, dropPolicy });
  await until(() => started !== null);
  return { cousins, lobbies, roomId: started!.roomId, playerIds: started!.playerIds };
}

/** Join a table and keep the latest private view and table info. */
async function sit(token: string, roomId: string) {
  const room = await server.joinTable(token, roomId);
  const seen: {
    view: CheckView | null;
    info: TableInfo | null;
    refused: string | null;
    ended: boolean;
  } = {
    view: null,
    info: null,
    refused: null,
    ended: false,
  };
  room.onMessage(TABLE_RECEIVE.view, (v: CheckView) => (seen.view = v));
  room.onMessage(TABLE_RECEIVE.info, (i: TableInfo) => (seen.info = i));
  room.onMessage(TABLE_RECEIVE.refused, (r: { reason: string }) => (seen.refused = r.reason));
  room.onMessage(TABLE_RECEIVE.ended, () => (seen.ended = true));
  room.onMessage(TABLE_RECEIVE.events, () => undefined);
  await until(() => seen.view !== null && seen.info !== null);
  return { room, seen };
}

describe('splitting cousins into tables', () => {
  it('uses tables of at most 6, as even as possible', () => {
    const sizes = (n: number) => splitIntoTables([...Array(n).keys()]).map((t) => t.length);
    expect(sizes(2)).toEqual([2]);
    expect(sizes(6)).toEqual([6]);
    expect(sizes(7)).toEqual([4, 3]);
    expect(sizes(13)).toEqual([5, 4, 4]);
  });
});

describe('starting a table', () => {
  it('seats the ready cousins and marks them in the lobby', async () => {
    const { lobbies, roomId, playerIds, cousins } = await startTable(3);
    expect(playerIds.sort()).toEqual(cousins.map((c) => c.id).sort());
    await until(() =>
      [...lobbies[0]!.state.players.values()].every(
        (p: { tableId: string; ready: boolean }) => p.tableId === roomId && !p.ready,
      ),
    );
  });

  it('cannot be done by a browser directly', async () => {
    const cousin = await server.makeCousin();
    const client = new Client(server.endpoint);
    client.auth.token = cousin.token;
    await expect(client.create(CHECK_ROOM, { serverKey: 'guess' })).rejects.toThrow(/lobby/i);
  });

  it('needs at least 2 ready cousins', async () => {
    const host = await server.makeCousin();
    const lobby = await server.joinLobby(host.token);
    let notice = '';
    lobby.onMessage(LOBBY_RECEIVE.notice, (m: { text: string }) => (notice = m.text));
    lobby.send(LOBBY_SEND.ready, { ready: true });
    lobby.send(LOBBY_SEND.startCheck, {});
    await until(() => notice !== '');
    expect(notice).toMatch(/at least 2/i);
  });
});

describe('playing at a table', () => {
  it('gives each player only their own hand', async () => {
    const { cousins, roomId } = await startTable(2, { handSize: 5 });
    const a = await sit(cousins[0]!.token, roomId);
    const b = await sit(cousins[1]!.token, roomId);
    expect(a.seen.view!.hand).toHaveLength(5);
    const bCards = b.seen.view!.hand.map((c) => c.id);
    const aSaw = JSON.stringify(a.seen.view);
    for (const id of bCards) expect(aSaw).not.toContain(`"${id}"`);
    expect(a.seen.view!.players.find((p) => p.id === cousins[1]!.id)!.cardCount).toBe(5);
  });

  it('refuses people who are not seated at the table', async () => {
    const { roomId } = await startTable(2);
    const outsider = await server.makeCousin();
    await expect(server.joinTable(outsider.token, roomId)).rejects.toThrow(/not seated/i);
  });

  it('enforces turns, and everyone sees the result of a move', async () => {
    const { cousins, roomId } = await startTable(2);
    const a = await sit(cousins[0]!.token, roomId);
    const b = await sit(cousins[1]!.token, roomId);
    const turnId = a.seen.view!.turnPlayerId!;
    const mover = turnId === cousins[0]!.id ? a : b;
    const waiter = mover === a ? b : a;
    if (a.seen.view!.phase === 'first-suit') {
      mover.room.send(TABLE_SEND.chooseSuit, { suit: 'hearts' });
      await until(() => mover.seen.view!.phase === 'playing');
    }

    waiter.room.send(TABLE_SEND.draw);
    await until(() => waiter.seen.refused !== null);
    expect(waiter.seen.refused).toMatch(/not your turn/i);

    const before = waiter.seen.view!.players.find((p) => p.id === turnId)!.cardCount;
    mover.room.send(TABLE_SEND.draw);
    await until(
      () => waiter.seen.view!.players.find((p) => p.id === turnId)!.cardCount === before + 1,
    );
    expect(waiter.seen.view!.turnPlayerId).not.toBe(turnId);
  });

  it('lets the host end the game, which frees everyone in the lobby', async () => {
    const { cousins, roomId, lobbies } = await startTable(2);
    const host = await sit(cousins[0]!.token, roomId);
    const other = await sit(cousins[1]!.token, roomId);
    let closedWith = 0;
    other.room.onLeave((code: number) => (closedWith = code));

    other.room.send(TABLE_SEND.endGame); // not the host: ignored
    await new Promise((r) => setTimeout(r, 200));
    expect(other.seen.ended).toBe(false);

    host.room.send(TABLE_SEND.endGame);
    await until(() => other.seen.ended && closedWith === TABLE_CLOSE.ended);
    await until(() =>
      [...lobbies[0]!.state.players.values()].every((p: { tableId: string }) => p.tableId === ''),
    );
  });
});

describe('reactions', () => {
  it('shows a reaction to everyone, but not more than one a second', async () => {
    const { cousins, roomId } = await startTable(2);
    const a = await sit(cousins[0]!.token, roomId);
    const b = await sit(cousins[1]!.token, roomId);
    const seen: { userId: number; emoji: string }[] = [];
    b.room.onMessage(TABLE_RECEIVE.reaction, (r: { userId: number; emoji: string }) =>
      seen.push(r),
    );
    a.room.send(TABLE_SEND.react, { emoji: '😂' });
    a.room.send(TABLE_SEND.react, { emoji: '🔥' }); // too soon: dropped
    a.room.send(TABLE_SEND.react, { emoji: '<script>' }); // not allowed: dropped
    await until(() => seen.length >= 1);
    await new Promise((r) => setTimeout(r, 200));
    expect(seen).toEqual([{ userId: cousins[0]!.id, emoji: '😂' }]);
  });
});

describe('away players and points', () => {
  it('bots finish the game for players who never arrive, and points are saved', async () => {
    Object.assign(tableTiming, { tickMs: 10, dropTimeoutMs: 0 });
    const { roomId, cousins } = await startTable(2, { handSize: 3 });
    // Nobody sits down: both seats are played by bots until the match ends.
    let rows: { user_id: number }[] = [];
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      rows = (
        await server.db.query<{ user_id: number }>(
          'SELECT user_id FROM points WHERE match_id = $1',
          [`${roomId}-1`],
        )
      ).rows;
      if (rows.length > 0) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const players = new Set(rows.map((r) => r.user_id));
    expect(players).toEqual(new Set(cousins.map((c) => c.id)));
  });

  it('shows that a bot is playing for an away player', async () => {
    Object.assign(tableTiming, { tickMs: 20, dropTimeoutMs: 100 });
    const { roomId, cousins } = await startTable(2, {}, 'bot');
    const a = await sit(cousins[0]!.token, roomId);
    // Cousin 2 never sits down; once it's their turn, a bot plays for them.
    if (a.seen.view!.turnPlayerId === cousins[0]!.id) {
      if (a.seen.view!.phase === 'first-suit')
        a.room.send(TABLE_SEND.chooseSuit, { suit: 'spades' });
      await until(() => a.seen.view!.phase === 'playing');
      a.room.send(TABLE_SEND.draw);
    }
    await until(() => a.seen.info!.seats.some((s) => s.userId === cousins[1]!.id && s.bot));
    await until(
      () => a.seen.view!.turnPlayerId === cousins[0]!.id || a.seen.view!.phase === 'match-over',
    );
  });
});
