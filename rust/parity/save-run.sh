#!/bin/bash
# The save parity harness in one command (docs/rust-rewrite/PLAN.md, section 2.6):
#   1. capture every save the TS tests hand the save boundary (vitest with save-capture.setup.ts),
#   2. record the corpus: those, the repo's save files and a generated set of damaged and old saves, through the TS,
#   3. build md-platform's save-parity and replay the corpus through it,
#   4. check the harness goes red when one constant is broken on purpose.
# Options: --no-capture (reuse the captured fixtures), --no-record (reuse the whole corpus), --no-red.
# Env: JOBS (cargo -j, default 2), VITEST_WORKERS (default 2).
set -euo pipefail
cd "$(dirname "$0")/.."
REPO=$(git rev-parse --show-toplevel)
CORPUS=target/save-corpus
CAPTURE=1; RECORD=1; RED=1
for arg in "$@"; do
  case "$arg" in
    --no-capture) CAPTURE=0 ;;
    --no-record) RECORD=0; CAPTURE=0 ;;
    --no-red) RED=0 ;;
    *) echo "unknown option $arg" >&2; exit 2 ;;
  esac
done
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-target/platform}"
mkdir -p "$CORPUS"
if [ "$CAPTURE" = 1 ]; then
  rm -rf "$CORPUS/captured"
  (cd "$REPO" && SAVE_CAPTURE_DIR="$REPO/rust/$CORPUS/captured" node_modules/.bin/vitest run \
    --config rust/parity/save-capture.vitest.config.mts --maxWorkers="${VITEST_WORKERS:-2}" > "$REPO/rust/$CORPUS.capture.log" 2>&1) \
    || { tail -30 "$CORPUS.capture.log"; exit 1; }
fi
if [ "$RECORD" = 1 ]; then
  (cd "$REPO" && TZ=UTC node_modules/.bin/tsx rust/parity/record-saves.ts "rust/$CORPUS")
fi
cargo build --release -q -j "${JOBS:-2}" -p md-platform --bin save-parity
"$CARGO_TARGET_DIR/release/save-parity" "$CORPUS" --json target/save-parity.json
if [ "$RED" = 1 ]; then
  # A harness that cannot fail proves nothing: break one constant (the encore ledger's 80-key cap) and expect differences.
  CARGO_TARGET_DIR="$CARGO_TARGET_DIR/red" cargo build --release -q -j "${JOBS:-2}" -p md-platform --bin save-parity --features break-parity
  if "$CARGO_TARGET_DIR/red/release/save-parity" "$CORPUS" > /dev/null; then
    echo "harness did not go red with a broken constant" >&2; exit 1
  fi
  echo "red check: the broken constant is caught"
fi
