// After tsc: it rewrites imports from .ts to .js, but not the worker's address.

import { readFileSync, writeFileSync } from "node:fs";

const client = new URL("../dist/client.js", import.meta.url);
const code = readFileSync(client, "utf8");
if (!code.includes('"./worker.ts"')) throw new Error("dist/client.js doesn't start a worker");
writeFileSync(client, code.replaceAll('"./worker.ts"', '"./worker.js"'));
