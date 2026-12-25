# Blood REPL

A REPL for the [Blood](https://github.com/anomalyco/blood) language, written in Blood. It runs in a terminal, or in a
browser with Blood's own compiler as WebAssembly.

[![The browser version, click to try it](web/ui/public/shots/web.png)](https://blood-repl.sigmasd.workers.dev)

**Try it:** https://blood-repl.sigmasd.workers.dev (the first visit downloads 40 MB)

![The terminal version](web/ui/public/shots/terminal.png)

## Features

- Expressions with their types, definitions you can replace, tests, and undo
- Errors that point into what you typed
- Highlighting, multi-line input, Tab completion and history
- In the terminal: property tests, Blood's packages (`:add regex`), `:save`, `:load`, and WebAssembly export (`:wasm`)
- In the browser: share a session as a link, or copy it as Markdown; nothing you type leaves the page

## Build

Both need Blood 0.0.22. The browser version also needs Node 24 and [Vite+](https://viteplus.dev). The terminal version:

```sh
blood build repl.main -o blood-repl
```

The browser version compiles Blood's compiler, which takes a few minutes and about 9 GB of memory:

```sh
web/build.sh
cd web && vp run deploy
```

## License

[MIT](LICENSE). The browser version contains Blood, which is [MIT licensed](web/ui/public/license.txt) by Anomaly.
