// Holds the compiler. `blood_web_serve` never returns: it blocks here for each input.
const say = (m) => postMessage(m)

onmessage = async ({ data: shared }) => {
  try { await run(shared) } catch (e) { say({ broken: String(e?.message ?? e) }) }
}

async function run(shared) {
  const flag = new Int32Array(shared, 0, 2), box = new Uint8Array(shared, 8)
  const { wasm, std } = await (await fetch('data/manifest.json')).json()
  const total = wasm.size + std.size
  let got = 0
  const load = async ({ files }) => {
    const parts = await Promise.all(files.map(async (name) => {
      const res = await fetch('data/' + name)
      if (!res.ok) throw new Error(`Couldn't download ${name}: ${res.status}`)
      return res.body
    }))
    const { readable, writable } = new TransformStream({
      transform(chunk, out) {
        got += chunk.length
        say({ progress: `Downloading the compiler, ${(got / 1e6).toFixed(1)} of ${(total / 1e6).toFixed(1)} MB` })
        out.enqueue(chunk)
      },
    })
    const joined = (async () => {
      for (const part of parts) await part.pipeTo(writable, { preventClose: true })
      await writable.close()
    })()
    const whole = new Response(readable.pipeThrough(new DecompressionStream('gzip')), { headers: { 'content-type': 'application/wasm' } })
    joined.catch(() => {})
    return { whole, joined }
  }
  const compiler = load(wasm).then(async ({ whole, joined }) => (await Promise.all([WebAssembly.compileStreaming(whole), joined]))[0])
  const library = load(std).then(async ({ whole, joined }) => (await Promise.all([whole.arrayBuffer(), joined]))[0])
  const [mod, lib] = await Promise.all([compiler, library])
  say({ progress: 'Starting the compiler' })

  let message = new Uint8Array(lib), exports
  const text = new TextDecoder()
  const N = (x) => Number(x) >>> 0
  const page = {
    web_wait() {
      if (!message) {
        Atomics.wait(flag, 0, 0)
        message = box.slice(0, Atomics.load(flag, 0))
        Atomics.store(flag, 0, 0)
      }
      return message.length
    },
    web_take(at, len) { new Uint8Array(exports.memory.buffer).set(message, N(at)); message = null },
    web_give(kind, at, len) {
      const said = text.decode(new Uint8Array(exports.memory.buffer, N(at), N(len)))
      say(kind === 0 ? { reply: said } : kind === 3 ? { ready: true } : { broken: said })
    },
  }
  const imports = {}
  for (const { module, name } of WebAssembly.Module.imports(mod)) {
    imports[module] ??= {}
    imports[module][name] = page[name] ?? (() => { throw new Error(`the compiler called ${name}, which a page doesn't have`) })
  }
  exports = (await WebAssembly.instantiate(mod, imports)).exports
  exports.__wasm_call_ctors?.()
  // Checking some programs recurses past the 1 MB stack that the module starts with.
  const STACK = 64 << 20, room = N(exports.blood_alloc(STACK, 16))
  if (!room) throw new Error('not enough memory')
  exports.__stack_pointer.value = (room + STACK) & ~15
  exports.blood_web_serve()
}
