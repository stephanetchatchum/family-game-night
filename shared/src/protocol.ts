/**
 * Shapes of the HTTP responses the client reads from the server.
 * Keeping them here means a change on one side shows up as a type error on the other.
 */

/** GET /api/health — used by the client's "Waking up the game room…" screen. */
export interface HealthResponse {
  ok: true;
  /** Server version from package.json, handy when checking a deploy went out. */
  version: string;
  /** Seconds since the server process started (shows if it just woke from sleep). */
  uptimeSeconds: number;
}
