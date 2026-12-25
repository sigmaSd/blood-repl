// Reads what `screen.play` answers (../screen.blood): the frames of an app, as rows of cells that Blood's `tui`
// painted. Pure, so tests/film.test.ts runs it without a browser. ../ui/panel.ts plays the result.

/** The type that marks an answer as something to play. */
export const FILM = "screen.Film";

/** A stretch of text that looks the same. Colours are ready for CSS; a missing one is the panel's own. */
export interface Run {
  text: string;
  ink?: string;
  ground?: string;
  bold: boolean;
  dim: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  /** Whether each character fills two columns. */
  wide: boolean;
}
export type Row = Run[];
export interface Film {
  cols: number;
  rows: number;
  /** How long to show each frame, in ms. */
  pace: number;
  /** Each frame's rows. One that didn't change is the same object as in the frame before. */
  frames: Row[][];
}

// What keeps the parts apart, from ../screen.blood.
const FRAME = "\u0006",
  ROW = "\u0005",
  RUN = "\u0007";

/** The sixteen named colours, toned to be read on a dark ground. */
const NAMED = (
  "#1d2126 #f2575b #7fd6a4 #f2c879 #6aa8f0 #d08ae0 #6fd0d8 #d5dae0 " +
  "#6b747e #ff8286 #a6ebc2 #ffe0a0 #9cc7ff #e6b0f2 #a2eaf0 #ffffff"
).split(" ");
const rgb = (r: number, g: number, b: number) => `rgb(${r} ${g} ${b})`;

/** A colour of `tui`'s: which kind in the top byte, then an index or red, green and blue. */
function colour(raw: number): string | undefined {
  const n = raw & 0xff;
  switch (raw >>> 24) {
    case 1:
      return NAMED[n];
    case 2: {
      if (n < 16) return NAMED[n];
      if (n > 231) return rgb(8 + (n - 232) * 10, 8 + (n - 232) * 10, 8 + (n - 232) * 10);
      const level = (l: number) => (l ? 55 + l * 40 : 0);
      return rgb(level(Math.floor((n - 16) / 36)), level(Math.floor((n - 16) / 6) % 6), level((n - 16) % 6));
    }
    case 3:
      return rgb((raw >> 16) & 0xff, (raw >> 8) & 0xff, n);
    default:
      return undefined;
  }
}

function readRun(sent: string): Run {
  const [, bits, ink, ground, width, text = ""] = /^(\d+) (\d+) (\d+) (\d+) (.*)$/s.exec(sent) ?? [];
  const has = (bit: number) => (Number(bits) & bit) !== 0;
  const run: Run = {
    text: has(64) ? text.replace(/./gsu, " ") : text, // hidden
    ink: colour(Number(ink)),
    ground: colour(Number(ground)),
    bold: has(1),
    dim: has(2),
    italic: has(4),
    underline: has(8) || has(256),
    strike: has(128),
    wide: width === "2",
  };
  // Reversed: each takes the other's place, and the panel's own two have to be named then.
  if (has(32)) [run.ink, run.ground] = [run.ground ?? "var(--well)", run.ink ?? "var(--ink)"];
  return run;
}

/** Reads a film, or answers nothing when `shown` isn't one or has no frames. */
export function film(shown: string): Film | undefined {
  const [head = "", ...sent] = shown.split(FRAME);
  const [cols = 0, rows = 0, pace = 0] = head.split(" ").map(Number);
  // A session can have a type of the same name: don't let one ask for a huge screen or a frantic one.
  if (!sent.length || !(cols > 0 && cols <= 200 && rows > 0 && rows <= 100 && pace >= 20 && pace <= 10_000))
    return undefined;
  let now: Row[] = Array.from({ length: rows }, () => []);
  const frames = sent.map((frame) => {
    now = [...now];
    for (const row of frame.split(ROW).slice(1)) {
      const [y, ...runs] = row.split(RUN);
      if (Number(y) < rows) now[Number(y)] = runs.map(readRun);
    }
    return now;
  });
  return { cols, rows, pace, frames };
}

/** What stands for a film where it can't be played: `32 frames`. */
export function length(shown: string): string {
  const n = shown.split(FRAME).length - 1;
  return `${n} frame${n === 1 ? "" : "s"}`;
}
