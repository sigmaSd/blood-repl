// The panel beside the transcript, which plays what `screen.play` answered. It belongs to the app: pressing the
// screen pauses, and all else on it is the button that closes it.

import { film, type Film, type Row } from "../src/film.ts";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const panel = $("panel"),
  screen = $("screen");

let playing: Film | undefined;
let at = 0,
  timer = 0;
let lines: { on: HTMLElement; row?: Row }[] = [];

function paint({ text, ...look }: Row[number]): HTMLElement {
  const span = document.createElement("span");
  if (look.ink) span.style.color = look.ink;
  if (look.ground) span.style.background = look.ground;
  if (look.bold) span.style.fontWeight = "700";
  if (look.dim) span.style.opacity = "0.6";
  if (look.italic) span.style.fontStyle = "italic";
  span.style.textDecoration = [look.underline && "underline", look.strike && "line-through"]
    .filter(Boolean)
    .join(" ");
  if (look.wide) {
    // A fallback font rarely makes these exactly two columns wide, so each gets a box that is.
    for (const { segment } of new Intl.Segmenter("en").segment(text)) {
      const box = document.createElement("span");
      box.className = "wide";
      box.textContent = segment;
      span.append(box);
    }
  } else {
    // Block characters leave hairlines between them, so a stretch of full ones is a filled box.
    for (const part of text.split(/(█+)/)) {
      if (!part.startsWith("█")) span.append(part);
      else {
        const box = document.createElement("span");
        box.className = "full";
        box.textContent = part;
        span.append(box);
      }
    }
  }
  return span;
}

function draw() {
  for (const [y, row] of playing!.frames[at]!.entries()) {
    const line = lines[y]!;
    if (line.row === row) continue;
    line.row = row;
    line.on.replaceChildren(...row.map(paint));
  }
}

function tick() {
  at = (at + 1) % playing!.frames.length;
  draw();
}

function go(on: boolean) {
  clearInterval(timer);
  const several = !!playing && playing.frames.length > 1;
  if (on && several) timer = window.setInterval(tick, playing!.pace);
  else timer = 0;
  screen.classList.toggle("paused", several && !timer);
  screen.ariaLabel = !several ? "The app" : timer ? "The app, press to pause" : "The app, press to play";
}

/** Plays `shown` from its start; answers whether it could. */
export function play(shown: string): boolean {
  const next = film(shown);
  if (!next) return false;
  playing = next;
  at = 0;
  lines = Array.from({ length: next.rows }, () => ({ on: document.createElement("div") }));
  screen.replaceChildren(...lines.map((line) => line.on));
  screen.style.setProperty("--cols", String(next.cols));
  screen.style.setProperty("--rows", String(next.rows));
  panel.hidden = false;
  draw();
  // Someone who asked for less motion starts it themself.
  go(!matchMedia("(prefers-reduced-motion: reduce)").matches);
  return true;
}

export function close() {
  playing = undefined;
  go(false);
  panel.hidden = true;
}

screen.onclick = () => go(!timer);
screen.onkeydown = (e) => {
  if (e.key !== " " && e.key !== "Enter") return;
  e.preventDefault(); // a space would scroll
  go(!timer);
};
$("close").onclick = close;
