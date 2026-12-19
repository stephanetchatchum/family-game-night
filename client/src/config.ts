/**
 * Where the game server lives, and how to reach it.
 *
 * In production there are two routes to the same game server, and the site uses
 * whichever answers first:
 *  - through the website's own address (`/game/…`): the website's Cloudflare Worker
 *    passes it on to Render (see worker/index.js). This is the one that works on mobile
 *    networks that can't reach onrender.com directly.
 *  - straight to Render (VITE_SERVER_URL, the old way), as a backup in case the first
 *    route ever fails.
 * The website's own pages never go through the Worker, so it can't stop the site loading.
 *
 * Locally: the server on port 2567 of the same machine (works from a phone on the
 * same Wi-Fi too, because we reuse the hostname the page was opened with).
 */
const LOCAL = `${window.location.protocol}//${window.location.hostname}:2567`;
const VIA_SITE = `${window.location.origin}/game`;
const DIRECT = import.meta.env.VITE_SERVER_URL || 'https://fgn-game-server-eu.onrender.com';

let chosen: string | null = import.meta.env.PROD
  ? null
  : (import.meta.env.VITE_SERVER_URL ?? LOCAL);
let choosing: Promise<string> | null = null;

/** The game server address to use right now. */
export function serverUrl(): string {
  return chosen ?? VIA_SITE;
}

const GIVE_UP_MS = 90_000; // a sleeping server can take up to a minute to wake

/** Keep knocking on one route until it answers (or we give up). */
async function answers(base: string, stop: { done: boolean }): Promise<string> {
  const until = Date.now() + GIVE_UP_MS;
  while (!stop.done && Date.now() < until) {
    try {
      const res = await fetch(`${base}/api/health`, { cache: 'no-store' });
      if (res.ok && ((await res.json()) as { ok?: boolean }).ok) return base;
    } catch {
      /* not this time */
    }
    await new Promise((r) => setTimeout(r, 2500));
  }
  throw new Error('no answer');
}

/** Pick the route that answers first (once per visit). Resolves with its address. */
export function chooseServer(): Promise<string> {
  if (chosen) return Promise.resolve(chosen);
  choosing ??= (async () => {
    const stop = { done: false };
    try {
      chosen = await Promise.any([answers(VIA_SITE, stop), answers(DIRECT, stop)]);
    } catch {
      chosen = null; // neither answered: try again next time
      choosing = null;
      return VIA_SITE;
    } finally {
      stop.done = true;
    }
    return chosen;
  })();
  return choosing;
}
