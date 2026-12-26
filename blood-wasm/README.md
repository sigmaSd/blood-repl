# @sigmasd/blood-wasm

The compiler of the [Blood](https://github.com/anomalyco/blood) language as WebAssembly: check and run Blood programs
in a web page, with no server. Unofficial.

**See it at work:** [Blood REPL](https://blood-repl.sigmasd.workers.dev)

```sh
npm install @sigmasd/blood-wasm
```

```ts
import { start } from "@sigmasd/blood-wasm";

const blood = await start({ onProgress: ({ loaded, total }) => console.log(loaded / total) });

const report = await blood.check("namespace app\n\nfn main() -> u64 { helper() }\n");
report.ok; // false
report.text; // "[load] rejected unbound_name: helper (src/main.blood) at src/main.blood:3:20 …"

await blood.evaluate("let x = 20u64");
(await blood.evaluate("x + 22")).text; // "42"

blood.close(); // also stops a program that never ends
```

## Features

- `check` takes a file or several (`{ "src/main.blood": "…" }`), and reports what `blood check` prints, word for word
- `evaluate` is a REPL: values with their types, what the program printed, and definitions that stay
- Runs in a worker, so the page stays responsive. No special server headers needed
- Works with Vite as it is, or straight from another site such as a CDN
- `@sigmasd/blood-wasm/direct` runs in the current thread, for Node or a worker of your own: `(await load()).check("…")`
- The version is Blood's own: 0.0.23 has the compiler of Blood 0.0.23

The page downloads 38 MB, once if your server lets browsers cache it, and the compiler then takes about 420 MB of memory.
Programs are interpreted, with a simulated disk and clock and no network. Tested in Chrome and Firefox.

## Build

Needs the same version of Blood, Node 24, [Vite+](https://viteplus.dev), and about 6 GB of memory:

```sh
vp install
./build.sh
node tools/compare.ts # against the real `blood check`
```

## License

[MIT](LICENSE). The package contains Blood, [MIT licensed](https://github.com/anomalyco/blood/blob/dev/LICENSE) by
Anomaly, with [notices for others' code in it](https://github.com/anomalyco/blood/blob/dev/THIRD-PARTY-NOTICES.md).
