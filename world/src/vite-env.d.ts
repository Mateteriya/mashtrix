/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_EDITION?: "studio" | "open";
  readonly VITE_TITLE?: string;
}
