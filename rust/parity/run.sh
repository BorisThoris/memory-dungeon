#!/bin/bash
# The parity harness in one command (docs/rust-rewrite/PLAN.md, section 4):
#   1. record the corpus from the TS rules (soak players x seeds, and every test-hall walk),
#   2. build md-parity and replay the corpus through md-core,
#   3. check the harness goes red when one rule constant is broken on purpose.
# Options: --report (write docs/rust-rewrite/STATUS.md), --no-record (reuse the corpus), --no-red.
# Env: SEEDS (default 1-4), PLAYERS (careful,average,sloppy), FLOORS (30), JOBS (cargo -j, default 4).
set -euo pipefail
cd "$(dirname "$0")/.."
REPO=$(git rev-parse --show-toplevel)
CORPUS=target/parity-corpus
RECORD=1; RED=1; REPORT=()
for arg in "$@"; do
  case "$arg" in
    --report) REPORT=(--report "$REPO/docs/rust-rewrite/STATUS.md") ;;
    --no-record) RECORD=0 ;;
    --no-red) RED=0 ;;
    *) echo "unknown option $arg" >&2; exit 2 ;;
  esac
done
if [ "$RECORD" = 1 ]; then
  rm -rf "$CORPUS"
  (cd "$REPO" && node_modules/.bin/tsx rust/parity/record.ts "rust/$CORPUS" --seeds="${SEEDS:-1-4}" \
    --players="${PLAYERS:-careful,average,sloppy}" --floors="${FLOORS:-30}" --hall)
fi
cargo build --release -q -j "${JOBS:-4}" -p md-parity
./target/release/md-parity "$CORPUS" "${REPORT[@]}" --json target/parity.json > target/parity.md
cat target/parity.json; echo
if [ "$RED" = 1 ]; then
  # A harness that cannot fail proves nothing: break one constant (the miss-decision hold, 2400 ms) and expect differences.
  CARGO_TARGET_DIR=target/red cargo build --release -q -j "${JOBS:-4}" -p md-parity --features md-core/break-parity
  target/red/release/md-parity "$CORPUS" --json target/parity-red.json > /dev/null
  node -e "const r=require('./target/parity-red.json'), g=require('./target/parity.json'); if (r.differed <= g.differed) { console.error('harness did not go red:', r); process.exit(1); } console.log('red check: broken constant ->', r.differed - g.differed, 'more actions differ')"
fi
