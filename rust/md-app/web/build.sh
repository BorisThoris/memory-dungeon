#!/bin/bash
# Builds the web game into rust/md-app/web: pkg/ (wasm-bindgen --target web) and assets/ (the card atlas, the
# cards' marks, the rooms, the UI art and the fonts, baked from the repo's own, and the language catalogs). Serve this folder with any static server, e.g. `python3 -m http.server -d rust/md-app/web`.
# Env: JOBS (cargo -j, default 2), PROFILE (wasm | release, default wasm), CARGO_TARGET_DIR (default rust/target/render), ASSETS_ONLY (bake assets/ and stop).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
rust=$(cd "$here/../.." && pwd)
repo=$(cd "$rust/.." && pwd)
export CARGO_TARGET_DIR=${CARGO_TARGET_DIR:-$rust/target/render}
profile=${PROFILE:-wasm}
cd "$rust"
mkdir -p "$here/assets/locales"
if [ ! -f "$here/assets/cards-atlas.png" ]; then
  nice cargo run -q --release -j "${JOBS:-2}" -p md-render --features bake --bin bake-atlas -- "$repo" "$here/assets/cards-atlas.png"
fi
if [ ! -f "$here/assets/rooms.pack" ]; then
  nice cargo run -q --release -j "${JOBS:-2}" -p md-render --features bake --bin bake-rooms -- "$repo" "$here/assets/rooms.pack"
fi
# What the cards wear: the game's own painters, recorded, then baked with the elements' backs.
if [ -n "${BAKE:-}" ] || [ ! -f "$here/assets/card-marks.pack" ]; then
  (cd "$repo" && node_modules/.bin/tsx rust/md-render/bake-marks.mts rust/target/card-marks)
  nice cargo run -q --release -j "${JOBS:-2}" -p md-render --features bake --bin bake-cards -- "$repo" "$rust/target/card-marks" "$here/assets/card-marks.pack"
fi
# The menus' art, the dock's icons and the fonts. Remove the file (or set BAKE=1) after changing art.rs or bake-ui.rs.
if [ -n "${BAKE:-}" ] || [ ! -f "$here/assets/ui-fonts.bin" ]; then
  (cd "$repo" && node_modules/.bin/tsx rust/md-ui/bake-glyphs.mts rust/target/ui-glyphs)
  nice cargo run -q --release -j "${JOBS:-2}" -p md-ui --features bake --bin bake-ui -- "$repo" "$rust/target/ui-glyphs" "$here/assets"
fi
"$here/copy-sounds.sh" "$here/assets/audio"
cp "$repo"/src/locales/*.json "$here/assets/locales/"
cp "$rust/md-ui/fonts/noto-sans-sc.otf" "$here/assets/"
[ -z "${ASSETS_ONLY:-}" ] || exit 0
nice cargo rustc -q --profile "$profile" -j "${JOBS:-2}" -p md-app --lib --crate-type cdylib --target wasm32-unknown-unknown
wasm-bindgen --target web --no-typescript --out-dir "$here/pkg" "$CARGO_TARGET_DIR/wasm32-unknown-unknown/$profile/md_app.wasm"
ls -l "$here/pkg/md_app_bg.wasm"
echo "gzip -9: $(gzip -9c "$here/pkg/md_app_bg.wasm" | wc -c) B wasm, $(gzip -9c "$here/pkg/md_app.js" | wc -c) B js"
