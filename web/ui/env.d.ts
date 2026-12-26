/// <reference types="vite-plus/client" />

/** package.json's version (vite.config.ts). */
declare const __APP_VERSION__: string;

/** The version of Blood, and where the compiler's files are, or null before build.sh ran (vite.config.ts). */
declare const __BLOOD__: string;
declare const __DATA__: import("../../blood-wasm/src/types.ts").Data | null;
