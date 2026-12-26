// What the page and its worker say to each other. Inputs don't go by message: the worker is blocked inside the
// compiler, so the page writes them to shared memory and wakes it.

/** The most bytes one input can be. */
export const INPUT_MAX = 1 << 20;

/** The shared memory: `length` is 0 until the page has put an input in `input`, and wakes the worker. */
export function mailbox(shared: SharedArrayBuffer) {
  return { length: new Int32Array(shared, 0, 1), input: new Uint8Array(shared, 8, INPUT_MAX) };
}
export const MAILBOX_BYTES = 8 + INPUT_MAX;

/** One answer: `Reply` in ../serve/browser.blood. */
export interface Reply {
  kind: "quiet" | "value" | "type" | "code" | "defined" | "says" | "pass" | "error" | "failed";
  printed: string;
  text: string;
  type_name: string;
  /** Names that Tab can complete. */
  names: string[];
}

export type FromWorker =
  | { is: "progress"; text: string }
  | { is: "ready" }
  /** `memory` is what the compiler holds by now, in bytes. It never gives any back. */
  | { is: "reply"; reply: Reply; memory: number }
  | { is: "broken"; why: string };

/** public/data/manifest.json, written by build.sh and built into the page: each part is one gzip stream, cut into files. */
export interface Manifest {
  wasm: Part;
  std: Part;
}
export interface Part {
  files: string[];
  size: number;
}
