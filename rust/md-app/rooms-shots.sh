#!/bin/bash
# Screenshots of the painted rooms, natively on a private Xvfb screen of the size asked for (no window on anyone's
# desktop), on the RTX 3090 through Mesa's d3d12 GL driver; the game refuses any other adapter.
# rooms-shots.sh <binary> <out dir> <width>x<height> --room=ember:0,ember:6 [--room-at=5000,9000] [other game options]
# Run it as `gpuq rooms-shots.sh ...` so it holds a GPU slot. Options: the head of md-app/src/rooms.rs.
set -uo pipefail
bin=$1; out=$2; size=$3; shift 3
mkdir -p "$out"
unset WAYLAND_DISPLAY PULSE_SERVER
export XDG_RUNTIME_DIR=${XDG_RUNTIME_DIR:-/tmp} GALLIUM_DRIVER=d3d12
xvfb-run -a -s "-screen 0 ${size}x24" bash -c '
  out=$1; bin=$2; size=$3; shift 3
  "$bin" --backend=gl --require-gpu=3090 --width="${size%x*}" --height="${size#*x}" "$@" 2>&1 | while IFS= read -r line; do
    echo "$line"
    case $line in
      "SHOT "*) name=${line#SHOT }; sleep 0.5; import -window root "$out/$name-$size.png" ;;
    esac
  done
  exit "${PIPESTATUS[0]}"
' _ "$out" "$bin" "$size" "$@"
