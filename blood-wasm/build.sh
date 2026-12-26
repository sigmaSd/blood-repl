#!/usr/bin/env bash
# Builds the package: the compiler, its files in data/, and dist/. usage: build.sh [FOLDER], see tools/blood.sh
set -euo pipefail
cd "$(dirname "$0")"
src=${1:-blood-src}
tools/blood.sh "$src"
node tools/pack.ts "$src"
vp run build
