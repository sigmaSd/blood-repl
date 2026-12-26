#!/usr/bin/env bash
# Builds the browser version into ui/dist/: Blood's compiler and this REPL as WebAssembly.
# usage: build.sh [FOLDER]   FOLDER holds Blood's source, cloned there when missing. Needs about 9 GB of memory.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
src=${1:-$here/blood-src}
[ -d "$src" ] || git clone --depth 1 --branch v0.0.23 https://github.com/anomalyco/blood "$src"
cd "$src"
git apply --check "$here/blood.patch" 2>/dev/null && git apply "$here/blood.patch"

mkdir -p compiler/web repl replweb
cp "$here/compiler.blood" compiler/web/web.blood
cp "$here/engine.blood" compiler/web/
cp "$here"/../src/{source,session,command,menu,eval,engine}.blood "$here/serve/browser.blood" repl/
cp "$here/serve/core.package.blood" repl/package.blood
cp "$here/serve/serve.blood" "$here/serve/package.blood" replweb/
[ -n "${SKIP_BLOOD:-}" ] || blood build replweb.serve --emit cdylib --target wasm32-unknown-unknown -o "$here/repl.wasm"

python3 - "$here" "$src/std" <<'PY'
import gzip, hashlib, json, pathlib, subprocess, sys
here, std = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
data = here / "ui/public/data"
data.mkdir(parents=True, exist_ok=True)
for old in data.iterdir(): old.unlink()
def leb(n):
    out = bytearray()
    while n > 127: out.append(n & 127 | 128); n >>= 7
    return bytes(out + bytes([n]))
def unleb(b, i):
    n = shift = 0
    while True:
        n |= (b[i] & 127) << shift; shift += 7; i += 1
        if b[i - 1] < 128: return n, i
def with_stack_pointer(b):
    """Exports the stack pointer: Blood fixes a 1 MB stack, too small for its own compiler, and src/compiler.ts moves it."""
    i = 8
    while i < len(b):
        size, at = unleb(b, i + 1)
        if b[i] == 7:
            count, first = unleb(b, at)
            name = b"__stack_pointer"
            body = leb(count + 1) + b[first:at + size] + leb(len(name)) + name + b"\x03\x00"
            return b[:i + 1] + leb(len(body)) + body + b[at + size:]
        i = at + size
    raise SystemExit("no export section")
# All of it, so that `check` answers as the real command does, down to the names it suggests.
files = [
    (str(f.relative_to(std)), f)
    for f in sorted(std.rglob("*.blood"))
    if f.name != "package.blood" and not f.name.endswith("_tests.blood")
]
# Blood's terminal UI and what it needs, for screen.blood. In here they are part of `std`, so programs can use them
# without declaring packages.
for package in "ansi", "fuzzy", "ui/doc", "ui/tokens", "terminal", "tui":
    for file in sorted((std.parent / "pkg" / package).rglob("*.blood")):
        if file.name != "package.blood" and not file.name.endswith("_tests.blood"):
            files.append((str(file.relative_to(std.parent / "pkg")), file))
files.append(("screen/screen.blood", here / "screen.blood"))
library = "\x02".join(f"{n}\x01{file.read_text()}" for n, file in files).encode()
# Programs to check now, so that a visitor's first ones are quick. Each new kind of code adds to the download.
tries = (here / "tries.txt").read_text().split("\n---\n")
tries += (here / "ui/life.txt").read_text().split("\n---\n")  # the example app, which also prepares `tui`
library += "".join(f"\x02\x01{t}" for t in tries).encode()
wasm = with_stack_pointer((here / "repl.wasm").read_bytes())
scratch = std.parent / ".blood"
scratch.mkdir(exist_ok=True)
module, text, ready = scratch / "repl.wasm", scratch / "library.txt", scratch / "library.bin"
module.write_bytes(wasm)
text.write_bytes(library)
subprocess.run(["node", here / "tools/pack.ts", module, text, ready], check=True)
PART = 10_000_000  # Cloudflare refuses files over 25 MiB, and its cache never kept those of 17 MB and more
manifest = {}
for name, raw in ("wasm", wasm), ("std", ready.read_bytes()):
    packed = gzip.compress(raw, 9, mtime=0)
    digest = hashlib.sha256(raw).hexdigest()[:12]
    parts = [packed[at:at + PART] for at in range(0, len(packed), PART)]
    files = [f"{name}.{digest}.{i}.bin" for i in range(len(parts))]
    for file, part in zip(files, parts): (data / file).write_bytes(part)
    manifest[name] = {"files": files, "size": len(packed)}
    print(f"{name}: {len(raw) / 1e6:.1f} MB, {len(packed) / 1e6:.1f} MB compressed, {len(files)} file(s)")
(data / "manifest.json").write_text(json.dumps(manifest))
PY

cd "$here"
vp install
vp build
