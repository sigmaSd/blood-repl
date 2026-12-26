// The package's toolchain, through Vite+ (`vp`): `vp check` formats, lints and type-checks, `vp test` runs
// tests/*.test.ts. The package itself is only TypeScript turned into JavaScript (package.json's `build`).

import { defineConfig } from "vite-plus";

const ignorePatterns = ["dist/**", "data/**", "blood-src/**", "pnpm-lock.yaml"];

export default defineConfig({
  fmt: { printWidth: 110, ignorePatterns },
  lint: { ignorePatterns, options: { typeAware: true, typeCheck: true } },
  test: { include: ["tests/*.test.ts"] },
});
