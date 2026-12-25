import { expect, test } from "vite-plus/test";
import { film, length } from "../src/film.ts";

/** A film the way ../screen.blood writes it: frames of rows, each its number and runs of "looks text". */
const written = (head: string, ...frames: Record<number, string[]>[]) =>
  [
    head,
    ...frames.map((rows) =>
      Object.entries(rows)
        .map(([y, runs]) => `\u0005${y}${runs.map((r) => `\u0007${r}`).join("")}`)
        .join(""),
    ),
  ].join("\u0006");

test("film: a frame holds only the rows that changed, and the others stay", () => {
  const read = film(written("4 2 120", { 0: ["0 0 0 1 ab  "], 1: ["0 0 0 1 cd"] }, { 1: ["0 0 0 1 e  f"] }))!;
  expect([read.cols, read.rows, read.pace]).toEqual([4, 2, 120]);
  const texts = read.frames.map((rows) => rows.map((row) => row.map((run) => run.text).join("")));
  expect(texts).toEqual([
    ["ab  ", "cd"],
    ["ab  ", "e  f"],
  ]);
  expect(read.frames[1]![0]).toBe(read.frames[0]![0]);
});

test("film: attributes, the kinds of colour and wide characters", () => {
  const red = 0x03ff0000,
    third = 0x01000003,
    cube = 0x02000000 + 196,
    grey = 0x02000000 + 232;
  const looks = [`1 ${red} ${third} 1 a`, `32 ${red} 0 1 b`, `10 ${cube} ${grey} 2 \u{1f7e5}`];
  const [bold, reversed, wide] = film(written("9 1 120", { 0: looks }))!.frames[0]![0]!;
  expect(bold).toMatchObject({ bold: true, dim: false, wide: false, ink: "rgb(255 0 0)", ground: "#f2c879" });
  expect(reversed).toMatchObject({ ink: "var(--well)", ground: "rgb(255 0 0)" });
  expect(wide).toMatchObject({ dim: true, underline: true, wide: true, text: "\u{1f7e5}" });
  expect(wide).toMatchObject({ ink: "rgb(255 0 0)", ground: "rgb(8 8 8)" });
});

test("film: what isn't one, has no frames or asks for too much is refused", () => {
  for (const bad of [
    "",
    "hello",
    "40 20 120",
    "0 20 120\u0006",
    "9999 9999 120\u0006",
    "40 20 0\u0006",
    "40 20 99999\u0006",
    "a b c\u0006",
  ])
    expect(film(bad), JSON.stringify(bad)).toBe(undefined);
  // rows outside the screen and runs it can't read don't break the rest
  expect(film(written("4 1 120", { 7: ["0 0 0 1 x"], 0: ["oops"] }))!.frames[0]).toHaveLength(1);
});

test("film: its length in words", () => {
  expect(length(written("4 1 120", {}))).toBe("1 frame");
  expect(length(written("4 1 120", {}, {}))).toBe("2 frames");
});
