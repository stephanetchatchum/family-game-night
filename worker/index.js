/**
 * The website's Cloudflare Worker: a gateway to the game server.
 *
 * It ONLY runs for addresses starting with /game/ (see "run_worker_first" in
 * wrangler.jsonc). The website's own pages and files are served by Cloudflare directly,
 * without this code, so a problem here can never stop the website from loading.
 *
 * /game/… is passed on to the game server on Render (/game/api/health → /api/health,
 * and the same for joining rooms and live WebSocket connections). Some mobile networks
 * can't reach onrender.com directly, but they can always reach the website; from here
 * Cloudflare's own fast network carries the traffic to the game server, much like the
 * WARP app does on a laptop. If this route ever fails, the website falls back to
 * talking to Render directly (client/src/config.ts).
 */

const PREFIX = '/game';

export default {
  /**
   * @param {Request} request
   * @param {{ ASSETS: { fetch: (r: Request) => Promise<Response> }, GAME_SERVER: string }} env
   */
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== PREFIX && !url.pathname.startsWith(`${PREFIX}/`)) {
      return env.ASSETS.fetch(request); // not game traffic (shouldn't happen: see above)
    }
    const path = url.pathname.slice(PREFIX.length) || '/';
    const target = new URL(path + url.search, env.GAME_SERVER);
    const headers = new Headers(request.headers);
    headers.delete('Host');
    // Who the player really is (for the server's sign-in attempt limits).
    const ip = request.headers.get('CF-Connecting-IP');
    if (ip) headers.set('X-Forwarded-For', ip);
    // Live WebSocket connections pass straight through too.
    return fetch(target, {
      method: request.method,
      headers,
      body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
      redirect: 'manual',
    });
  },
};
