/**
 * Server entry point: checks settings, then starts HTTP routes + realtime rooms
 * on one port (Render's free tier gives us exactly one).
 */
import { Server } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ROOM_NAMES } from '@fgn/shared';
import { loadConfig, type Config } from './config.js';
import { openDb } from './db/db.js';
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

if (config.adminNicknames.length > 0 && !config.adminSetupCode) {
  console.warn(
    'Note: ADMIN_SETUP_CODE is not set, so nobody can sign up with an admin nickname yet.',
  );
}

// Open the database (and create/upgrade tables) before accepting any players.
const db = await openDb(config);
console.log(`Database: ${config.databaseUrl ? 'Postgres' : `PGlite in ${config.dataDir}`}`);

const gameServer = new Server({
  transport: new WebSocketTransport({
    // Ping every 10 s so dead phone connections are noticed quickly.
    pingInterval: 10_000,
    pingMaxRetries: 3,
  }),
  express: (app) => registerHttpRoutes(app, config, db),
  greet: false,
});

gameServer.define(ROOM_NAMES.lobby, LobbyRoom);

await gameServer.listen(config.port);
console.log(`Game server ready on http://localhost:${config.port} (${config.env})`);
