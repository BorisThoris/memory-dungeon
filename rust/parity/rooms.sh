#!/bin/bash
# The painted rooms' checks in one command (docs/rust-rewrite/PLAN.md, section 2.3):
#   1. record what the TS game draws for each room at fixed moments (read-only imports of src/),
#   2. run md-render's tests: AGENTS.md rules 2 to 4, and every recorded frame draw for draw,
#   3. check the parity test goes red when one of the port's numbers is off.
# Options: --no-record (reuse the corpus), --no-red. Env: JOBS (cargo -j, default 2).
set -euo pipefail
cd "$(dirname "$0")/.."
REPO=$(git rev-parse --show-toplevel)
export ROOMS_CORPUS="$PWD/target/rooms-corpus/frames.jsonl"
RECORD=1; RED=1
for arg in "$@"; do
  case "$arg" in
    --no-record) RECORD=0 ;;
    --no-red) RED=0 ;;
    *) echo "unknown option $arg" >&2; exit 2 ;;
  esac
done
export CARGO_TARGET_DIR=${CARGO_TARGET_DIR:-$PWD/target/rooms}
if [ "$RECORD" = 1 ]; then
  (cd "$REPO" && nice node_modules/.bin/vitest run --config rust/parity/rooms.vitest.config.mts)
fi
nice cargo test -j "${JOBS:-2}" -p md-render -- --include-ignored
if [ "$RED" = 1 ]; then
  if ROOMS_BREAK=1 nice cargo test -q -j "${JOBS:-2}" -p md-render --test room_parity -- --ignored > "$CARGO_TARGET_DIR/rooms-red.log" 2>&1; then
    echo "red check: the parity test did not fail with a depth that is off by a thousandth" >&2; exit 1
  fi
  grep -m1 "frames differ" "$CARGO_TARGET_DIR/rooms-red.log" | sed 's/^/red check: /'
fi
