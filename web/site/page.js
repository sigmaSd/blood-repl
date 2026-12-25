// The page: a transcript, an input, and a worker that holds the compiler.
const $ = (id) => document.getElementById(id)
const log = $('log'), input = $('input'), paint = $('paint'), state = $('state')

const TRIES = {
  'A contract': 'fn half(x: u64) -> u64\n    requires x % 2 == 0\n{ x / 2 }\n---\nhalf(42)\n---\nhalf(7)',
  'JSON': '@derive(std.Json, Show) struct User { name: str, age: u64 = 18 }\n---\nstd.json.decode<User>("{\\"name\\": \\"Ada\\"}")?',
  'A race': 'race { { std.tasks.sleep(std.time.seconds(300))?; "slow" }, { std.tasks.sleep(std.time.millis(5))?; "fast" } }',
  'Pattern matching': 'enum Shape { Circle(f64), Square(f64) }\n---\nfn area(s: Shape) -> f64 {\n    match s { .Circle(r) => 3.14159 * r * r, .Square(a) => a * a }\n}\n---\narea(.Circle(2.0))',
  'A service': 'service Greeter { fn hello(name: str) -> str; }\n---\nlayer Loud: Greeter { fn hello(name: str) -> str { "HELLO ${name}!" } }\n---\nfn greet() -> str needs { Greeter } { Greeter.hello("world") }\n---\nprovide { Loud } { greet() }',
  'A test': 'test "sums" { assert 1u64 + 1 == 2 }\n---\ntest "wrong" { assert 1u64 + 1 == 3 }',
  'Commands': ':help',
}

// ---- drawing ----

const WORDS = new Set('fn let struct enum trait impl service layer match if else while for in loop return fail fails needs provide test assert requires ensures try catch move mut view pub priv const true false is race all fork scope shareable linear defer break continue namespace type bundle from extern'.split(' '))
const TOKEN = /(\/\/[^\n]*)|("""[\s\S]*?(?:"""|$)|"(?:\\.|[^"\\\n])*"?)|\b(\d[\w.]*)|([A-Za-z_]\w*)|([^\w"/]+|\/)/g

function coloured(text) {
  const out = document.createDocumentFragment()
  for (const [t, comment, string, number, word] of text.matchAll(TOKEN)) {
    const c = comment ? 'c' : string ? 's' : number ? 'n' : word && WORDS.has(word) ? 'k' : word && /^[A-Z]/.test(word) ? 't' : ''
    out.append(c ? el('span', c, t) : t)
  }
  return out
}

function el(tag, name, ...parts) {
  const e = document.createElement(tag)
  if (name) e.className = name
  e.append(...parts)
  return e
}

function show(node) {
  const near = log.scrollHeight - log.scrollTop - log.clientHeight < 120
  log.append(node)
  if (near) log.scrollTop = log.scrollHeight
}

const quoted = (s) => '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\t/g, '\\t') + '"'

function answer(r) {
  if (r.printed) show(el('pre', '', r.printed.replace(/\n$/, '')))
  if (r.kind === 'value') {
    const text = r.type_name === 'str' ? quoted(r.text) : r.text
    show(el('pre', '', coloured(text), el('span', 'of', (text ? ' ' : '') + ': ' + r.type_name)))
  } else if (r.kind === 'type' || r.kind === 'code') show(el('pre', '', coloured(r.text)))
  else if (r.kind === 'defined' || r.kind === 'says') show(el('pre', 'note', r.text))
  else if (r.kind === 'pass') show(el('pre', 'good', el('b', '', 'pass'), ' ' + r.text))
  else if (r.kind === 'error' || r.kind === 'failed') show(el('pre', 'bad caret', el('b', '', r.kind), ' ' + r.text))
}

// ---- the worker ----

const SIZE = 1 << 20
let shared, flag, worker, failed = false, ready = false, busy = '', names = [], since = 0
const queue = []
let starting = 'Starting', began = performance.now()

// A slow phone can take a while here, so show that it's still going.
setInterval(() => {
  const s = Math.round((performance.now() - (ready ? since : began)) / 1000)
  if (!ready && s > 4 && !failed) state.textContent = `${starting}, ${s} s`
  else if (busy && s > 1) state.textContent = `Running, ${s} s`
}, 1000)

function start() {
  ready = false
  began = performance.now()
  shared = new SharedArrayBuffer(8 + SIZE)
  flag = new Int32Array(shared, 0, 2)
  worker = new Worker('worker.js', { type: 'module' })
  worker.onmessage = ({ data }) => {
    if (data.progress) state.textContent = starting = data.progress
    if (data.ready) { ready = true; next() }
    if (data.reply) { const r = JSON.parse(data.reply); names = r.names; answer(r); busy = ''; next(performance.now() - since) }
    if (data.broken) broken(data.broken)
  }
  worker.onerror = (e) => broken(e.message)
  worker.postMessage(shared)
}

function broken(why) {
  worker.terminate()
  const during = busy
  busy = ''
  if (!ready) { failed = true; state.textContent = "The compiler couldn't start"; show(el('pre', 'bad', el('b', '', 'error'), ' ' + why)); return }
  show(el('pre', 'bad', el('b', '', 'error'), ` the compiler crashed${during ? ' on that input' : ''}, so it is starting again with an empty session`))
  console.error(why)
  start()
}

function next(took) {
  if (!ready || busy) return
  if (!queue.length) { state.textContent = took === undefined ? 'Ready' : `Ready, that took ${took < 1000 ? Math.round(took) + ' ms' : (took / 1000).toFixed(1) + ' s'}`; return }
  busy = queue.shift()
  show(el('div', 'in', el('pre', '', coloured(busy))))
  const bytes = new TextEncoder().encode(busy)
  if (bytes.length > SIZE) { busy = ''; answer({ kind: 'error', text: 'that input is too long' }); return next() }
  state.textContent = 'Running'
  since = performance.now()
  new Uint8Array(shared, 8).set(bytes)
  Atomics.store(flag, 0, bytes.length)
  Atomics.notify(flag, 0)
}

// ---- typing ----

const past = JSON.parse(localStorage.getItem('past') ?? '[]')
let at = past.length, draft = ''

/** Whether brackets are still open, or an attribute waits for its item. */
function unfinished(src) {
  let depth = 0
  for (const [t, comment, string] of src.matchAll(TOKEN)) {
    if (string?.startsWith('"""') && (string.length < 6 || !string.endsWith('"""'))) return true
    if (comment || string) continue
    for (const c of t) depth += '([{'.includes(c) ? 1 : ')]}'.includes(c) ? -1 : 0
  }
  const last = src.trimEnd().split('\n').at(-1).trim()
  return depth > 0 || last.startsWith('///') || /^@[\w.]+(\(.*\))?$/.test(last)
}

function fill(text) { input.value = text; input.setSelectionRange(text.length, text.length); repaint() }
function repaint() { paint.replaceChildren(coloured(input.value), '\u200b') }

function submit(text) {
  text = text.trim()
  if (!text) return
  if (past.at(-1) !== text) past.push(text)
  localStorage.setItem('past', JSON.stringify(past.slice(-200)))
  at = past.length
  queue.push(text)
  log.scrollTop = log.scrollHeight
  next()
}

const COMMANDS = [':help', ':type ', ':test', ':list', ':undo', ':redo', ':reset']
const COMMON = ['assert', 'match', 'provide', 'return', 'service', 'struct', 'std.sys.Stdio.write_out(', 'std.sys.write_text(', 'std.sys.Fs.read_text(', 'std.tasks.sleep(', 'std.tasks.par_map(', 'std.time.millis(', 'std.json.encode(', 'std.json.decode<']

function complete() {
  const end = input.selectionStart, word = input.value.slice(0, end).match(/[:\w.]+$/)?.[0]
  if (!word) return false
  const found = [...(word === input.value.slice(0, end) ? COMMANDS : []), ...names, ...COMMON].filter((n) => n.startsWith(word) && n !== word)
  if (!found.length) return false
  let same = found[0]
  for (const n of found) while (!n.startsWith(same)) same = same.slice(0, -1)
  input.setRangeText(same.slice(word.length), end, input.selectionEnd, 'end')
  repaint()
  return true
}

input.oninput = repaint
input.onkeydown = (e) => {
  if (e.isComposing) return
  if (e.key === 'Enter' && !e.shiftKey && !unfinished(input.value)) { e.preventDefault(); submit(input.value); fill('') }
  else if (e.key === 'Tab' && !e.shiftKey && complete()) e.preventDefault()
  else if (e.key === 'ArrowUp' && !input.value.slice(0, input.selectionStart).includes('\n') && at > 0) {
    e.preventDefault()
    if (at === past.length) draft = input.value
    fill(past[--at])
  } else if (e.key === 'ArrowDown' && !input.value.slice(input.selectionEnd).includes('\n') && at < past.length) {
    e.preventDefault()
    at++
    fill(at === past.length ? draft : past[at])
  }
}
$('form').onsubmit = (e) => { e.preventDefault(); submit(input.value); fill(''); input.focus() }
log.onclick = () => { if (getSelection().isCollapsed) input.focus() }
for (const [name, text] of Object.entries(TRIES)) {
  const b = el('button', '', name)
  b.type = 'button'
  b.onclick = () => { for (const part of text.split('\n---\n')) { queue.push(part) } log.scrollTop = log.scrollHeight; next() }
  $('tries').append(b)
}

repaint()
show(el('pre', 'note', 'Type an expression or a definition, or pick an example. The first visit downloads the compiler, about 40 MB.'))
if (self.crossOriginIsolated) start()
else failed = true, state.textContent = 'This browser is too old to run the compiler, or something is blocking shared memory'
