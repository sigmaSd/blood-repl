import { expect, test } from "vite-plus/test";
import { type Answer, type Entry, live, markdown, matters, pack, unpack } from "../src/session.ts";

const said = (kind: Answer["kind"], text = "", type_name = ""): Answer => ({
  kind,
  printed: "",
  text,
  type_name,
});
const entry = (src: string, kind: Answer["kind"] = "quiet"): Entry => ({ src, answer: said(kind) });

test("links: a session comes back as it was, whatever is in it", async () => {
  const shared = { blood: "0.0.22", inputs: ['"é\n+/=" // 🩸', "x".repeat(5000), ""] };
  const hash = await pack(shared);
  expect(hash).toMatch(/^s=[\w-]+$/);
  expect(await unpack(`#${hash}`)).toEqual(shared);
});

test("links: one that is damaged, cut short or not ours opens nothing", async () => {
  const hash = await pack({ blood: "0.0.22", inputs: ["fn half(x: u64) -> u64 { x / 2 }"] });
  for (const bad of [
    "",
    "#",
    "#s=",
    "#s=%%%",
    "#s=AAAA",
    `#${hash.slice(0, -8)}`,
    `#${await pack({ blood: "1", inputs: [] })}`,
  ])
    expect(await unpack(bad), bad).toBe(undefined);
});

test("links: a small one can't unpack to something huge", async () => {
  expect(await unpack(`#${await pack({ blood: "1", inputs: ["a".repeat(5 << 20)] })}`)).toBe(undefined);
});

test("live: a reset forgets what's before it, unless it may have been undone", () => {
  const srcs = (entries: Entry[]) => live(entries).map((e) => e.src);
  expect(srcs([entry("1"), entry(":reset", "says"), entry("2")])).toEqual(["2"]);
  expect(srcs([entry("1"), entry(":reset", "says"), entry(":undo", "says")])).toEqual([
    "1",
    ":reset",
    ":undo",
  ]);
  expect(srcs([entry("1"), { src: ":reset" }])).toEqual(["1", ":reset"]);
});

test("matters: only what left something behind runs again", () => {
  expect(matters(entry("let x = 1u64"))).toBe(true);
  expect(matters(entry("xs.pop()", "value"))).toBe(true);
  expect(matters(entry(":undo", "says"))).toBe(true);
  expect(matters(entry('test "a" { assert false }', "failed"))).toBe(true);
  expect(matters(entry("while true {}", "failed"))).toBe(false);
  expect(matters(entry("nope", "error"))).toBe(false);
  expect(matters(entry(":list", "code"))).toBe(false);
});

test("markdown: inputs and answers, in a fence that code can't close", () => {
  const entries: Entry[] = [
    { src: '"```"', answer: { ...said("value", "```", "str"), printed: "hi\n" } },
    { src: "nope", answer: said("error", "unbound") },
  ];
  expect(markdown(entries, "https://x/#s=a", "0.0.22")).toBe(
    '````blood\nblood> "```"\nhi\n"```" : str\nblood> nope\nerror unbound\n````\n\n[Run it in the Blood REPL](https://x/#s=a) (Blood 0.0.22)\n',
  );
});

test("a film: counted instead of written out, and not run again after a crash", () => {
  const film = said("value", "40 20 120\u0006\u00050\u00070 0 0 1 hi\u0006", "screen.Film");
  const played = { src: "screen.play(2, start(), step, draw)", answer: film };
  expect(matters(played)).toBe(false);
  expect(markdown([played], "https://x/#s=a", "1")).toContain("draw)\n2 frames : screen.Film\n");
});
