// The page: a transcript, an input, and a worker (worker.ts) that holds the compiler.

import { type FromWorker, INPUT_MAX, mailbox, MAILBOX_BYTES, type Reply } from "../src/messages.ts";
import { completion, quoted, tokens, unfinished } from "../src/text.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const log = $("log"),
  input = $<HTMLTextAreaElement>("input"),
  paint = $("paint"),
  state = $("state");

/** The example buttons: inputs, cut at `---`. */
const TRIES: Record<string, string> = {
  "A contract": "fn half(x: u64) -> u64\n    requires x % 2 == 0\n{ x / 2 }\n---\nhalf(42)\n---\nhalf(7)",
  JSON: '@derive(std.Json, Show) struct User { name: str, age: u64 = 18 }\n---\nstd.json.decode<User>("{\\"name\\": \\"Ada\\"}")?',
  "A race":
    'race { { std.tasks.sleep(std.time.seconds(300))?; "slow" }, { std.tasks.sleep(std.time.millis(5))?; "fast" } }',
  "Pattern matching":
    "enum Shape { Circle(f64), Square(f64) }\n---\nfn area(s: Shape) -> f64 {\n    match s { .Circle(r) => 3.14159 * r * r, .Square(a) => a * a }\n}\n---\narea(.Circle(2.0))",
  "A service":
    'service Greeter { fn hello(name: str) -> str; }\n---\nlayer Loud: Greeter { fn hello(name: str) -> str { "HELLO ${name}!" } }\n---\nfn greet() -> str needs { Greeter } { Greeter.hello("world") }\n---\nprovide { Loud } { greet() }',
  "A test": 'test "sums" { assert 1u64 + 1 == 2 }\n---\ntest "wrong" { assert 1u64 + 1 == 3 }',
  Commands: ":help",
};

// ---- drawing ----

function coloured(src: string): DocumentFragment {
  const out = document.createDocumentFragment();
  for (const [text, tone] of tokens(src)) out.append(tone ? el("span", tone, text) : text);
  return out;
}

function el(tag: string, name: string, ...parts: (Node | string)[]): HTMLElement {
  const e = document.createElement(tag);
  if (name) e.className = name;
  e.append(...parts);
  return e;
}

function show(node: Node) {
  const near = log.scrollHeight - log.scrollTop - log.clientHeight < 120;
  log.append(node);
  if (near) log.scrollTop = log.scrollHeight;
}

const wrong = (label: string, text: string, name = "bad") =>
  show(el("pre", name, el("b", "", label), ` ${text}`));

function answer(r: Pick<Reply, "kind" | "text"> & Partial<Reply>) {
  if (r.printed) show(el("pre", "", r.printed.replace(/\n$/, "")));
  switch (r.kind) {
    case "value": {
      const text = r.type_name === "str" ? quoted(r.text) : r.text;
      show(el("pre", "", coloured(text), el("span", "of", `${text ? " " : ""}: ${r.type_name}`)));
      break;
    }
    case "type":
    case "code":
      show(el("pre", "", coloured(r.text)));
      break;
    case "defined":
    case "says":
      show(el("pre", "note", r.text));
      break;
    case "pass":
      show(el("pre", "good", el("b", "", "pass"), ` ${r.text}`));
      break;
    case "error":
    case "failed":
      wrong(r.kind, r.text, "bad caret");
      break;
    case "quiet":
  }
}

// ---- the worker ----

let worker: Worker, box: ReturnType<typeof mailbox>;
let phase: "starting" | "ready" | "failed" = "starting";
/** What the worker was last said to be doing while it starts, and when it began this or the current input. */
let doing = "Starting",
  since = performance.now();
let busy = "";
let names: string[] = [];
const queue: string[] = [];

// A slow phone can take a while, so show that it's still going.
setInterval(() => {
  const s = Math.round((performance.now() - since) / 1000);
  if (phase === "starting" && s > 4) state.textContent = `${doing}, ${s} s`;
  else if (busy && s > 1) state.textContent = `Running, ${s} s`;
}, 1000);

function start() {
  phase = "starting";
  since = performance.now();
  const shared = new SharedArrayBuffer(MAILBOX_BYTES);
  box = mailbox(shared);
  worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
    switch (data.is) {
      case "progress":
        state.textContent = doing = data.text;
        break;
      case "ready":
        phase = "ready";
        next();
        break;
      case "reply":
        names = data.reply.names;
        answer(data.reply);
        busy = "";
        next(performance.now() - since);
        break;
      case "broken":
        broken(data.why);
    }
  };
  worker.onerror = (e) => broken(e.message);
  worker.postMessage(shared);
}

function broken(why: string) {
  worker.terminate();
  const during = busy ? " on that input" : "";
  busy = "";
  if (phase !== "ready") {
    phase = "failed";
    state.textContent = "The compiler couldn't start";
    wrong("error", why);
    return;
  }
  wrong("error", `the compiler crashed${during}, so it is starting again with an empty session`);
  console.error(why);
  start();
}

/** Runs the next input in the queue, if the compiler is free. `took` is how long the last one ran, in ms. */
function next(took?: number) {
  if (phase !== "ready" || busy) return;
  const src = queue.shift();
  if (src === undefined) {
    const time =
      took === undefined ? "" : took < 1000 ? `${Math.round(took)} ms` : `${(took / 1000).toFixed(1)} s`;
    state.textContent = time ? `Ready, that took ${time}` : "Ready";
    return;
  }
  show(el("div", "in", el("pre", "", coloured(src))));
  const bytes = new TextEncoder().encode(src);
  if (bytes.length > INPUT_MAX) {
    answer({ kind: "error", text: "that input is too long" });
    return next();
  }
  busy = src;
  state.textContent = "Running";
  since = performance.now();
  box.input.set(bytes);
  Atomics.store(box.length, 0, bytes.length);
  Atomics.notify(box.length, 0);
}

function run(inputs: string[]) {
  queue.push(...inputs);
  log.scrollTop = log.scrollHeight;
  next();
}

// ---- typing ----

const past = JSON.parse(localStorage.getItem("past") ?? "[]") as string[];
/** Where the arrows are in `past`; at its end, what was being typed is in `draft`. */
let at = past.length,
  draft = "";

function fill(text: string) {
  input.value = text;
  input.setSelectionRange(text.length, text.length);
  repaint();
}

/** The textarea's text is transparent: the coloured copy under it is what shows. */
function repaint() {
  paint.replaceChildren(coloured(input.value), "\u200b");
}

function submit() {
  const text = input.value.trim();
  fill("");
  if (!text) return;
  if (past.at(-1) !== text) past.push(text);
  localStorage.setItem("past", JSON.stringify(past.slice(-200)));
  at = past.length;
  run([text]);
}

const COMMANDS = [":help", ":type ", ":test", ":list", ":undo", ":redo", ":reset"];
const COMMON =
  "assert match provide return service struct std.sys.Stdio.write_out( std.sys.write_text( std.sys.Fs.read_text( " +
  "std.tasks.sleep( std.tasks.par_map( std.time.millis( std.json.encode( std.json.decode<";

function complete(): boolean {
  const end = input.selectionStart,
    before = input.value.slice(0, end);
  const word = before.match(/[:\w.]+$/)?.[0];
  if (!word) return false;
  const more = completion(word, [...(word === before ? COMMANDS : []), ...names, ...COMMON.split(" ")]);
  if (!more) return false;
  input.setRangeText(more, end, input.selectionEnd, "end");
  repaint();
  return true;
}

/** Up and down go through past inputs, unless there's a line to move to. */
function recall(e: KeyboardEvent, by: -1 | 1) {
  const beyond = by < 0 ? input.value.slice(0, input.selectionStart) : input.value.slice(input.selectionEnd);
  if (beyond.includes("\n") || at + by < 0 || at + by > past.length) return;
  e.preventDefault();
  if (at === past.length) draft = input.value;
  at += by;
  fill(past[at] ?? draft);
}

input.oninput = repaint;
input.onkeydown = (e) => {
  if (e.isComposing) return;
  if (e.key === "Enter" && !e.shiftKey && !unfinished(input.value)) {
    e.preventDefault();
    submit();
  } else if (e.key === "Tab" && !e.shiftKey) {
    if (complete()) e.preventDefault(); // else Tab moves on, so the keyboard isn't trapped here
  } else if (e.key === "ArrowUp") recall(e, -1);
  else if (e.key === "ArrowDown") recall(e, 1);
};
$<HTMLFormElement>("form").onsubmit = (e) => {
  e.preventDefault();
  submit();
  input.focus();
};
log.onclick = () => {
  if (getSelection()?.isCollapsed) input.focus();
};
for (const [name, text] of Object.entries(TRIES)) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = name;
  button.onclick = () => run(text.split("\n---\n"));
  $("tries").append(button);
}

$("version").textContent = __APP_VERSION__;
repaint();
show(
  el(
    "pre",
    "note",
    "Type an expression or a definition, or pick an example. The first visit downloads the compiler, about 40 MB.",
  ),
);
if (self.crossOriginIsolated) start();
else {
  phase = "failed";
  state.textContent = "This browser is too old to run the compiler, or something is blocking shared memory";
}
