#!/usr/bin/env python3
"""Cut the picked realm-door takes (batch B, `realm-doors.zimage.manifest.json`) into the two layers `RealmTravel` draws.

For each pick in `realm-doors.zimage.picks.json` ({"door-frost": 2}), runs `scripts/scene-pipeline/segment_realm.py` on the
take (a dark base plus the realm's light as an additive glow, as the realm rooms are cut), then writes
`src/renderer/assets/ui/doors/door-<realm>-base.webp` and `-glow.webp` at --width (480) wide. The 832x1152 PNG masters stay
with the batch (regenerable from the manifest's seeds), like the relics'.

    python3 scripts/card-pipeline/realm-door-export.py --batch <dir with door-*-cNN.png> [--work <scratch dir>]
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]

ap = argparse.ArgumentParser()
ap.add_argument('--batch', type=Path, required=True)
ap.add_argument('--manifest', type=Path, default=HERE / 'realm-doors.zimage.manifest.json')
ap.add_argument('--picks', type=Path, default=HERE / 'realm-doors.zimage.picks.json')
ap.add_argument('--work', type=Path, default=None, help='Where the full-size layers and check sheets go (default: <batch>/door-layers).')
ap.add_argument('--width', type=int, default=480)
ap.add_argument('--base-mean', type=float, default=0.24, help='Ceiling on the base mean luminance (a door is not read against cards).')
ap.add_argument('--quality', type=int, default=82)
args = ap.parse_args()

entries = {e['id']: e for e in json.loads(args.manifest.read_text(encoding='utf-8'))['entries']}
picks = json.loads(args.picks.read_text(encoding='utf-8'))
work = args.work or args.batch / 'door-layers'
out_dir = ROOT / 'src/renderer/assets/ui/doors'
out_dir.mkdir(parents=True, exist_ok=True)
for door_id, take in picks.items():
    if door_id.startswith('$'):
        continue
    realm = entries[door_id]['realm']
    source = args.batch / f'{door_id}-c{int(take):02d}.png'
    prefix = f'door-{realm}'
    subprocess.run([sys.executable, str(ROOT / 'scripts/scene-pipeline/segment_realm.py'), str(source), realm, str(work),
                    '--prefix', prefix, '--base-mean', str(args.base_mean)], check=True)
    for layer in ('base', 'glow'):
        image = Image.open(work / f'{prefix}-{layer}.png')
        height = round(image.height * args.width / image.width)
        image = image.resize((args.width, height), Image.LANCZOS)
        target = out_dir / f'{prefix}-{layer}.webp'
        image.save(target, 'WEBP', quality=args.quality, method=6)
        print(f'{door_id} c{int(take):02d} {layer} -> {target.relative_to(ROOT)} ({target.stat().st_size} bytes)')
