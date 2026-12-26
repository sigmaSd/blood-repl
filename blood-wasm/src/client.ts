// The page's side of the compiler, which runs in a worker (worker.ts). index.ts adds this package's own files.

import { PAUSES } from "./download.ts";
import type { Data, Files, Progress, Reply, Report } from "./types.ts";
import type { FromWorker, ToWorker } from "./worker.ts";

interface Waiting {
  resolve(answer: Report | Reply): void;
  reject(why: Error): void;
}

/** The compiler. Questions are answered one at a time, in order. */
export class Blood {
  #worker: Worker;
  #waiting: Waiting[] = [];
  #memory: number;
  #over: Error | undefined;

  /** Use `start`. */
  constructor(worker: Worker, memory: number) {
    this.#worker = worker;
    this.#memory = memory;
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (data.is === "answer") {
        this.#memory = data.memory;
        this.#waiting.shift()?.resolve(data.answer);
      } else if (data.is === "broken") this.#end(new Error(`The compiler crashed: ${data.why}`));
    };
    worker.onerror = (e) => this.#end(new Error(`The compiler crashed: ${e.message}`));
  }

  /** Bytes that the compiler held after its last answer. It never gives any back: only a new one starts small. */
  get memory(): number {
    return this.#memory;
  }

  /** Checks a whole program, as `blood check` does. */
  check(files: Files): Promise<Report> {
    return this.#ask({ check: files }) as Promise<Report>;
  }

  /** Answers one REPL input. Its session remembers what earlier ones defined. */
  evaluate(input: string): Promise<Reply> {
    return this.#ask({ input }) as Promise<Reply>;
  }

  /** Stops the compiler, also in the middle of an answer, and frees its memory. What is unanswered is rejected. */
  close(): void {
    this.#end(new Error("The compiler was closed"));
  }

  #ask(ask: ToWorker): Promise<Report | Reply> {
    if (this.#over) return Promise.reject(this.#over);
    return new Promise((resolve, reject) => {
      this.#waiting.push({ resolve, reject });
      this.#worker.postMessage(ask);
    });
  }

  #end(why: Error) {
    if (this.#over) return;
    this.#over = why;
    this.#worker.terminate();
    for (const asked of this.#waiting.splice(0)) asked.reject(why);
  }
}

function open(): Worker {
  const here = new URL(import.meta.url);
  if (!here.protocol.startsWith("http") || here.origin === location.origin)
    return new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  // From another site, such as a CDN, a worker may not start, but one of ours may import it.
  const script = `import ${JSON.stringify(new URL("./worker.ts", here).href)};`;
  const url = URL.createObjectURL(new Blob([script], { type: "text/javascript" }));
  return new Worker(url, { type: "module" });
}

/** Downloads the compiler from `data` and starts it in a worker. */
export async function start(data: Data, progress?: (p: Progress) => void): Promise<Blood> {
  for (let tries = 0; ; tries++) {
    const worker = open();
    const ready = await new Promise<number | string | undefined>((resolve) => {
      worker.onmessage = ({ data: said }: MessageEvent<FromWorker>) => {
        if (said.is === "progress") progress?.({ loaded: said.loaded, total: said.total });
        else if (said.is === "ready") resolve(said.memory);
        else if (said.is === "broken") resolve(said.why);
      };
      // With no message, the worker's own file didn't load.
      worker.onerror = (e) => resolve(e.message || undefined);
      worker.postMessage({ data } satisfies ToWorker);
    });
    if (typeof ready === "number") return new Blood(worker, ready);
    worker.terminate();
    if (ready !== undefined) throw new Error(ready);
    const pause = PAUSES[tries];
    if (pause === undefined) throw new Error("Couldn't download the compiler's worker");
    await new Promise((r) => setTimeout(r, pause));
  }
}
