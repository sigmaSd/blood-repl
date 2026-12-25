// Runs the built compiler once and saves what it learnt about the standard library, so that visitors don't wait
// for it to be read and checked. Called by ../build.sh.
// usage: node tools/pack.ts repl.wasm library.txt library.bin

import { readFileSync, writeFileSync } from "node:fs";
import { connect, SAID } from "../src/compiler.ts";
import type { Reply } from "../src/messages.ts";

const [wasm, library, out] = process.argv.slice(2);
if (!wasm || !library || !out) throw new Error("usage: node tools/pack.ts repl.wasm library.txt library.bin");

const text = new TextDecoder();
const compiler = await connect(new WebAssembly.Module(readFileSync(wasm)), {
  next: () => readFileSync(library),
  said(kind, bytes) {
    if (kind === SAID.ready) return writeFileSync(out, bytes);
    const said = text.decode(bytes);
    // a program in tries.txt that no longer compiles would only make visitors wait: stop the build instead
    if (kind === SAID.refused || (JSON.parse(said) as Reply).kind === "error") throw new Error(said);
  },
});
if (compiler.blood_web_pack() !== 0) process.exit(1);
