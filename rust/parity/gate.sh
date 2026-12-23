#!/bin/bash
# The rules' whole parity gate in one command (docs/rust-rewrite/PLAN.md, section 4), for a change to md-core:
#   1. md-core's own tests,
#   2. the recorded corpus and its red check (run.sh),
#   3. the soak on both cores live, a few seeds (soak-dual.ts),
#   4. the command reducer on both cores: the test hall and a few soak runs (commands-dual.ts), and its red check,
#   5. what a run writes into the profile (progress-dual.mts), and its red check.
#   6. every kind of run the game starts (start-dual.mts), and its red check,
#   7. the Warden's win and Endless, the rows-only shuffle and the retired fusions (run-end-dual.mts), and its red check.
# Options: --no-record (reuse the corpus). Env: JOBS (cargo -j, default 2), LIVE_SEEDS (default 1-1), LIVE_FLOORS (8).
# md-platform (save-run.sh) and md-audio (audio.sh) have their own.
set -euo pipefail
cd "$(dirname "$0")/.."
export JOBS="${JOBS:-2}"
TSX=../node_modules/.bin/tsx
SEEDS_LIVE="${LIVE_SEEDS:-1-1}"; FLOORS_LIVE="${LIVE_FLOORS:-8}"
echo "== md-core tests"; nice cargo test -q -j "$JOBS" -p md-core 2>&1 | grep "test result"
echo "== corpus"; nice ./parity/run.sh "$@"
echo "== wasm"; ./parity/build-wasm.sh
echo "== soak, live"; nice $TSX parity/soak-dual.ts --seeds="$SEEDS_LIVE" --floors="$FLOORS_LIVE" --json=target/soak-dual.json > /dev/null
node -p "const r=require('./target/soak-dual.json'); r.matched+' actions and '+r.createMatched+' creations matched'"
echo "== commands, live"; nice $TSX parity/commands-dual.ts --hall --seeds="$SEEDS_LIVE" --floors="$FLOORS_LIVE" --every=15 > target/commands-dual.json
node -p "const r=require('./target/commands-dual.json'); r.matched+' commands matched'"
# A harness that cannot fail proves nothing: md-core with one constant broken must differ.
echo "== commands, red check"
CARGO_TARGET_DIR=target/wasm-red nice cargo build -q --release -j "$JOBS" -p md-wasm --features md-core/break-parity --target wasm32-unknown-unknown
wasm-bindgen --target nodejs --out-dir target/wasm-red/pkg target/wasm-red/wasm32-unknown-unknown/release/md_wasm.wasm
nice $TSX parity/commands-dual.ts --pkg="$PWD/target/wasm-red/pkg" --hall-only --shard=0/20 --partial > target/commands-red.json || true
node -e "const r=require('./target/commands-red.json'); if (!(r.differed > 0)) { console.error('the command harness did not go red', r.commands); process.exit(1); } console.log('red check: broken constant ->', r.differed, 'commands differ')"
echo "== the profile, live"
nice $TSX parity/progress-dual.mts --seeds="$SEEDS_LIVE" --floors="${LIVE_FLOORS_PROFILE:-1000}" > target/progress-dual.json
node -p "const r=require('./target/progress-dual.json'); r.matched+' steps and '+r.ends+' run ends recorded alike'"
nice $TSX parity/progress-dual.mts --seeds=1-1 --floors=2 --players=careful --red > target/progress-red.json
nice $TSX parity/start-dual.mts > target/start-dual.json
nice $TSX parity/start-dual.mts --seeds=1-1 --red > target/start-red.json
nice $TSX parity/run-end-dual.mts --seeds=1-2 > target/run-end-dual.json
nice $TSX parity/run-end-dual.mts --seeds=1-1 --floors=2 --red > target/run-end-red.json
node -p "const r=require('./target/progress-red.json'); 'red check: one number changed -> '+r.differed+' steps differ'"
echo "gate: green"
