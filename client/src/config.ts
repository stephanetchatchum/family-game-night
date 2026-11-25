/**
 * Where the game server lives.
 * Locally: the server on port 2567 of the same machine (works from a phone on the
 * same Wi-Fi too, because we reuse the hostname the page was opened with).
 * In production: set VITE_SERVER_URL in Cloudflare Pages to the Render URL.
 */
export const SERVER_URL: string =
  import.meta.env.VITE_SERVER_URL ??
  `${window.location.protocol}//${window.location.hostname}:2567`;
