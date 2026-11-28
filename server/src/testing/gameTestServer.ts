/**
 * Test helper: the full game server (HTTP + realtime rooms) on a free port, with an
 * in-memory database, plus helpers to create cousins and connect them like browsers.
 */
import type { AddressInfo } from 'node:net';
import type { Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { DEFAULT_APPEARANCE, ROOM_NAMES } from '@fgn/shared';
import { createSession } from '../accounts/sessions.js';
import { createUser } from '../accounts/users.js';
import { loadConfig } from '../config.js';
import { openDb, type Db } from '../db/db.js';
import { createGameServer } from '../gameServer.js';
import { disabledVoice } from '../voice/voiceService.js';

export interface GameTestServer {
  db: Db;
  endpoint: string;
  makeCousin(
    name?: string,
    isAdmin?: boolean,
  ): Promise<{ id: number; nickname: string; token: string }>;
  joinLobby(token: string): Promise<Room>;
  joinTable(token: string, roomId: string): Promise<Room>;
  leaveAll(): Promise<void>;
  close(): Promise<void>;
}

/** Poll until a condition is true (updates arrive asynchronously). */
export async function until(check: () => boolean, ms = 5000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for an update');
    await new Promise((r) => setTimeout(r, 20));
  }
}

export async function startGameTestServer(): Promise<GameTestServer> {
  const config = loadConfig({ NODE_ENV: 'test', FAMILY_CODE: 'TEST-FAMILY-42' });
  const db = await openDb(config);
  const gameServer: Server = createGameServer(config, db, disabledVoice);
  await gameServer.listen(0);
  const port = (
    gameServer.transport as unknown as { server: { address(): AddressInfo } }
  ).server.address().port;
  const endpoint = `http://127.0.0.1:${port}`;
  const open: Room[] = [];
  let counter = 0;

  const client = (token: string) => {
    const c = new Client(endpoint);
    c.auth.token = token;
    return c;
  };

  return {
    db,
    endpoint,
    async makeCousin(name = 'Cousin', isAdmin = false) {
      counter += 1;
      const nickname = `${name}${counter}`;
      const user = await createUser(db, {
        nickname,
        nicknameKey: nickname.toLowerCase(),
        passwordHash: 'not-used',
        isAdmin,
        appearance: DEFAULT_APPEARANCE,
      });
      return { id: user.id, nickname, token: await createSession(db, user.id) };
    },
    async joinLobby(token) {
      const room = await client(token).joinOrCreate(ROOM_NAMES.lobby);
      open.push(room);
      await until(() => room.state?.players !== undefined);
      return room;
    },
    async joinTable(token, roomId) {
      const room = await client(token).joinById(roomId);
      open.push(room);
      return room;
    },
    async leaveAll() {
      await Promise.all(open.splice(0).map((r) => r.leave().catch(() => undefined)));
    },
    async close() {
      await gameServer.gracefullyShutdown(false);
      await db.close();
    },
  };
}
