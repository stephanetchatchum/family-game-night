/**
 * The website's Cloudflare Worker.
 *
 * It serves the built website, AND passes the game's own traffic (sign-in, lobby,
 * tables, the chase) through to the game server on Render. Players only ever talk to
 * this one address. That matters: some mobile networks can't reach onrender.com
 * directly (or only very slowly), but they can reach the website. From here the
 * traffic crosses Cloudflare's own fast network to the game server, much like the
 * WARP app does on a laptop.
 *
 * Game traffic = /api/…, /matchmake/… (joining rooms) and live connections (WebSockets).
 * Everything else is the website itself.
 */

export default {
  /**
   * @param {Request} request
   * @param {{ ASSETS: { fetch: (r: Request) => Promise<Response> }, GAME_SERVER: string }} env
   */
  async fetch(request, env) {
    const url = new URL(request.url);
    const isGame =
      url.pathname.startsWith('/api/') ||
      url.pathname.startsWith('/matchmake/') ||
      request.headers.get('Upgrade')?.toLowerCase() === 'websocket';
    if (!isGame) return env.ASSETS.fetch(request);

    const target = new URL(url.pathname + url.search, env.GAME_SERVER);
    const headers = new Headers(request.headers);
    headers.delete('Host');
    // Who the player really is (for the server's sign-in attempt limits).
    const ip = request.headers.get('CF-Connecting-IP');
    if (ip) headers.set('X-Forwarded-For', ip);
    // WebSockets (live game connections) pass straight through too.
    return fetch(target, {
      method: request.method,
      headers,
      body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
      redirect: 'manual',
    });
  },
};
