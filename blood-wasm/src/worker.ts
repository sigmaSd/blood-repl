// Holds the compiler, so that the page doesn't freeze while it works. client.ts is the other side.

import { Core } from "./core.ts";
import type { Data, Files, Reply, Report } from "./types.ts";

export type ToWorker = { data: Data } | { check: Files } | { input: string };
export type FromWorker =
  | { is: "progress"; loaded: number; total: number }
  | { is: "ready"; memory: number }
  | { is: "answer"; answer: Report | Reply; memory: number }
  /** The compiler can't be used any more. */
  | { is: "broken"; why: string };

const say = (m: FromWorker) => postMessage(m);
let core: Core;

onmessage = async ({ data: ask }: MessageEvent<ToWorker>) => {
  try {
    if ("data" in ask) {
      core = await Core.load(ask.data, (p) => say({ is: "progress", ...p }));
      say({ is: "ready", memory: core.memory });
    } else {
      const answer = "check" in ask ? core.check(ask.check) : core.evaluate(ask.input);
      say({ is: "answer", answer, memory: core.memory });
    }
  } catch (e) {
    say({ is: "broken", why: e instanceof Error ? e.message : String(e) });
  }
};
