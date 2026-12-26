// Writes data/, src/data.ts and blood-licenses/ from the built compiler. Called by ../build.sh.
// usage: node tools/pack.ts BLOOD_SOURCE

import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import pkg from "../package.json" with { type: "json" };
import { cut, inputs, LICENSES, prepared, sources, withStackPointer } from "./library.ts";

const [source] = process.argv.slice(2);
if (!source) throw new Error("usage: node tools/pack.ts BLOOD_SOURCE");
const here = new URL("../", import.meta.url).pathname;

const wasm = withStackPointer(readFileSync(`${here}compiler.wasm`));
// All of `std` and nothing else, so that `check` answers as the real command does, down to the names it suggests.
const std = await prepared(wasm, sources(`${source}/std`), inputs(`${here}blood/tries.txt`));

rmSync(`${here}data`, { recursive: true, force: true });
mkdirSync(`${here}data`);
let code = `// The files of data/. Written by ../tools/pack.ts: don't edit it.

import type { Data } from "./types.ts";

/** The version of Blood in this package. */
export const BLOOD = "${pkg.version}";

// Bundlers look for exactly \`new URL("...", import.meta.url)\` to find the files.
export const data: Data = {
`;
for (const [name, raw] of Object.entries({ wasm, std })) {
  const { size, parts } = cut(raw);
  const urls = parts.map((part, i) => {
    writeFileSync(`${here}data/${name}.${i}.bin`, part);
    return `new URL("../data/${name}.${i}.bin", import.meta.url).href`;
  });
  // laid out as `vp check` wants it
  const list = urls.length === 1 ? urls[0] : `\n${urls.map((url) => `      ${url},\n`).join("")}    `;
  code += `  ${name}: {\n    size: ${size},\n    files: [${list}],\n  },\n`;
  console.log(`${name}: ${(raw.length / 1e6).toFixed(1)} MB, ${(size / 1e6).toFixed(1)} MB compressed`);
}
writeFileSync(`${here}src/data.ts`, `${code}};\n`);
for (const file of LICENSES) cpSync(`${source}/${file}`, `${here}blood-licenses/${file}`);
