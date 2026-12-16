#!/usr/bin/env python3
"""
Cut the relic paintings for the store stop (ST-7) from a Z-Image-Turbo batch.

Reads `relics.zimage.manifest.json` (each entry's `target`) and `relics.zimage.picks.json` (`{ "<entry id>": "c01" }`,
the take chosen by eye from the batch's contact sheet), crops a little margin off each picked take so the object
fills the frame, and writes a small WebP at the target (192x192: the frame shows it at 46-74 CSS px, so this covers
a 2.5x screen).

  py -3.12 scripts/card-pipeline/relic-art-export.py --batch D:/agent-work/memory-dungeon/2026-12-01-st7/relics
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--batch", type=Path, required=True, help="Folder holding <id>-c01.png ... from batch_local_zimage.py")
    parser.add_argument("--manifest", type=Path, default=HERE / "relics.zimage.manifest.json")
    parser.add_argument("--picks", type=Path, default=HERE / "relics.zimage.picks.json")
    parser.add_argument("--size", type=int, default=192)
    parser.add_argument("--crop", type=float, default=0.12, help="Share of each side cropped away before scaling.")
    parser.add_argument("--quality", type=int, default=82)
    args = parser.parse_args()

    entries = json.loads(args.manifest.read_text(encoding="utf-8"))["entries"]
    picks = json.loads(args.picks.read_text(encoding="utf-8"))
    for entry in entries:
        take = picks.get(entry["id"])
        # A pick is "c01", or {"take": "c01", "crop": 0.04} for a tall object the default crop would cut.
        crop = args.crop
        if isinstance(take, dict):
            crop = float(take.get("crop", crop))
            take = take.get("take")
        if not take:
            raise SystemExit(f"No pick for {entry['id']} in {args.picks}")
        source = args.batch / f"{entry['id']}-{take}.png"
        image = Image.open(source).convert("RGB")
        width, height = image.size
        margin_x, margin_y = int(width * crop), int(height * crop)
        image = image.crop((margin_x, margin_y, width - margin_x, height - margin_y)).resize((args.size, args.size), Image.LANCZOS)
        target = ROOT / entry["target"]
        target.parent.mkdir(parents=True, exist_ok=True)
        image.save(target, "WEBP", quality=args.quality, method=6)
        print(f"{entry['id']}: {source.name} -> {target.relative_to(ROOT)} ({target.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
