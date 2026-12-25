// Holds the compiler. `blood_web_serve` never returns: it blocks in here until the page has an input.

import { connect, SAID } from "../src/compiler.ts";
import { type FromWorker, type Manifest, mailbox, type Part, type Reply } from "../src/messages.ts";

const say = (m: FromWorker) => postMessage(m);

onmessage = async ({ data }: MessageEvent<SharedArrayBuffer>) => {
  try {
    await run(data);
  } catch (e) {
    say({ is: "broken", why: e instanceof Error ? e.message : String(e) });
  }
};

async function fetched(path: string): Promise<Response> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Couldn't download ${path}: ${res.status}`);
  return res;
}

/** Downloads a part's files side by side and answers their unzipped content, as it arrives. */
async function download(part: Part, count: (bytes: number) => void): Promise<Response> {
  const files = await Promise.all(part.files.map((name) => fetched(`/data/${name}`)));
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

async function run(shared: SharedArrayBuffer) {
  const { length, input } = mailbox(shared);
  const { wasm, std } = (await (await fetched("/data/manifest.json")).json()) as Manifest;
  const mb = (n: number) => (n / 1e6).toFixed(1);
  let got = 0;
  const count = (bytes: number) => {
    got += bytes;
    say({ is: "progress", text: `Downloading the compiler, ${mb(got)} of ${mb(wasm.size + std.size)} MB` });
  };
  const [module, bytes] = await Promise.all([
    download(wasm, count).then((r) => WebAssembly.compileStreaming(r)),
    download(std, count).then((r) => r.arrayBuffer()),
  ]);
  say({ is: "progress", text: "Starting the compiler" });

  let library: Uint8Array | undefined = new Uint8Array(bytes);
  const text = new TextDecoder();
  const compiler = await connect(module, {
    next() {
      if (library) {
        const first = library;
        library = undefined;
        return first;
      }
      Atomics.wait(length, 0, 0);
      const src = input.slice(0, Atomics.load(length, 0));
      Atomics.store(length, 0, 0);
      return src;
    },
    said(kind, said) {
      if (kind === SAID.ready) say({ is: "ready" });
      else if (kind === SAID.answer) {
        const reply = JSON.parse(text.decode(said)) as Reply;
        say({ is: "reply", reply, memory: compiler.memory.buffer.byteLength });
      } else say({ is: "broken", why: text.decode(said) });
    },
  });
  compiler.blood_web_serve();
}
