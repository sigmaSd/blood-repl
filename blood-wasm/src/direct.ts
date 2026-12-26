// The Blood compiler in the current thread, for Node or for a worker of your own.

import { Core } from "./core.ts";
import { data } from "./data.ts";
import type { Options } from "./index.ts";

export { BLOOD } from "./data.ts";
export type { Core as Blood } from "./core.ts";
export type { Data, Files, Part, Progress, Reply, Report } from "./types.ts";

/** Loads the compiler. Its answers block this thread. */
export function load(options: Options = {}): Promise<Core> {
  return Core.load(options.data ?? data, options.onProgress);
}
