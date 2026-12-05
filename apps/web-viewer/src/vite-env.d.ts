/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_RELAY_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
