import { expect, test } from "vite-plus/test";
import { fetched } from "../src/download.ts";

/** A `fetch` that gives these answers in turn, and the options it was called with. */
function answers(...all: (number | Error)[]) {
  const asked: (RequestInit | undefined)[] = [];
  const get = (_: unknown, options?: RequestInit) => {
    asked.push(options);
    const next = all.shift()!;
    return next instanceof Error
      ? Promise.reject(next)
      : Promise.resolve(new Response("x", { status: next }));
  };
  return { get, asked };
}

test("download: a file that is missing for a moment is fetched again, past the browser's cache", async () => {
  const { get, asked } = answers(404, new Error("offline"), 200);
  expect((await fetched("/a", get, [0, 0, 0])).status).toBe(200);
  expect(asked).toEqual([{}, { cache: "reload" }, { cache: "reload" }]);
});

test("download: a file that stays missing says to reload the page", async () => {
  const { get, asked } = answers(404, 404, 404);
  await expect(fetched("/a", get, [0, 0])).rejects.toThrow(/Reload it/);
  expect(asked.length).toBe(3);
});
