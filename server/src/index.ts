/**
 * Server entry point: checks settings, then starts HTTP routes + realtime rooms
 * on one port (Render's free tier gives us exactly one).
 */
import { loadConfig, type Config } from './config.js';
import { openDb } from './db/db.js';
import { createGameServer } from './gameServer.js';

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

const gameServer = createGameServer(config, db);
// On Ctrl+C or a hosting restart, Colyseus closes the rooms first; then we close the
// database properly so nothing is left half-written.
gameServer.onShutdown(() => db.close());
await gameServer.listen(config.port);
console.log(`Game server ready on http://localhost:${config.port} (${config.env})`);
