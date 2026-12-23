#!/bin/bash
# copy-sounds.sh <folder>: copies the game's sounds into <folder>, for the web build and its test
# (tests/sound.rs checks that every file the game asks for is there).
set -euo pipefail
from=$(cd "$(dirname "$0")/../../../src/renderer/assets/audio" && pwd)
mkdir -p "$1/music/realm" "$1/sfx" "$1/ui"
cp "$from"/music/{menu,run}-loop.ogg "$1/music/"
cp "$from"/music/realm/*-ambience.ogg "$1/music/realm/"
cp "$from"/sfx/*.ogg "$1/sfx/"
cp "$from"/ui/*.ogg "$1/ui/"
