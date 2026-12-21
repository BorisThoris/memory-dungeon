#!/bin/bash
# md-audio's checks in one command (docs/rust-rewrite/PLAN.md, section 2.5):
#   1. record the day's music corpus from the TS composer (read-only import of src/shared),
#   2. run md-audio's tests: the composer's parity on that corpus, the music-bus rules, the mixer on kira's mock
#      backend (no audio device is opened),
#   3. check the parity test goes red when one composer constant is broken by one ulp.
# Options: --no-record (reuse the corpus), --no-red. Env: KEYS (40), DAYS (25), JOBS (cargo -j, default 2).
set -euo pipefail
cd "$(dirname "$0")/.."
REPO=$(git rev-parse --show-toplevel)
CORPUS=target/audio/parity/daily-music.jsonl.gz
RECORD=1; RED=1
for arg in "$@"; do
  case "$arg" in
    --no-record) RECORD=0 ;;
    --no-red) RED=0 ;;
    *) echo "unknown option $arg" >&2; exit 2 ;;
  esac
done
export CARGO_TARGET_DIR="$PWD/target/audio"
if [ "$RECORD" = 1 ]; then
  (cd "$REPO" && node_modules/.bin/tsx rust/parity/record-daily-music.ts "rust/$CORPUS" --keys="${KEYS:-40}" --days="${DAYS:-25}")
fi
nice cargo test -q -j "${JOBS:-2}" -p md-audio -- --nocapture 2>&1 | grep -E "daily music parity|test result|panicked|FAILED" 
if [ "$RED" = 1 ]; then
  if nice cargo test -q -j "${JOBS:-2}" -p md-audio --features break-parity --test composer_parity > target/audio/parity-red.log 2>&1; then
    echo "red check: the parity test did not fail with a broken constant" >&2; exit 1
  fi
  grep -m1 "pieces differ" target/audio/parity-red.log | sed 's/^/red check: /'
fi
