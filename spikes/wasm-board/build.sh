#!/bin/bash
# Builds the spike: Rust -> wasm (wasm-bindgen, wasm-opt), then the host page with esbuild into dist/.
set -euo pipefail
cd "$(dirname "$0")"
REPO=$(git rev-parse --show-toplevel)
export CARGO_TARGET_DIR=${CARGO_TARGET_DIR:-/tmp/board-spike-target}
(cd rust && cargo build --release --target wasm32-unknown-unknown)
wasm-bindgen --target web --out-dir web/pkg "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/board_spike.wasm"
# wasm-opt is opt-in: Ubuntu 24.04's binaryen 108 shrinks the module 78 -> 45 KB but breaks wasm-bindgen 0.2.129's
# externref table ("failed to grow table"). A current binaryen does not; set WASM_OPT=1 with one on PATH.
if [ "${WASM_OPT:-0}" = 1 ]; then wasm-opt -O3 --all-features -o web/pkg/board_spike_bg.wasm web/pkg/board_spike_bg.wasm; fi
rm -rf dist && mkdir -p dist
"$REPO/node_modules/.bin/esbuild" web/main.ts --bundle --format=esm --splitting --minify --target=es2022 \
  --loader:.vert=text --loader:.frag=text --outdir=dist --log-level=warning
cp web/pkg/board_spike_bg.wasm dist/
printf '<!doctype html><meta charset="utf-8"><title>board spike</title><script type="module" src="main.js"></script>\n' > dist/index.html
ls -l dist web/pkg/*.wasm
