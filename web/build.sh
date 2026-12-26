#!/usr/bin/env bash
# Builds the browser version into ui/dist/. usage: build.sh [FOLDER], see ../blood-wasm/tools/blood.sh
# SKIP_BLOOD=1 uses the compiler that is built already.
set -euo pipefail
cd "$(dirname "$0")"
src=${1:-../blood-wasm/blood-src}
[ -n "${SKIP_BLOOD:-}" ] || ../blood-wasm/tools/blood.sh "$src"
node tools/data.ts "$src"
vp install
vp build
