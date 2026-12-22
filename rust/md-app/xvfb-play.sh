#!/bin/bash
# Runs the native game on a private Xvfb screen (no window on anyone's desktop) and captures the screen with
# ImageMagick's `import` at each `SHOT <name>` the test player prints.
# xvfb-play.sh <binary> <out dir> [game options...]   e.g. --autoplay=slice --require-gpu=3090 --backend=vulkan
# Run it as `gpuq gpu-vulkan xvfb-play.sh ...` so it holds a GPU slot and Vulkan reaches the RTX 3090 (Dozen).
set -uo pipefail
bin=$1; out=$2; shift 2
mkdir -p "$out"
unset WAYLAND_DISPLAY PULSE_SERVER
export XDG_RUNTIME_DIR=${XDG_RUNTIME_DIR:-/tmp}
xvfb-run -a -s '-screen 0 1280x800x24' bash -c '
  out=$1; bin=$2; shift 2
  "$bin" "$@" 2>&1 | while IFS= read -r line; do
    echo "$line"
    case $line in
      "SHOT "*) name=${line#SHOT }; sleep 0.6; import -window root "$out/native-$name.png" && echo "saved $out/native-$name.png" ;;
    esac
  done
  exit "${PIPESTATUS[0]}"
' _ "$out" "$bin" "$@"
