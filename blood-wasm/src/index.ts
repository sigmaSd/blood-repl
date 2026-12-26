// The Blood compiler for a web page, in a worker.

import { type Blood, start as startFrom } from "./client.ts";
import { data } from "./data.ts";
import type { Data, Progress } from "./types.ts";

export { BLOOD } from "./data.ts";
export type { Blood } from "./client.ts";
export type { Data, Files, Part, Progress, Reply, Report } from "./types.ts";

export interface Options {
  /** Called as the download goes on. */
  onProgress?: (progress: Progress) => void;
  /** Where the compiler's files are, when not in this package. */
  data?: Data;
}

/** Downloads the compiler and starts it in a worker. */
export function start(options: Options = {}): Promise<Blood> {
  return startFrom(options.data ?? data, options.onProgress);
}
