/// <reference types="vite-plus/client" />

/** package.json's version (vite.config.ts). */
declare const __APP_VERSION__: string;

/** The compiler's files, from build.sh, or null before it ran (vite.config.ts). */
declare const __MANIFEST__: import("../src/messages.ts").Manifest | null;
