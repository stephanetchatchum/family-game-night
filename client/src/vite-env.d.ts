/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Game server's direct address (the backup route in production). Optional locally. */
  readonly VITE_SERVER_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
