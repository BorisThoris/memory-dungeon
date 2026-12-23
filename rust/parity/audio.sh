#!/bin/bash
# md-audio's checks in one command (docs/rust-rewrite/PLAN.md, section 2.5):
#   1. record from the TypeScript game, imported read-only: the day's music notes (Node), what every
#      sound effect decides to play, which music each screen calls for, and the sound of the music and the effects,
#      rendered in headless Chrome on OfflineAudioContext (muted; no audio device is opened),
#   2. run md-audio's tests: note, byte and decision parity, the renders compared with Chrome's within stated tolerances
#      (tests/support/mod.rs), the music-bus rules, the mixer on kira's mock backend,
#   3. break the port on purpose, one way at a time, and check that the test that should notice does.
# Options: --no-record (reuse the corpus), --no-red. Env: KEYS (40), DAYS (25), JOBS (cargo -j, default 2),
# SALTS (comma-separated "<install key>|<date>" whose pieces are rendered; two by default),
# MD_AUDIO_RENDERS (an absolute folder for Chrome's renders; rust/target/audio/render by default).
set -euo pipefail
cd "$(dirname "$0")/.."
REPO=$(git rev-parse --show-toplevel)
CORPUS=target/audio/parity/daily-music.jsonl.gz
# Absolute, for the tests. Over 600 MB: delete it when done, a run without --no-record makes it again.
export MD_AUDIO_RENDERS="${MD_AUDIO_RENDERS:-$PWD/target/audio/render}"
RECORD=1; RED=1
for arg in "$@"; do
  case "$arg" in
    --no-record) RECORD=0 ;;
    --no-red) RED=0 ;;
    *) echo "unknown option $arg" >&2; exit 2 ;;
  esac
done
export CARGO_TARGET_DIR="$PWD/target/audio"
LOGS=target/audio/logs
mkdir -p "$LOGS"
if [ "$RECORD" = 1 ]; then
  (cd "$REPO" && node_modules/.bin/tsx rust/parity/record-daily-music.ts "rust/$CORPUS" --keys="${KEYS:-40}" --days="${DAYS:-25}")
  (cd "$REPO" && nice node_modules/.bin/tsx rust/parity/render-audio.mts "$MD_AUDIO_RENDERS" ${SALTS:+"--salts=$SALTS"})
fi
if ! nice cargo test -q -j "${JOBS:-2}" -p md-audio --no-fail-fast -- --nocapture > "$LOGS/tests.log" 2>&1; then
  tail -60 "$LOGS/tests.log" >&2; exit 1
fi
grep -hoE "(daily music parity:|finish parity:|cue parity:|music states:|bed parity:|recording lengths:|node|render|cue|cue renders[a-z ]*:) .*|test result.*" "$LOGS/tests.log"

# red <feature> <test file> <test> <what its failure says>: with the port broken, that one test must fail, saying so.
red() {
  if nice cargo test -q -j "${JOBS:-2}" -p md-audio --features "$1" --test "$2" "$3" > "$LOGS/red-$1.log" 2>&1; then
    echo "red check $1: $3 did not fail" >&2; exit 1
  fi
  if ! grep -qE "$4" "$LOGS/red-$1.log"; then
    echo "red check $1: $3 failed for another reason:" >&2; tail -20 "$LOGS/red-$1.log" >&2; exit 1
  fi
  echo "red check $1: $(grep -m1 -oE "$4.*" "$LOGS/red-$1.log")"
}
if [ "$RED" = 1 ]; then
  red break-parity composer_parity every_recorded_piece_has_the_same_notes "[0-9]+ of [0-9]+ pieces differ"
  red break-finish daily_render finishing_chromes_take_writes_the_same_bytes "(bytes|float samples) differ"
  red break-cues cue_parity every_cue_decides_what_the_typescript_decides "[0-9]+ of [0-9]+ calls differ"
  red break-layer adaptive_parity every_screen_and_run_calls_for_the_typescripts_music "(layer|volume) for .*"
  red break-synth cue_render every_cue_sounds_as_chromes_does "outside the tolerances"
  red break-synth daily_render every_render_sounds_as_chromes_does "outside the tolerances"
fi
