import { expect, test } from "vite-plus/test";
import { completion, quoted, tokens, unfinished } from "../src/text.ts";

test("tokens: they join back into the source, whatever it is", () => {
  for (const src of ['fn f() -> u64 { 1 } // "x', '"""a\n"b"', 'é "\\"" / 2.5', "'{'"])
    expect(
      tokens(src)
        .map(([t]) => t)
        .join(""),
    ).toBe(src);
});

test("tokens: comments, strings, numbers, keywords and types", () => {
  expect(tokens('fn "a" 12u64 Vec // b').filter(([, tone]) => tone)).toEqual([
    ["fn", "k"],
    ['"a"', "s"],
    ["12u64", "n"],
    ["Vec", "t"],
    ["// b", "c"],
  ]);
});

test("unfinished: open brackets and block strings wait for more", () => {
  expect(unfinished("fn f() {")).toBe(true);
  expect(unfinished('"""\ntext')).toBe(true);
  expect(unfinished("fn f() { 1 }")).toBe(false);
  expect(unfinished('"{" // (')).toBe(false);
});

test("unfinished: an attribute or a doc comment waits for its item", () => {
  expect(unfinished("@derive(Show)")).toBe(true);
  expect(unfinished("/// Doubles.")).toBe(true);
  expect(unfinished("@derive(Show) struct P { x: u64 }")).toBe(false);
});

test("quoted: written as Blood would", () => {
  expect(quoted('a "b"\n\\')).toBe('"a \\"b\\"\\n\\\\"');
});

test("completion: only what every match agrees on", () => {
  expect(completion("std.t", ["std.tasks.sleep(", "std.tasks.par_map(", "xs"])).toBe("asks.");
  expect(completion("ha", ["half"])).toBe("lf");
  expect(completion("half", ["half"])).toBe("");
  expect(completion("zz", ["half"])).toBe("");
});
