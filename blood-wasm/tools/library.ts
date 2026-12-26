// Turns the built compiler and Blood's library into the files a page downloads. pack.ts makes this package's, and
// ../../web/tools/data.ts those of the REPL's site, which adds `tui`.

import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { connect, SAID } from "../src/compiler.ts";
import type { Reply } from "../src/types.ts";

/** Cloudflare's hosting refuses files over 25 MiB, and its cache never kept those of 17 MB and more. */
const PART = 10_000_000;

/** The Blood files under `folder` but its tests, as `(path under root, text)`. */
export function sources(root: string, folder = ""): [string, string][] {
  return readdirSync(`${root}/${folder}`, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".blood") && !f.endsWith("_tests.blood") && !/(^|\/)package\.blood$/.test(f))
    .sort()
    .map((f) => (folder ? `${folder}/${f}` : f))
    .map((f) => [f, readFileSync(`${root}/${f}`, "utf8")]);
}

/** Exports the stack pointer: Blood fixes a 1 MB stack, too small for its own compiler, and src/compiler.ts moves it. */
export function withStackPointer(b: Uint8Array): Uint8Array<ArrayBuffer> {
  const leb = (n: number) => {
    const out: number[] = [];
    for (; n > 127; n >>>= 7) out.push((n & 127) | 128);
    return [...out, n];
  };
  const unleb = (at: number): [number, number] => {
    let n = 0;
    for (let shift = 0; ; shift += 7) {
      const byte = b[at++]!;
      n |= (byte & 127) << shift;
      if (byte < 128) return [n, at];
    }
  };
  const EXPORTS = 7;
  for (let at = 8; at < b.length;) {
    const [size, start] = unleb(at + 1);
    if (b[at] === EXPORTS) {
      const [count, first] = unleb(start);
      const name = new TextEncoder().encode("__stack_pointer");
      const added = [...leb(name.length), ...name, 3, 0]; // global 0
      const body = Buffer.concat([
        Uint8Array.from(leb(count + 1)),
        b.subarray(first, start + size),
        Uint8Array.from(added),
      ]);
      return new Uint8Array(
        Buffer.concat([
          b.subarray(0, at + 1),
          Uint8Array.from(leb(body.length)),
          body,
          b.subarray(start + size),
        ]),
      );
    }
    at = start + size;
  }
  throw new Error("no export section");
}

/** Has the compiler read and check the library once, so that visitors don't wait for it. `tries` are inputs to
 *  answer now, so that a visitor's first ones are quick. */
export async function prepared(wasm: Uint8Array<ArrayBuffer>, files: [string, string][], tries: string[]) {
  const all = [...files.map(([path, text]) => `${path}\x01${text}`), ...tries.map((t) => `\x01${t}`)];
  const message = new TextEncoder().encode(all.join("\x02"));
  const text = new TextDecoder();
  let out: Uint8Array | undefined;
  const compiler = await connect(new WebAssembly.Module(wasm), {
    next: () => message,
    said(kind, bytes) {
      if (kind === SAID.packed) return void (out = bytes.slice());
      const said = text.decode(bytes);
      // an input that no longer compiles would only make visitors wait: stop the build instead
      if (kind === SAID.refused || (JSON.parse(said) as Reply).kind === "error") throw new Error(said);
    },
  });
  if (compiler.blood_web_pack() !== 0 || !out) throw new Error("the compiler refused the library");
  return out;
}

/** Gzips `raw` and cuts it into files' contents. */
export function cut(raw: Uint8Array): { size: number; parts: Uint8Array[] } {
  const zipped = gzipSync(raw, { level: 9 });
  const parts: Uint8Array[] = [];
  for (let at = 0; at < zipped.length; at += PART) parts.push(zipped.subarray(at, at + PART));
  return { size: zipped.length, parts };
}

/** The inputs in a file, cut at `---`. */
export const inputs = (file: string) => readFileSync(file, "utf8").split("\n---\n");

/** Blood's licence and those of the code that its library borrows, which have to travel with it. */
export const LICENSES = ["LICENSE", "THIRD-PARTY-NOTICES.md", "UNICODE-LICENSE.txt"];
