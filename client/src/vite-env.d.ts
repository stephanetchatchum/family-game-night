/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Game server URL, e.g. https://fgn-server.onrender.com. Optional locally. */
  readonly VITE_SERVER_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
