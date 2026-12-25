// Runs the built compiler once and saves what it learnt about the standard library.
// usage: node pack.mjs repl.wasm library.txt library.bin
import fs from 'node:fs'
const [wasm, library, out] = process.argv.slice(2)
const message = fs.readFileSync(library), text = new TextDecoder()
let exports
const page = {
  web_wait: () => message.length,
  web_take: (at) => new Uint8Array(exports.memory.buffer).set(message, at >>> 0),
  web_give(kind, at, len) {
    const bytes = new Uint8Array(exports.memory.buffer, at >>> 0, len)
    if (kind === 3) return fs.writeFileSync(out, bytes)
    const said = text.decode(bytes)
    if (kind === 1 || /"kind":"error"/.test(said)) throw new Error(said)
  },
}
const module = new WebAssembly.Module(fs.readFileSync(wasm)), imports = {}
for (const { module: m, name } of WebAssembly.Module.imports(module)) {
  (imports[m] ??= {})[name] = page[name] ?? (() => { throw new Error(`the compiler called ${name}`) })
}
exports = new WebAssembly.Instance(module, imports).exports
const STACK = 64 << 20
exports.__stack_pointer.value = ((exports.blood_alloc(STACK, 16) >>> 0) + STACK) & ~15
if (exports.blood_web_pack() !== 0) process.exit(1)
