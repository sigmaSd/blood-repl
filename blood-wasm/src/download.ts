// Downloads the compiler's files, for core.ts.

import type { Part } from "./types.ts";

/** Pauses before each new try, in ms: right after a site update, a new file can be missing for a few seconds. */
export const PAUSES = [500, 1500, 4000];

/** Node's `fetch` doesn't read files. */
const get: typeof fetch = async (path, options) => {
  if (typeof path !== "string" || !path.startsWith("file:")) return fetch(path, options);
  const { readFile } = process.getBuiltinModule("node:fs/promises");
  return new Response(new Uint8Array(await readFile(new URL(path))));
};

/** Fetches `path`, trying again when it fails. */
export async function fetched(path: string, from = get, pauses = PAUSES): Promise<Response> {
  let why = "";
  for (let i = 0; i <= pauses.length; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, pauses[i - 1]));
    try {
      // Later tries skip the browser's cache, which may have kept the failure.
      const res = await from(path, i > 0 ? { cache: "reload" } : {});
      if (res.ok) return res;
      why = `error ${res.status}`;
    } catch (e) {
      why = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(`Couldn't download ${path}: ${why}`);
}

/** Downloads a part's files side by side and answers their unzipped content, as it arrives. */
export async function unzipped(part: Part, count: (bytes: number) => void): Promise<Response> {
  const files = await Promise.all(part.files.map((path) => fetched(path)));
  const zipped = new ReadableStream<Uint8Array<ArrayBuffer>>({
    async start(out) {
      try {
        for (const file of files) {
          const reader = file.body!.getReader();
          for (let r = await reader.read(); !r.done; r = await reader.read()) {
            count(r.value.length);
            out.enqueue(r.value);
          }
        }
        out.close();
      } catch (e) {
        out.error(e);
      }
    },
  });
  return new Response(zipped.pipeThrough(new DecompressionStream("gzip")), {
    headers: { "content-type": "application/wasm" }, // compileStreaming insists
  });
}
