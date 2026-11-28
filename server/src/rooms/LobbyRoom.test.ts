/**
 * Lobby tests with real connections: a real server, and clients using the same
 * Colyseus SDK the website uses.
 */
import type { AddressInfo } from 'node:net';
import type { Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_APPEARANCE,
  LOBBY_CLOSE,
  LOBBY_RECEIVE,
  LOBBY_SEND,
  ROOM_NAMES,
} from '@fgn/shared';
import { createSession } from '../accounts/sessions.js';
import { createUser } from '../accounts/users.js';
import { loadConfig } from '../config.js';
import { openDb, type Db } from '../db/db.js';
import { createGameServer } from '../gameServer.js';
import type { VoiceService } from '../voice/voiceService.js';

/** A pretend voice service that records what the lobby asked it to do. */
const voiceCalls: string[] = [];
const fakeVoice: VoiceService = {
  enabled: true,
  url: 'wss://voice.example.test',
  createToken: async (user, { canPublish }) => `pass-${user.id}-${canPublish ? 'speak' : 'listen'}`,
  setCanPublish: async (userId, canPublish) => {
    voiceCalls.push(`${canPublish ? 'unmute' : 'mute'} ${userId}`);
  },
  remove: async (userId) => {
    voiceCalls.push(`remove ${userId}`);
  },
};

let db: Db;
let gameServer: Server;
let endpoint: string;
const openRooms: Room[] = [];

beforeAll(async () => {
  const config = loadConfig({
    NODE_ENV: 'test',
    FAMILY_CODE: 'TEST-FAMILY-42',
    CLIENT_ORIGINS: 'https://our-site.example',
  });
  db = await openDb(config);
  gameServer = createGameServer(config, db, fakeVoice);
  await gameServer.listen(0); // any free port
  const address = (
    gameServer.transport as unknown as { server: { address(): AddressInfo } }
  ).server.address();
  endpoint = `http://127.0.0.1:${address.port}`;
});

afterEach(async () => {
  // Leave every room so each test starts with an empty lobby.
  await Promise.all(openRooms.splice(0).map((room) => room.leave().catch(() => undefined)));
  await until(() => true, 50);
});

afterAll(async () => {
  await gameServer.gracefullyShutdown(false);
  await db.close();
});

let userCounter = 0;
/** Create an account straight in the database and return a login token. */
async function makeCousin(name = 'Cousin', isAdmin = false) {
  userCounter += 1;
  const nickname = `${name}${userCounter}`;
  const user = await createUser(db, {
    nickname,
    nicknameKey: nickname.toLowerCase(),
    passwordHash: 'not-used-in-these-tests',
    isAdmin,
    appearance: DEFAULT_APPEARANCE,
  });
  return { id: user.id, nickname, token: await createSession(db, user.id) };
}

async function join(token?: string): Promise<Room> {
  const client = new Client(endpoint);
  if (token) client.auth.token = token;
  const room = await client.joinOrCreate(ROOM_NAMES.lobby);
  openRooms.push(room);
  await until(() => room.state?.players !== undefined);
  return room;
}

/** Poll until a condition is true (state updates arrive asynchronously). */
async function until(check: () => boolean, ms = 3000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for the lobby to update');
    await new Promise((r) => setTimeout(r, 20));
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const player = (room: Room, userId: number): any => room.state.players.get(String(userId));

describe('joining', () => {
  it('needs a signed-in cousin', async () => {
    await expect(join()).rejects.toThrow(/sign in/i);
    await expect(join('made-up-token-made-up-token')).rejects.toThrow(/sign in/i);
  });

  it('makes the first cousin the host and shows everyone to everyone', async () => {
    const a = await makeCousin();
    const b = await makeCousin();
    const roomA = await join(a.token);
    const roomB = await join(b.token);

    expect(roomA.roomId).toBe(roomB.roomId); // one family lobby, not two
    await until(() => player(roomA, b.id) !== undefined);
    expect(roomA.state.hostUserId).toBe(a.id);
    expect(player(roomB, a.id).nickname).toBe(a.nickname);
    expect(JSON.parse(player(roomB, a.id).appearance).v).toBe(1);
  });
});

describe('ready and game choice', () => {
  it('shares ready state with everyone', async () => {
    const a = await makeCousin();
    const b = await makeCousin();
    const roomA = await join(a.token);
    const roomB = await join(b.token);
    roomB.send(LOBBY_SEND.ready, { ready: true });
    await until(() => player(roomA, b.id)?.ready === true);
  });

  it('lets only the host or an admin pick the game', async () => {
    const host = await makeCousin();
    const cousin = await makeCousin();
    const roomHost = await join(host.token);
    const roomCousin = await join(cousin.token);

    roomCousin.send(LOBBY_SEND.selectGame, { gameId: 'check' });
    roomHost.send(LOBBY_SEND.selectGame, { gameId: 'werewolf' }); // not available yet: ignored
    await until(() => true, 150);
    expect(roomHost.state.selectedGame).toBe('check');
  });

  it('ignores badly formed messages', async () => {
    const a = await makeCousin();
    const room = await join(a.token);
    room.send(LOBBY_SEND.ready, { ready: 'yes please' });
    room.send(LOBBY_SEND.kick, { userId: 'everyone' });
    await until(() => true, 150);
    expect(player(room, a.id).ready).toBe(false);
  });
});

describe('host tools', () => {
  it('lets the host kick a cousin, who then has to wait before rejoining', async () => {
    const host = await makeCousin();
    const cousin = await makeCousin();
    const roomHost = await join(host.token);
    const roomCousin = await join(cousin.token);
    await until(() => player(roomHost, cousin.id) !== undefined);

    let kickedBy: string | null = null;
    let leaveCode: number | null = null;
    roomCousin.onMessage(LOBBY_RECEIVE.kicked, (msg: { by: string }) => (kickedBy = msg.by));
    roomCousin.onLeave((code) => (leaveCode = code));

    roomHost.send(LOBBY_SEND.kick, { userId: cousin.id });
    await until(() => leaveCode !== null);
    expect(leaveCode).toBe(LOBBY_CLOSE.kicked);
    expect(kickedBy).toBe(host.nickname);
    await until(() => player(roomHost, cousin.id) === undefined);

    await expect(join(cousin.token)).rejects.toThrow(/come back in/i);
  });

  it('does not let a cousin kick the host', async () => {
    const host = await makeCousin();
    const cousin = await makeCousin();
    const roomHost = await join(host.token);
    const roomCousin = await join(cousin.token);
    roomCousin.send(LOBBY_SEND.kick, { userId: host.id });
    await until(() => true, 200);
    expect(player(roomHost, host.id)).toBeDefined();
  });

  it('does not let a non-admin host kick an admin, but lets them mute a cousin', async () => {
    const host = await makeCousin();
    const admin = await makeCousin('Admin', true);
    const cousin = await makeCousin();
    const roomHost = await join(host.token);
    await join(admin.token);
    await join(cousin.token);
    await until(() => player(roomHost, cousin.id) !== undefined);

    roomHost.send(LOBBY_SEND.kick, { userId: admin.id });
    roomHost.send(LOBBY_SEND.mute, { userId: cousin.id, muted: true });
    await until(() => player(roomHost, cousin.id)?.mutedByHost === true);
    expect(player(roomHost, admin.id)).toBeDefined();
  });

  it('lets the host hand the host role to someone else', async () => {
    const host = await makeCousin();
    const cousin = await makeCousin();
    const roomHost = await join(host.token);
    await join(cousin.token);
    await until(() => player(roomHost, cousin.id) !== undefined);
    roomHost.send(LOBBY_SEND.makeHost, { userId: cousin.id });
    await until(() => roomHost.state.hostUserId === cousin.id);
  });

  it('passes the host role on when the host leaves, preferring an admin', async () => {
    const host = await makeCousin();
    const cousin = await makeCousin();
    const admin = await makeCousin('Admin', true);
    const roomHost = await join(host.token);
    const roomCousin = await join(cousin.token);
    await join(admin.token);
    await until(() => player(roomCousin, admin.id) !== undefined);

    await roomHost.leave();
    await until(() => roomCousin.state.hostUserId === admin.id);
    expect(player(roomCousin, host.id)).toBeUndefined();
  });
});

describe('same cousin, new connection', () => {
  it('moves them to the new tab, keeping their seat and ready state', async () => {
    const a = await makeCousin();
    const b = await makeCousin();
    const watcher = await join(b.token);
    const firstTab = await join(a.token);
    firstTab.send(LOBBY_SEND.ready, { ready: true });
    await until(() => player(watcher, a.id)?.ready === true);

    let firstTabClosedWith: number | null = null;
    firstTab.onLeave((code) => (firstTabClosedWith = code));
    const secondTab = await join(a.token);

    await until(() => firstTabClosedWith !== null);
    expect(firstTabClosedWith).toBe(LOBBY_CLOSE.replaced);
    expect(watcher.state.players.size).toBe(2); // still one seat each
    expect(player(secondTab, a.id).ready).toBe(true);
    expect(player(secondTab, a.id).connected).toBe(true);
  });
});

describe('emotes', () => {
  it('sends waves to everyone, but not more than one a second', async () => {
    const a = await makeCousin();
    const b = await makeCousin();
    const roomA = await join(a.token);
    const roomB = await join(b.token);
    const received: unknown[] = [];
    roomB.onMessage(LOBBY_RECEIVE.emote, (msg) => received.push(msg));

    roomA.send(LOBBY_SEND.emote, { kind: 'wave' });
    roomA.send(LOBBY_SEND.emote, { kind: 'wave' }); // too soon: dropped
    await until(() => received.length >= 1);
    await until(() => true, 150);
    expect(received).toEqual([{ userId: a.id, kind: 'wave' }]);
  });
});

describe('voice', () => {
  async function voicePass(token: string) {
    const res = await fetch(`${endpoint}/api/voice/token`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = (await res.json()) as { url?: string; token?: string };
    return { status: res.status, body };
  }

  it('only gives voice passes to cousins in the lobby', async () => {
    const a = await makeCousin();
    expect((await voicePass(a.token)).status).toBe(403);
    await join(a.token);
    const res = await voicePass(a.token);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ url: 'wss://voice.example.test', token: `pass-${a.id}-speak` });
  });

  it('enforces host mutes through the voice service, even after leaving and rejoining', async () => {
    const host = await makeCousin();
    const cousin = await makeCousin();
    const roomHost = await join(host.token);
    const roomCousin = await join(cousin.token);
    await until(() => player(roomHost, cousin.id) !== undefined);

    roomHost.send(LOBBY_SEND.mute, { userId: cousin.id, muted: true });
    await until(() => voiceCalls.includes(`mute ${cousin.id}`));
    expect((await voicePass(cousin.token)).body.token).toBe(`pass-${cousin.id}-listen`);

    // Leaving and coming back doesn't lift the mute.
    await roomCousin.leave();
    await until(() => player(roomHost, cousin.id) === undefined);
    await join(cousin.token);
    await until(() => player(roomHost, cousin.id)?.mutedByHost === true);

    roomHost.send(LOBBY_SEND.mute, { userId: cousin.id, muted: false });
    await until(() => voiceCalls.includes(`unmute ${cousin.id}`));
    expect((await voicePass(cousin.token)).body.token).toBe(`pass-${cousin.id}-speak`);
  });

  it('removes a cousin from voice when they are removed from the lobby', async () => {
    const host = await makeCousin();
    const cousin = await makeCousin();
    const roomHost = await join(host.token);
    await join(cousin.token);
    await until(() => player(roomHost, cousin.id) !== undefined);
    roomHost.send(LOBBY_SEND.kick, { userId: cousin.id });
    await until(() => voiceCalls.includes(`remove ${cousin.id}`));
  });
});

describe('which websites may call the server', () => {
  async function allowOrigin(path: string, origin: string, method = 'GET') {
    const res = await fetch(`${endpoint}${path}`, { method, headers: { Origin: origin } });
    return res.headers.get('access-control-allow-origin');
  }

  it('allows our own website, on the API and on the realtime routes', async () => {
    expect(await allowOrigin('/api/health', 'https://our-site.example')).toBe(
      'https://our-site.example',
    );
    expect(
      await allowOrigin('/matchmake/joinOrCreate/lobby', 'https://our-site.example', 'OPTIONS'),
    ).toBe('https://our-site.example');
  });

  it('refuses any other website', async () => {
    expect(await allowOrigin('/api/health', 'https://evil.example')).toBeNull();
    expect(
      await allowOrigin('/matchmake/joinOrCreate/lobby', 'https://evil.example', 'OPTIONS'),
    ).toBeNull();
  });
});

describe('chat', () => {
  type Msg = { id: number; userId: number; text: string };
  function listen(room: Room) {
    const seen = { messages: [] as Msg[], notices: [] as string[], deleted: [] as number[] };
    room.onMessage(LOBBY_RECEIVE.chatHistory, (list: Msg[]) => (seen.messages = [...list]));
    room.onMessage(LOBBY_RECEIVE.chatMessage, (m: Msg) => seen.messages.push(m));
    room.onMessage(LOBBY_RECEIVE.chatDeleted, (d: { id: number }) => {
      seen.deleted.push(d.id);
      seen.messages = seen.messages.filter((m) => m.id !== d.id);
    });
    room.onMessage(LOBBY_RECEIVE.notice, (n: { text: string }) => seen.notices.push(n.text));
    room.send(LOBBY_SEND.chatSync);
    return seen;
  }

  it('shares messages with everyone, cleaned and capped at 300 characters', async () => {
    const a = await makeCousin();
    const b = await makeCousin();
    const roomA = await join(a.token);
    const roomB = await join(b.token);
    const seenB = listen(roomB);
    roomA.send(LOBBY_SEND.chat, { text: '  hello cousins  ' });
    roomA.send(LOBBY_SEND.chat, { text: 'x'.repeat(400) });
    roomA.send(LOBBY_SEND.chat, { text: '   ' }); // empty: ignored
    await until(() => seenB.messages.length === 2);
    expect(seenB.messages[0]!.text).toBe('hello cousins');
    expect(seenB.messages[1]!.text).toHaveLength(300);
  });

  it('shows recent messages to someone who arrives later', async () => {
    const a = await makeCousin();
    const roomA = await join(a.token);
    roomA.send(LOBBY_SEND.chat, { text: 'anyone here?' });
    await until(() => true, 150);
    const b = await makeCousin();
    const seenB = listen(await join(b.token));
    await until(() => seenB.messages.some((m) => m.text === 'anyone here?'));
  });

  it('slows down floods', async () => {
    const a = await makeCousin();
    const roomA = await join(a.token);
    const seenA = listen(roomA);
    for (let i = 0; i < 8; i++) roomA.send(LOBBY_SEND.chat, { text: `spam ${i}` });
    await until(() => seenA.notices.some((n) => /slow down/i.test(n)));
    expect(seenA.messages.filter((m) => m.text.startsWith('spam')).length).toBe(5);
  });

  it('does not let a muted cousin chat', async () => {
    const host = await makeCousin();
    const cousin = await makeCousin();
    const roomHost = await join(host.token);
    const roomCousin = await join(cousin.token);
    const seenCousin = listen(roomCousin);
    await until(() => player(roomHost, cousin.id) !== undefined);
    roomHost.send(LOBBY_SEND.mute, { userId: cousin.id, muted: true });
    await until(() => player(roomCousin, cousin.id)?.mutedByHost === true);
    roomCousin.send(LOBBY_SEND.chat, { text: 'can I talk?' });
    await until(() => seenCousin.notices.some((n) => /muted/i.test(n)));
    expect(seenCousin.messages.some((m) => m.text === 'can I talk?')).toBe(false);
  });

  it('lets the host delete any message, but cousins only their own', async () => {
    const host = await makeCousin();
    const cousin = await makeCousin();
    const roomHost = await join(host.token);
    const roomCousin = await join(cousin.token);
    const seenHost = listen(roomHost);
    roomHost.send(LOBBY_SEND.chat, { text: 'from the host' });
    roomCousin.send(LOBBY_SEND.chat, { text: 'oops' });
    await until(() => seenHost.messages.length === 2);
    const hostMsg = seenHost.messages.find((m) => m.text === 'from the host')!;
    const cousinMsg = seenHost.messages.find((m) => m.text === 'oops')!;

    roomCousin.send(LOBBY_SEND.chatDelete, { id: hostMsg.id }); // not allowed
    roomHost.send(LOBBY_SEND.chatDelete, { id: cousinMsg.id }); // allowed
    await until(() => seenHost.deleted.includes(cousinMsg.id));
    expect(seenHost.messages.some((m) => m.id === hostMsg.id)).toBe(true);
  });

  it('saves reports for the admins, with a copy of the message', async () => {
    const a = await makeCousin();
    const b = await makeCousin();
    const roomA = await join(a.token);
    const roomB = await join(b.token);
    const seenB = listen(roomB);
    roomA.send(LOBBY_SEND.chat, { text: 'something unkind' });
    await until(() => seenB.messages.length === 1);
    roomB.send(LOBBY_SEND.chatReport, { id: seenB.messages[0]!.id });
    await until(() => seenB.notices.some((n) => /admins/i.test(n)));
    const { rows } = await db.query<{ reported_user_id: number; message_text: string }>(
      'SELECT reported_user_id, message_text FROM reports WHERE reporter_id = $1',
      [b.id],
    );
    expect(rows).toEqual([{ reported_user_id: a.id, message_text: 'something unkind' }]);
  });
});
