#!/usr/bin/env bash
# The packaged smoke test's launcher (SR-D2; `yarn qa:steam-smoke`), for the WSL VM only. The owner's
# rule (2026-12-06): tests run on the VM, never on the Windows desktop, and play no sound. This builds
# the Linux electron-builder `dir` target and starts scripts/qa-steam-smoke.mjs under gpuq and xvfb-run,
# with DISPLAY, WAYLAND_DISPLAY and PULSE_SERVER unset (the app also gets --mute-audio).
#   bash scripts/qa-steam-smoke.sh [out dir]        SMOKE_NO_BUILD=1 to test the last build again
# MEMORY_DUNGEON_SMOKE_CHROMIUM_FLAGS overrides the GPU flags (empty: Chromium's own choice).
set -euo pipefail
if [ "$(uname -s)" != Linux ]; then
  echo "BLOCKED: the packaged smoke test runs in the WSL VM only (wsl.exe -d Ubuntu-24.04 ...)" >&2
  exit 2
fi
cd "$(dirname "$0")/.."
OUT=${1:-/mnt/d/agent-work/memory-dungeon/$(date +%F)-steam-smoke}
unset DISPLAY WAYLAND_DISPLAY PULSE_SERVER STEAM_APP_ID
if [ "${SMOKE_NO_BUILD:-}" != 1 ]; then
  yarn build
  yarn electron-builder --dir --linux --x64 --publish never
fi
# The RTX 3090 through WSL's d3d12 Mesa driver (`gpu-chromium-flags` without its headless ozone: the
# window here is on Xvfb).
export MEMORY_DUNGEON_SMOKE_CHROMIUM_FLAGS="${MEMORY_DUNGEON_SMOKE_CHROMIUM_FLAGS---use-gl=angle --use-angle=gl-egl --ignore-gpu-blocklist --enable-gpu}"
export GALLIUM_DRIVER=d3d12
exec gpuq xvfb-run -a -s "-screen 0 1600x900x24" node scripts/qa-steam-smoke.mjs --out "$OUT"
