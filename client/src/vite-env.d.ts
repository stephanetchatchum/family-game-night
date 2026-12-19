/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Game server URL, e.g. https://fgn-server.onrender.com. Optional locally. */
  readonly VITE_SERVER_URL?: string;
  /** "1": production talks to VITE_SERVER_URL directly, not through the website's Worker. */
  readonly VITE_DIRECT_SERVER?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
