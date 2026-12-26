// The compiler in the current thread, which it blocks while it works. worker.ts runs it in a worker, and direct.ts
// offers it as it is.

import { type Compiler, connect, SAID } from "./compiler.ts";
import { unzipped } from "./download.ts";
import type { Data, Files, Progress, Reply, Report } from "./types.ts";

type Ask = { check: { path: string; text: string }[] } | { input: string };

export class Core {
  #compiler!: Compiler;
  #held = 0n;
  #message: Uint8Array = new Uint8Array();
  #said = "";
  #refused = false;

  private constructor() {}

  /** Downloads the compiler and starts it. */
  static async load(data: Data, progress?: (p: Progress) => void): Promise<Core> {
    const total = data.wasm.size + data.std.size;
    let loaded = 0;
    const count = (bytes: number) => progress?.({ loaded: (loaded += bytes), total });
    const [module, library] = await Promise.all([
      unzipped(data.wasm, count).then((r) => WebAssembly.compileStreaming(r)),
      unzipped(data.std, count).then((r) => r.arrayBuffer()),
    ]);
    return Core.start(module, new Uint8Array(library));
  }

  static async start(module: WebAssembly.Module, library: Uint8Array): Promise<Core> {
    const core = new Core();
    const text = new TextDecoder();
    core.#compiler = await connect(module, {
      next: () => core.#message,
      said(kind, bytes) {
        core.#said = text.decode(bytes);
        core.#refused = kind === SAID.refused;
      },
    });
    core.#message = library;
    core.#held = core.#compiler.blood_web_open();
    core.#message = new Uint8Array();
    if (!core.#held) throw new Error(`The compiler refused its library: ${core.#said}`);
    return core;
  }

  /** Bytes that the compiler holds. It never gives any back. */
  get memory(): number {
    return this.#compiler.memory.buffer.byteLength;
  }

  /** Checks a whole program, as `blood check` does. */
  check(files: Files): Report {
    const all = typeof files === "string" ? { "src/main.blood": files } : files;
    return this.#ask({ check: Object.entries(all).map(([path, text]) => ({ path, text })) }) as Report;
  }

  /** Answers one REPL input. Its session remembers what earlier ones defined. */
  evaluate(input: string): Reply {
    return this.#ask({ input }) as Reply;
  }

  #ask(ask: Ask): Report | Reply {
    this.#message = new TextEncoder().encode(JSON.stringify(ask));
    this.#compiler.blood_web_call(this.#held);
    if (this.#refused) throw new Error(this.#said);
    return JSON.parse(this.#said) as Report | Reply;
  }
}
