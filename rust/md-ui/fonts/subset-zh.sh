#!/bin/bash
# Cuts Noto Sans CJK SC (SIL Open Font License 1.1, OFL.txt) down to what the game writes in Chinese:
#   noto-sans-sc.otf        every character of src/locales/zh-Hans.json the Latin faces may lack; loaded with the language
#   noto-sans-sc-name.otf   the language's own name, compiled in, so that Settings can offer it
# Run it when md-ui's test says a character of the catalog is missing.
# Needs pyftsubset (fonttools) and Debian's fonts-noto-cjk, or NOTO=<NotoSansCJK-Regular.ttc>.
set -euo pipefail
cd "$(dirname "$0")"
noto=${NOTO:-/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc}
letters=$(mktemp)
trap 'rm -f "$letters"' EXIT
python3 - ../../../src/locales/zh-Hans.json > "$letters" <<'PY'
import json, sys
text = ''.join(json.load(open(sys.argv[1], encoding='utf-8')).values())
# The names of the punctuation Chinese sets full width are in even when the catalog uses none today.
print(''.join(sorted({c for c in text if ord(c) > 0x7e} | set('，。、；：！？（）《》「」『』“”‘’…—·　'))))
PY
# Face 2 of the collection is SC. No shaping is done, so the layout tables and hints would never be read.
cut() { pyftsubset "$noto" --font-number=2 --output-file="$1" --layout-features= --no-hinting --desubroutinize --drop-tables+=BASE,GPOS,GSUB,VORG,vhea,vmtx --name-IDs=0,1,2,3,4,5,6,13,14 "${@:2}"; }
cut noto-sans-sc.otf --text-file="$letters"
cut noto-sans-sc-name.otf --text=简体中文
ls -l ./*.otf
