// Writes the compiler's files for the site, ui/public/data/, their list, data.json, and the licences of what they
// contain, ui/public/license.txt. Called by ../build.sh.
// The library is blood-wasm's with Blood's `tui` and what that needs, for screen.blood. In here they are part of
// `std`, so programs can use them without declaring packages.
// usage: node tools/data.ts BLOOD_SOURCE

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { Data, Part } from "../../blood-wasm/src/types.ts";
import {
  cut,
  inputs,
  LICENSES,
  prepared,
  sources,
  withStackPointer,
} from "../../blood-wasm/tools/library.ts";

const [source] = process.argv.slice(2);
if (!source) throw new Error("usage: node tools/data.ts BLOOD_SOURCE");
const web = new URL("../", import.meta.url).pathname;
const package_ = `${web}../blood-wasm/`;

const wasm = withStackPointer(readFileSync(`${package_}compiler.wasm`));
const files = sources(`${source}/std`);
for (const folder of ["ansi", "fuzzy", "ui/doc", "ui/tokens", "terminal", "tui"])
  files.push(...sources(`${source}/pkg`, folder));
files.push(["screen/screen.blood", readFileSync(`${web}screen.blood`, "utf8")]);
// The example app also prepares `tui`.
const std = await prepared(wasm, files, [
  ...inputs(`${package_}blood/tries.txt`),
  ...inputs(`${web}ui/life.txt`),
]);

const folder = `${web}ui/public/data`;
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
function part(name: string, raw: Uint8Array): Part {
  const { size, parts } = cut(raw);
  const digest = createHash("sha256").update(raw).digest("hex").slice(0, 12);
  console.log(`${name}: ${(raw.length / 1e6).toFixed(1)} MB, ${(size / 1e6).toFixed(1)} MB compressed`);
  return {
    size,
    files: parts.map((bytes, i) => {
      const file = `${name}.${digest}.${i}.bin`;
      writeFileSync(`${folder}/${file}`, bytes);
      return `/data/${file}`;
    }),
  };
}
const data: Data = { wasm: part("wasm", wasm), std: part("std", std) };
writeFileSync(`${web}data.json`, JSON.stringify(data));
const licenses = LICENSES.map((file) => readFileSync(`${source}/${file}`, "utf8").trim());
writeFileSync(`${web}ui/public/license.txt`, `${licenses.join(`\n\n${"-".repeat(80)}\n\n`)}\n`);
