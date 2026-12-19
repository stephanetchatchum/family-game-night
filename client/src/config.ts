/**
 * Where the game server lives.
 *
 * In production: the website's own address. The website's Cloudflare Worker passes
 * game traffic through to the game server on Render (see worker/index.js), because
 * some mobile networks can't reach onrender.com directly but can always reach the
 * website. (VITE_DIRECT_SERVER=1 skips that and uses VITE_SERVER_URL directly.)
 *
 * Locally: the server on port 2567 of the same machine (works from a phone on the
 * same Wi-Fi too, because we reuse the hostname the page was opened with).
 */
const direct = import.meta.env.VITE_DIRECT_SERVER === '1' && import.meta.env.VITE_SERVER_URL;

export const SERVER_URL: string = import.meta.env.PROD
  ? direct || window.location.origin
  : (import.meta.env.VITE_SERVER_URL ??
    `${window.location.protocol}//${window.location.hostname}:2567`);
