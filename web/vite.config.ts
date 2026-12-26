// The browser version's toolchain, through Vite+ (`vp`):
//   vp build   the page and its worker → ui/dist/, with ui/public/ (the compiler in data/ comes from build.sh)
//   vp check   format, lint and type-check; `vp lint` leaves the formatting alone
//   vp test    tests/*.test.ts
//   vp dev     the page from its sources

import { existsSync, readFileSync } from "node:fs";
import { defineConfig } from "vite-plus";
import pkg from "./package.json" with { type: "json" };

const ignorePatterns = ["ui/dist/**", "ui/public/**", ".wrangler/**", "blood-src/**", "pnpm-lock.yaml"];

// Built into the page, so that a page always asks for the files it was made with, also after the site is updated.
const manifest = new URL("./ui/public/data/manifest.json", import.meta.url);

export default defineConfig({
  root: new URL("./ui/", import.meta.url).pathname,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __MANIFEST__: existsSync(manifest) ? readFileSync(manifest, "utf8") : "null",
  },
  build: { outDir: "dist", emptyOutDir: true, target: "es2024" },
  worker: { format: "es" },
  // shared memory needs both headers; ui/public/_headers sets them on Cloudflare
  server: {
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
    },
  },
  fmt: { printWidth: 110, ignorePatterns },
  lint: { ignorePatterns, options: { typeAware: true, typeCheck: true } },
  test: { root: new URL(".", import.meta.url).pathname, include: ["tests/*.test.ts"] },
});
