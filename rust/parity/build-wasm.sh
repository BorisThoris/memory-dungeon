#!/bin/bash
# md-core for Node (Phase 2): builds md-wasm for wasm32 and writes its Node bindings to rust/target/wasm/pkg.
set -euo pipefail
cd "$(dirname "$0")/.."
CARGO_TARGET_DIR=target/wasm nice cargo build -q --release -j "${JOBS:-2}" -p md-wasm --target wasm32-unknown-unknown
wasm-bindgen --target nodejs --out-dir target/wasm/pkg target/wasm/wasm32-unknown-unknown/release/md_wasm.wasm
echo "md-wasm: $(wc -c < target/wasm/pkg/md_wasm_bg.wasm) bytes"
