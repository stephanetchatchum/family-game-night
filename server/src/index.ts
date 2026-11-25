/**
 * Server entry point: checks settings, then starts HTTP routes + realtime rooms
 * on one port (Render's free tier gives us exactly one).
 */
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ROOM_NAMES } from '@fgn/shared';
import { loadConfig, type Config } from './config.js';
import { registerHttpRoutes } from './http.js';
import { LobbyRoom } from './rooms/LobbyRoom.js';

function loadConfigOrExit(): Config {
  try {
    return loadConfig();
  } catch (error) {
    // Print the friendly message without a scary stack trace, then stop.
    console.error((error as Error).message);
    process.exit(1);
  }
}

const config = loadConfigOrExit();

const gameServer = new Server({
  transport: new WebSocketTransport({
    // Ping every 10 s so dead phone connections are noticed quickly.
    pingInterval: 10_000,
    pingMaxRetries: 3,
  }),
  express: (app) => registerHttpRoutes(app, config),
  greet: false,
});

gameServer.define(ROOM_NAMES.lobby, LobbyRoom);

await gameServer.listen(config.port);
console.log(`Game server ready on http://localhost:${config.port} (${config.env})`);
