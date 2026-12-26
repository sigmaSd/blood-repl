// The page: a transcript, an input, and a worker (worker.ts) that holds the compiler.

import { OUTDATED, PAUSES } from "../src/download.ts";
import { type FromWorker, INPUT_MAX, mailbox, MAILBOX_BYTES } from "../src/messages.ts";
import { type Answer, type Entry, live, markdown, matters, pack, unpack } from "../src/session.ts";
import { FILM, length } from "../src/film.ts";
import { completion, quoted, tokens, unfinished } from "../src/text.ts";

import life from "./life.txt?raw";
import * as panel from "./panel.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const log = $("log"),
  input = $<HTMLTextAreaElement>("input"),
  paint = $("paint"),
  state = $("state");

/** The version of Blood in ui/public/data/. */
const BLOOD = "0.0.23";

/** The example buttons: inputs, cut at `---`. */
const TRIES: Record<string, string> = {
  "Game of Life": life.trim(),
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

function show(node: Node, on: HTMLElement = log) {
  const near = log.scrollHeight - log.scrollTop - log.clientHeight < 120;
  on.append(node);
  if (near) log.scrollTop = log.scrollHeight;
}

const wrong = (label: string, text: string, on = log, name = "bad") =>
  show(el("pre", name, el("b", "", label), ` ${text}`), on);

function draw(r: Answer, on: HTMLElement) {
  if (r.printed) show(el("pre", "", r.printed.replace(/\n$/, "")), on);
  switch (r.kind) {
    case "value": {
      if (r.type_name === FILM) {
        const button = el("button", "play", "Play");
        button.onclick = (e) => {
          e.stopPropagation(); // the transcript would give the input the focus, and a phone its keyboard
          panel.play(r.text);
        };
        show(el("pre", "", `${length(r.text)} `, el("span", "of", `: ${r.type_name} `), button), on);
        break;
      }
      const text = r.type_name === "str" ? quoted(r.text) : r.text;
      show(el("pre", "", coloured(text), el("span", "of", `${text ? " " : ""}: ${r.type_name}`)), on);
      break;
    }
    case "type":
    case "code":
      show(el("pre", "", coloured(r.text)), on);
      break;
    case "defined":
    case "says":
      show(el("pre", "note", r.text), on);
      break;
    case "pass":
      show(el("pre", "good", el("b", "", "pass"), ` ${r.text}`), on);
      break;
    case "error":
    case "failed":
      wrong(r.kind, r.text, on, "bad caret");
      break;
    case "quiet":
  }
}

// ---- the session ----

/** An entry, and where it shows. */
interface Shown extends Entry {
  on: HTMLElement;
}
let session: Shown[] = [];

/** Shows an input at once; its answer goes under it when it has run. */
function add({ src, answer }: Entry): Shown {
  const typed = el("pre", "", coloured(src));
  typed.title = "Put this back in the box";
  typed.onclick = () => {
    if (getSelection()?.isCollapsed) reuse(src);
  };
  const shown: Shown = { src, on: el("div", "entry", el("div", "in", typed)) };
  if (answer) settle(shown, answer);
  session.push(shown);
  show(shown.on);
  return shown;
}

function settle(entry: Shown, { kind, printed, text, type_name }: Answer) {
  entry.answer = { kind, printed, text, type_name };
  draw(entry.answer, entry.on);
  if (type_name === FILM && kind === "value" && panel.play(text)) {
    // The panel took some of the transcript's room.
    log.scrollTop = log.scrollHeight;
  }
}

const opened = location.hash;
/** Where the session is kept: for this tab only, so that two tabs don't overwrite each other, and apart for each
 *  link, so that opening one doesn't replace what you were doing. Clearing a link's page gives it a place of its own. */
let kept = (history.state as { kept?: string } | null)?.kept ?? `session${opened}`;

function keep() {
  session = live(session);
  try {
    sessionStorage.setItem(kept, JSON.stringify(session.map(({ src, answer }) => ({ src, answer }))));
  } catch {
    // Too big for the browser, or storage is off: a reload then brings back less.
  }
}

/** Has the compiler run again what a session it no longer holds was made of. */
function restore() {
  queue.push(
    ...session.filter((e) => !e.answer || matters(e)).map((entry) => ({ entry, again: !!entry.answer })),
  );
  restoring = queue.filter((job) => job.again).length;
}

async function open() {
  const entries = JSON.parse(sessionStorage.getItem(kept) ?? "[]") as Entry[];
  if (entries.length || !opened.startsWith("#s=")) {
    for (const entry of entries) add(entry);
    restore();
    return;
  }
  const shared = await unpack(opened);
  if (!shared) return wrong("error", "this link is damaged or cut short, so there is nothing to open");
  if (shared.blood !== BLOOD)
    show(
      el(
        "pre",
        "note",
        `Written with Blood ${shared.blood}. This page has ${BLOOD}, so it may answer differently.`,
      ),
    );
  run(shared.inputs);
}

async function link(): Promise<string> {
  const inputs = session.map((e) => e.src);
  return `${location.origin}/#${await pack({ blood: BLOOD, inputs })}`;
}

/** Copies what `make` answers. Safari only allows it when the copying starts during the click. */
async function copy(make: () => Promise<string>, done: (text: string) => string) {
  if (!session.length) {
    state.textContent = "Nothing to copy yet: type something first";
    return;
  }
  const text = make();
  try {
    const blob = text.then((t) => new Blob([t], { type: "text/plain" }));
    await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
    state.textContent = done(await text);
  } catch {
    state.textContent = "This browser didn't allow copying, so it is shown above";
    show(el("pre", "note", await text));
    log.scrollTop = log.scrollHeight;
  }
}
$("share").onclick = () =>
  copy(link, (url) =>
    url.length < 2000
      ? "Link copied"
      : `Link copied. It has ${url.length} characters, which some apps cut short`,
  );
$("copy").onclick = () =>
  copy(
    async () => markdown(session, await link(), BLOOD),
    () => "Copied as Markdown",
  );

/** What says that the page was cleared, until the next input. */
let cleared: HTMLElement | undefined;

$("clear").onclick = () => {
  const before = { session, kept, url: location.href, shown: [...log.childNodes] };
  session = [];
  names = [];
  queue.length = restoring = 0;
  if (location.hash) {
    kept = `session ${Date.now()}`;
    history.replaceState({ kept }, "", "/");
  }
  keep();
  panel.close();
  if (phase === "ready") {
    // Only a new compiler stops what is running and gives back the memory an app took. Otherwise a reset will do:
    // a private window doesn't keep the compiler, and would download it again.
    if (busy || memory > MEMORY_MAX) renew();
    else {
      queue.push({ entry: { src: ":reset", on: el("div", "") }, again: true });
      remembers = true;
      next();
    }
  }
  const undo = el("button", "play", "Undo");
  undo.onclick = (e) => {
    e.stopPropagation(); // see Play
    ({ session, kept } = before);
    history.replaceState(before.url.includes("#") ? null : history.state, "", before.url);
    cleared = undefined;
    log.replaceChildren(...before.shown);
    log.scrollTop = log.scrollHeight;
    restore();
    keep();
    next();
  };
  cleared = el("pre", "note", "Cleared. ", undo);
  log.replaceChildren(cleared);
  undo.focus();
};

// ---- the worker ----

let worker: Worker, box: ReturnType<typeof mailbox>;
let phase: "starting" | "ready" | "failed" = "starting";
/** What the worker was last said to be doing while it starts, and when it began this or the current input. */
let doing = "Starting",
  since = performance.now();
let names: string[] = [];

/** An input to run. One that runs `again` was answered before, so its answer isn't shown. */
interface Job {
  entry: Shown;
  again: boolean;
}
let busy: Job | undefined;
const queue: Job[] = [];
/** How many inputs the current restoring began with. */
let restoring = 0;
/** What the compiler held after its last answer, in bytes, and how much is worth starting a new one for. It begins
 *  with about 400 MB. */
let memory = 0;
const MEMORY_MAX = 700e6;
/** Whether an `:undo` in this compiler could bring back what Clear removed. */
let remembers = false;
/** How many times in a row the worker's file didn't load. */
let unloaded = 0;

// A slow phone can take a while, so show that it's still going.
setInterval(() => {
  const s = Math.round((performance.now() - since) / 1000);
  if (phase === "starting" && s > 4) state.textContent = `${doing}, ${s} s`;
  else if (busy && !busy.again && s > 1) state.textContent = `Running, ${s} s`;
}, 1000);

function start() {
  phase = "starting";
  memory = 0;
  remembers = false;
  since = performance.now();
  state.textContent = doing = "Starting";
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
        unloaded = 0;
        next();
        break;
      case "reply":
        ({ names } = data.reply);
        ({ memory } = data);
        if (busy && !busy.again) settle(busy.entry, data.reply);
        busy = undefined;
        keep();
        next(performance.now() - since);
        break;
      case "broken":
        broken(data.why);
    }
  };
  // With no message, the worker's own file didn't load, which can happen for a moment after the site is updated.
  worker.onerror = (e) => {
    const pause = PAUSES[unloaded++];
    if (e.message || pause === undefined) return broken(e.message || OUTDATED);
    const failed = worker;
    setTimeout(() => failed === worker && start(), pause);
  };
  worker.postMessage(shared);
}

/** Puts a new compiler in the place of this one, with the session. */
function renew() {
  worker.onmessage = null;
  worker.terminate();
  busy = undefined;
  queue.length = 0;
  restore();
  start();
}

function broken(why: string) {
  worker.terminate();
  const during = busy;
  busy = undefined;
  if (phase !== "ready") {
    phase = "failed";
    state.textContent = "The compiler couldn't start";
    wrong("error", why);
    return;
  }
  console.error(why);
  // A crash while restoring would come back each time, so that one starts from nothing.
  const lost = during?.again;
  const text = `the compiler crashed${during && !lost ? " on this input" : ""}, so it is starting again${lost ? " with an empty session" : ""}`;
  if (during && !lost) settle(during.entry, { kind: "error", printed: "", text, type_name: "" });
  else wrong("error", text);
  const waiting = queue.splice(0).filter((job) => !job.again);
  if (lost) session = waiting.map((job) => job.entry);
  restore();
  keep();
  start();
}

/** Runs the next input in the queue, if the compiler is free. `took` is how long the last one ran, in ms. */
function next(took?: number) {
  if (phase !== "ready" || busy) return;
  const job = queue.shift();
  if (!job) {
    const time =
      took === undefined ? "" : took < 1000 ? `${Math.round(took)} ms` : `${(took / 1000).toFixed(1)} s`;
    state.textContent = restoring ? "Ready, with your session" : time ? `Ready, that took ${time}` : "Ready";
    restoring = 0;
    return;
  }
  const bytes = new TextEncoder().encode(job.entry.src);
  if (bytes.length > INPUT_MAX) {
    settle(job.entry, { kind: "error", printed: "", text: "that input is too long", type_name: "" });
    return next();
  }
  busy = job;
  const left = queue.filter((other) => other.again).length;
  if (job.again && restoring)
    state.textContent = `Bringing back your session, ${restoring - left} of ${restoring}`;
  else if (!job.again) {
    state.textContent = "Running";
    restoring = 0;
  }
  since = performance.now();
  box.input.set(bytes);
  Atomics.store(box.length, 0, bytes.length);
  Atomics.notify(box.length, 0);
}

function run(inputs: string[]) {
  cleared?.remove();
  cleared = undefined;
  if (remembers && inputs.includes(":undo")) renew();
  for (const src of inputs) queue.push({ entry: add({ src }), again: false });
  keep();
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

/** Puts an earlier input back in the box. What was being typed is one step down in the history. */
function reuse(src: string) {
  const typing = input.value.trim();
  if (typing && past.at(-1) !== typing && !past.includes(typing)) past.push(typing);
  at = past.length;
  fill(src);
  input.focus();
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
$("blood").textContent = BLOOD;
// The same page with another link after `#` doesn't load again by itself.
onhashchange = () => location.reload();
repaint();
show(
  el(
    "pre",
    "note",
    "Type an expression or a definition, or pick an example. The first visit downloads the compiler, about 50 MB.",
  ),
);
await open();
if (self.crossOriginIsolated) start();
else {
  phase = "failed";
  state.textContent = "This browser is too old to run the compiler, or something is blocking shared memory";
}
