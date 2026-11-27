/**
 * Builds the whole server (HTTP routes + realtime rooms) on one port.
 * Used by index.ts for real, and by the tests.
 */
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ROOM_NAMES } from '@fgn/shared';
import type { Config } from './config.js';
import type { Db } from './db/db.js';
import { registerHttpRoutes } from './http.js';
import { LobbyRoom, lobbyServices } from './rooms/LobbyRoom.js';
import { createVoiceService, type VoiceService } from './voice/voiceService.js';

export function createGameServer(
  config: Config,
  db: Db,
  /** Tests pass a fake voice service; normally it's built from the LIVEKIT_* settings. */
  voice: VoiceService = createVoiceService(config),
): Server {
  lobbyServices.db = db;
  lobbyServices.voice = voice;

  const gameServer = new Server({
    transport: new WebSocketTransport({
      // Ping every 10 s so dead phone connections are noticed within ~30 s.
      pingInterval: 10_000,
      pingMaxRetries: 3,
    }),
    express: (app) => registerHttpRoutes(app, config, db, voice),
    greet: false,
  });

  gameServer.define(ROOM_NAMES.lobby, LobbyRoom);
  return gameServer;
}
