// Checks that this package reports what the real `blood check` and `blood --json check` do, on samples/ and on
// programs made by breaking them. Needs the same version of `blood` in PATH.
// usage: node tools/compare.ts [HOW_MANY_BROKEN_ONES]

import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { tmpdir } from "node:os";
import { load } from "../src/direct.ts";

const broken = Number(process.argv[2] ?? 150);
const folder = new URL("../samples/", import.meta.url);
const programs = readdirSync(folder)
  .sort()
  .map((name) => {
    const [main, ...others] = readFileSync(new URL(name, folder), "utf8").split(/\n--- (?=src\/)/);
    const files: Record<string, string> = { "src/main.blood": main! };
    for (const other of others)
      files[other.slice(0, other.indexOf("\n"))] = other.slice(other.indexOf("\n") + 1);
    return { name, files };
  });

// The same ones each time, so that a difference can be looked at again.
let seed = 7;
const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
const pick = <T>(from: T[]) => from[random(from.length)]!;
const CHANGES: [RegExp, string[]][] = [
  [/\b\d+\b|"[^"\n$]*"|\btrue\b/g, ['"s"', "true", "3", "1.5"]],
  [/\b(u64|str|bool|u8|f64)\b/g, ["str", "bool", "u8", "Vec<u64>"]],
  [/\b(move|mut|needs|fails|requires|let)\b/g, [""]],
  [/\b[a-z_]{2,}\b/g, ["main", "zzz", "x"]],
  [/[(){}]/g, [""]],
];
const samples = programs.length;
for (let i = 0; i < broken; i++) {
  const from = programs[i % samples]!;
  let text = from.files["src/main.blood"]!;
  for (let n = 0; n <= i % 3; n++) {
    const [what, by] = pick(CHANGES.slice(0, i % 5 ? 4 : 5));
    const places = [...text.matchAll(what)].filter((m) => m.index > 18); // past the namespace
    if (!places.length) continue;
    const at = pick(places);
    text = text.slice(0, at.index) + pick(by) + text.slice(at.index + at[0].length);
  }
  programs.push({ name: `${from.name} broken ${i}`, files: { ...from.files, "src/main.blood": text } });
}

/** What the command prints, on both of its outputs. */
const blood = (cwd: string, ...args: string[]) =>
  new Promise<{ out: string; err: string }>((resolve, reject) =>
    execFile("blood", args, { cwd, env: { ...process.env, NO_COLOR: "1" } }, (e, out, err) =>
      e && typeof e.code !== "number" ? reject(e) : resolve({ out, err }),
    ),
  );

const compiler = await load();
// A few folders used again and again: Blood keeps a cache for each one it sees.
const folders = Array.from({ length: 3 }, () => mkdtempSync(`${tmpdir()}/blood-compare-`));
let next = 0,
  same = 0;
try {
  await Promise.all(
    folders.map(async (cwd) => {
      for (let p = programs[next++]; p; p = programs[next++]) {
        rmSync(`${cwd}/src`, { recursive: true, force: true });
        writeFileSync(
          `${cwd}/package.blood`,
          'Package {\n    name: "session"\n    entry: "session.main"\n}\n',
        );
        for (const [path, text] of Object.entries(p.files)) {
          mkdirSync(dirname(`${cwd}/${path}`), { recursive: true });
          writeFileSync(`${cwd}/${path}`, text);
        }
        const plain = await blood(cwd, "check");
        const json = JSON.parse((await blood(cwd, "--json", "check")).out) as {
          ok: boolean;
          diagnostics: string[];
        };
        const theirs = { ok: json.ok, text: plain.out + plain.err, diagnostics: json.diagnostics };
        const { ok, text, diagnostics } = compiler.check(p.files);
        if (JSON.stringify({ ok, text, diagnostics }) === JSON.stringify(theirs)) same++;
        else
          console.log(
            `\n=== ${p.name}\n${p.files["src/main.blood"]}\n--- blood check\n${theirs.text}\n--- here\n${text}`,
          );
      }
    }),
  );
} finally {
  for (const cwd of folders) rmSync(cwd, { recursive: true, force: true });
}
console.log(`${same} of ${programs.length} reports are the same`);
process.exit(same === programs.length ? 0 : 1);
