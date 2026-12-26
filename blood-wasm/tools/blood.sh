#!/usr/bin/env bash
# Builds Blood's compiler as WebAssembly into compiler.wasm. usage: tools/blood.sh FOLDER
# FOLDER holds Blood's source, cloned there when missing. The `blood` in PATH has to be the same version. About 6 GB
# of memory.
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
version=$(node -p "require('$here/package.json').version")
src=$1
[ -d "$src" ] || git clone --quiet --depth 1 --branch "v$version" https://github.com/anomalyco/blood "$src"
src=$(cd "$src" && pwd)
cd "$src"
# Applied already, or it applies; otherwise Blood changed, and git says where.
git apply --reverse --check "$here/blood/blood.patch" 2>/dev/null || git apply "$here/blood/blood.patch"

rm -rf compiler/web repl replweb
mkdir -p compiler/web repl replweb
cp "$here"/blood/{compiler,engine}.blood compiler/web/
cp "$here"/../src/{source,session,command,menu,eval,engine}.blood "$here/blood/browser.blood" repl/
cp "$here/blood/core.package.blood" repl/package.blood
cp "$here"/blood/{serve,package}.blood replweb/
blood build replweb --emit cdylib --target wasm32-unknown-unknown -o "$here/compiler.wasm"
