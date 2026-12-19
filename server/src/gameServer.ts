/**
 * Builds the whole server (HTTP routes + realtime rooms) on one port.
 * Used by index.ts for real, and by the tests.
 */
import { Server, matchMaker } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { CHECK_ROOM, COCHON_ROOM, ROOM_NAMES, nicknameKey } from '@fgn/shared';
import type { Config } from './config.js';
import type { Db } from './db/db.js';
import { registerHttpRoutes } from './http.js';
import { CheckTableRoom } from './rooms/CheckTableRoom.js';
import { CochonTableRoom } from './rooms/CochonTableRoom.js';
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
  lobbyServices.testerKeys = new Set(config.testerNicknames.map(nicknameKey));

  // Colyseus adds its own "any website may call me" headers to every response.
  // Replace that with our rule: only our own website (CLIENT_ORIGINS), or any site
  // during local development so phones on your Wi-Fi can test.
  delete (matchMaker.controller.DEFAULT_CORS_HEADERS as Record<string, string>)[
    'Access-Control-Allow-Origin'
  ];
  matchMaker.controller.getCorsHeaders = (headers: Headers): Record<string, string> => {
    const origin = headers.get('origin');
    const allowed =
      origin && (config.env === 'development' || config.clientOrigins.includes(origin));
    return allowed ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
  };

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
  gameServer.define(CHECK_ROOM, CheckTableRoom);
  gameServer.define(COCHON_ROOM, CochonTableRoom);
  return gameServer;
}
