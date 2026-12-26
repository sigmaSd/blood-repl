// A session as the page keeps it: what was typed, with what was answered. This is what a reload brings back, a
// shared link holds and Copy writes out. Pure, so tests/session.test.ts runs it without a browser.

import type { Reply } from "../../blood-wasm/src/types.ts";
import { FILM, length } from "./film.ts";
import { quoted } from "./text.ts";

/** What was answered, without the names for Tab. */
export type Answer = Omit<Reply, "names">;
export interface Entry {
  src: string;
  /** Missing until it has run. */
  answer?: Answer;
}

/** The entries that still count: a reset drops what's before it, unless an undo may have brought it back. */
export function live<T extends Entry>(entries: T[]): T[] {
  const reset = entries.findLastIndex((e) => e.src === ":reset" && e.answer);
  return entries.slice(reset + 1).some((e) => e.src === ":undo") ? entries : entries.slice(reset + 1);
}

/** Whether a new compiler has to run `entry` again to be where the old one was. A value may have changed a
 *  variable on the way, so those count; what was refused or failed left nothing, except a failed test. */
export function matters({ src, answer }: Entry): boolean {
  if (/^:(?!undo|redo|reset)/.test(src)) return false;
  if (answer?.type_name === FILM) return false; // slow, and it only draws
  return answer?.kind === "failed" ? /(^|\s)test\s*"/.test(src) : answer?.kind !== "error";
}

/** An answer as text, the way the terminal version prints it. */
export function written(a: Answer): string {
  const text = a.type_name === "str" ? quoted(a.text) : a.type_name === FILM ? length(a.text) : a.text;
  const said = {
    quiet: "",
    value: `${text}${text ? " " : ""}: ${a.type_name}`,
    type: a.text,
    code: a.text,
    defined: a.text,
    says: a.text,
    pass: `pass ${a.text}`,
    error: `error ${a.text}`,
    failed: `failed ${a.text}`,
  }[a.kind];
  return [a.printed.replace(/\n$/, ""), said].filter(Boolean).join("\n");
}

/** The session as a Markdown code block, with a link that opens it. */
export function markdown(entries: Entry[], link: string, blood: string): string {
  const text = entries
    .flatMap((e) => [`blood> ${e.src}`, e.answer ? written(e.answer) : ""])
    .filter(Boolean)
    .join("\n");
  // The fence has to be longer than any inside the session.
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map(([ticks]) => ticks.length));
  const fence = "`".repeat(longest + 1);
  return `${fence}blood\n${text}\n${fence}\n\n[Run it in the Blood REPL](${link}) (Blood ${blood})\n`;
}

// ---- links ----

export interface Shared {
  /** The version of Blood it was written with. */
  blood: string;
  inputs: string[];
}

/** The most a link may unpack to, since a few bytes can be made to hold gigabytes. */
const UNPACKED_MAX = 4 << 20;

async function through(bytes: Uint8Array<ArrayBuffer>, by: GenericTransformStream, max = Infinity) {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const reader = new Blob([bytes]).stream().pipeThrough(by).getReader();
  for (let r = await reader.read(); !r.done; r = await reader.read()) {
    parts.push(r.value);
    size += r.value.length;
    if (size > max) {
      void reader.cancel();
      throw new Error("too big");
    }
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

/** What goes after `#` in a link. */
export async function pack(shared: Shared): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify([shared.blood, ...shared.inputs]));
  const packed = await through(json, new CompressionStream("deflate-raw"));
  let chars = "";
  for (const b of packed) chars += String.fromCharCode(b);
  return `s=${btoa(chars).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "")}`;
}

/** The session in a link's `#…`, or nothing when it holds none or is damaged. */
export async function unpack(hash: string): Promise<Shared | undefined> {
  try {
    const base64 = hash.replace(/^#?s=/, "").replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const json = await through(bytes, new DecompressionStream("deflate-raw"), UNPACKED_MAX);
    const all: unknown = JSON.parse(new TextDecoder().decode(json));
    if (!Array.isArray(all) || !all.every((x) => typeof x === "string") || all.length < 2) return undefined;
    const [blood = "", ...inputs] = all;
    return { blood, inputs };
  } catch {
    return undefined; // cut short, or not one of ours
  }
}
