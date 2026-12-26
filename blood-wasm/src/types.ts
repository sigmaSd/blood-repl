// What goes in and out of the compiler.

/** What `blood check` says about a program. */
export interface Report {
  /** Whether the program is fine. */
  ok: boolean;
  /** What `blood check` prints. */
  text: string;
  /** The same errors one by one, as in `blood --json check`. */
  diagnostics: string[];
}

/** The answer to one input: `Reply` in ../blood/browser.blood. */
export interface Reply {
  kind: "quiet" | "value" | "type" | "code" | "defined" | "says" | "pass" | "error" | "failed";
  /** What the program printed. */
  printed: string;
  /** The value, the error or the message. */
  text: string;
  /** The value's type. */
  type_name: string;
  /** The names that the session defines so far. */
  names: string[];
}

/** One program: the text of its only file, or each file's text by its path, such as `src/main.blood`. */
export type Files = string | Record<string, string>;

/** Where to download the compiler: each part is one gzip stream, cut into files. */
export interface Data {
  wasm: Part;
  std: Part;
}
export interface Part {
  /** Addresses, in order. */
  files: string[];
  /** Bytes in all. */
  size: number;
}

export interface Progress {
  loaded: number;
  total: number;
}
