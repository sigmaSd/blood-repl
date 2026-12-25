// What the page knows about Blood's text: colours, and whether an input is finished. The compiler knows better,
// but it is busy while a program runs, and this has to answer at every key. The terminal's version of the same
// is ../../src/source.blood. Pure, so tests/text.test.ts runs it without a browser.

/** The CSS class of a token: comment, string, number, keyword, type, or plain. */
export type Tone = "c" | "s" | "n" | "k" | "t" | "";

const WORDS = new Set(
  (
    "fn let struct enum trait impl service layer match if else while for in loop return fail fails needs provide " +
    "test assert requires ensures try catch move mut view pub priv const true false is race all fork scope " +
    "shareable linear defer break continue namespace type bundle from extern"
  ).split(" "),
);
const TOKEN =
  /(\/\/[^\n]*)|("""[\s\S]*?(?:"""|$)|"(?:\\.|[^"\\\n])*"?)|\b(\d[\w.]*)|([A-Za-z_]\w*)|([^\w"/]+|\/)/g;

/** `src` cut into tokens, each with its tone; joined, they are `src` again. */
export function tokens(src: string): [text: string, tone: Tone][] {
  return [...src.matchAll(TOKEN)].map(([text, comment, string, number, word]) => {
    if (comment) return [text, "c"];
    if (string) return [text, "s"];
    if (number) return [text, "n"];
    if (word && WORDS.has(word)) return [text, "k"];
    return [text, word && /^[A-Z]/.test(word) ? "t" : ""];
  });
}

/** Whether brackets or a `"""` are still open, or an attribute waits for its item: Enter then adds a line. */
export function unfinished(src: string): boolean {
  let depth = 0;
  for (const [text, tone] of tokens(src)) {
    if (tone === "s" && text.startsWith('"""') && (text.length < 6 || !text.endsWith('"""'))) return true;
    if (tone !== "") continue;
    for (const c of text) depth += "([{".includes(c) ? 1 : ")]}".includes(c) ? -1 : 0;
  }
  const last = (src.trimEnd().split("\n").at(-1) ?? "").trim();
  return depth > 0 || last.startsWith("///") || /^@[\w.]+(\(.*\))?$/.test(last);
}

/** `text` as Blood would write it. */
export function quoted(text: string): string {
  const inner = text.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\t/g, "\\t");
  return `"${inner}"`;
}

/** What Tab adds after `word`: as much as every name starting with it agrees on. */
export function completion(word: string, names: string[]): string {
  const [first, ...others] = names.filter((n) => n.startsWith(word) && n !== word);
  let same = first ?? word;
  for (const n of others) while (!n.startsWith(same)) same = same.slice(0, -1);
  return same.slice(word.length);
}
