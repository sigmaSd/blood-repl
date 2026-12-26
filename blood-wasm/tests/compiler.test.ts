// The built compiler, when there is one (../build.sh).
import { existsSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import { load } from "../src/direct.ts";

test.runIf(existsSync(new URL("../data", import.meta.url)))(
  "compiler: checks programs, and runs inputs in a session",
  { timeout: 60_000 },
  async () => {
    const seen: number[] = [];
    const blood = await load({ onProgress: (p) => seen.push(p.loaded / p.total) });
    expect(seen.at(-1)).toBe(1);

    const bad = "namespace app\n\nfn main() -> u64 { helper() }\n";
    expect(blood.check(bad)).toMatchObject({
      ok: false,
      text: expect.stringContaining("src/main.blood:3:20"),
    });
    const helper = "namespace app\n\nfn helper() -> u64 { 1 }\n";
    const clean = { ok: true, text: "ok: check\n", diagnostics: [] };
    expect(blood.check({ "src/main.blood": bad, "src/helper.blood": helper })).toEqual(clean);
    // the second file is gone again
    expect(blood.check(bad).ok).toBe(false);

    expect(blood.evaluate("fn half(x: u64) -> u64 requires x % 2 == 0 { x / 2 }").kind).toBe("defined");
    expect(blood.evaluate("half(42)")).toMatchObject({ kind: "value", text: "21", type_name: "u64" });
    expect(blood.evaluate("half(7)")).toMatchObject({ kind: "failed", text: "requires_violation" });
    expect(blood.check(bad).ok).toBe(false);
    expect(blood.evaluate("half(8)").text).toBe("4");
  },
);
