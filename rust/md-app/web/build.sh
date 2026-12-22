#!/bin/bash
# Builds the web game into rust/md-app/web: pkg/ (wasm-bindgen --target web), assets/cards-atlas.png (baked from
# the repo's card art) and assets/rooms.pack (the painted rooms' art). Serve this folder with any static server, e.g. `python3 -m http.server -d rust/md-app/web`.
# Env: JOBS (cargo -j, default 2), PROFILE (wasm | release, default wasm), CARGO_TARGET_DIR (default rust/target/render).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
rust=$(cd "$here/../.." && pwd)
repo=$(cd "$rust/.." && pwd)
export CARGO_TARGET_DIR=${CARGO_TARGET_DIR:-$rust/target/render}
profile=${PROFILE:-wasm}
cd "$rust"
mkdir -p "$here/assets"
if [ ! -f "$here/assets/cards-atlas.png" ]; then
  nice cargo run -q --release -j "${JOBS:-2}" -p md-render --features bake --bin bake-atlas -- "$repo" "$here/assets/cards-atlas.png"
fi
if [ ! -f "$here/assets/rooms.pack" ]; then
  nice cargo run -q --release -j "${JOBS:-2}" -p md-render --features bake --bin bake-rooms -- "$repo" "$here/assets/rooms.pack"
fi
nice cargo rustc -q --profile "$profile" -j "${JOBS:-2}" -p md-app --lib --crate-type cdylib --target wasm32-unknown-unknown
wasm-bindgen --target web --no-typescript --out-dir "$here/pkg" "$CARGO_TARGET_DIR/wasm32-unknown-unknown/$profile/md_app.wasm"
ls -l "$here/pkg/md_app_bg.wasm"
echo "gzip -9: $(gzip -9c "$here/pkg/md_app_bg.wasm" | wc -c) B wasm, $(gzip -9c "$here/pkg/md_app.js" | wc -c) B js"
