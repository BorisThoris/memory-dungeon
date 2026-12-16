"""Cut the in-game achievement medallions from the Steam icons (authored-assets batch C2, 2026-12-16).

The 39 painted medallions are the Steam achievement icons in project-media/steam/achievements/
(`<API name>_ACHIEVED.jpg`, 256x256, cut by `steam-achievement-icons.py` from the local Z-Image-Turbo
batches of 2026-10-24 and 2026-12-12). The game shows the same medallion beside each achievement in the
Collection and on the results screen, so this re-exports each achieved icon as a 128x128 WebP:

  src/renderer/assets/ui/achievements/ach-<api name, lower-case, hyphens>.webp

`achievementArt.ts` picks the files up by glob; `achievement-art.export.json` beside this script records which
Steam icon each file was cut from (and names every runtime file for `yarn audit:renderer-assets`). There is no locked file: a locked achievement shows the
same file under the CSS filter the Steam script uses for `_UNACHIEVED` (greyscale, dimmed), so the masters
stay where they are and only one runtime file per achievement ships.
Run, in the VM, after a new achievement's Steam icons are cut:
  python3 scripts/card-pipeline/achievement-art-export.py [--only ACH_X,ACH_Y]
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from PIL import Image

SIZE = 128
REPO = Path(__file__).resolve().parents[2]
SOURCE = REPO / "project-media" / "steam" / "achievements"
OUT = REPO / "src" / "renderer" / "assets" / "ui" / "achievements"
RECORD = Path(__file__).resolve().parent / "achievement-art.export.json"


def runtime_name(api_name: str) -> str:
    return "ach-" + api_name.removeprefix("ACH_").lower().replace("_", "-") + ".webp"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--only", default="", help="comma-separated API names; default every _ACHIEVED icon")
    args = parser.parse_args()
    only = {name.strip() for name in args.only.split(",") if name.strip()}
    OUT.mkdir(parents=True, exist_ok=True)
    count = 0
    record = json.loads(RECORD.read_text(encoding="utf-8")) if RECORD.exists() else {}
    for source in sorted(SOURCE.glob("ACH_*_ACHIEVED.jpg")):
        api_name = source.name.removesuffix("_ACHIEVED.jpg")
        if only and api_name not in only:
            continue
        icon = Image.open(source).convert("RGB").resize((SIZE, SIZE), Image.LANCZOS)
        target = OUT / runtime_name(api_name)
        icon.save(target, "WEBP", quality=82, method=6)
        record[api_name] = {"source": source.relative_to(REPO).as_posix(), "target": target.relative_to(REPO).as_posix(), "size": SIZE}
        count += 1
    RECORD.write_text(json.dumps(dict(sorted(record.items())), indent=2) + "\n", encoding="utf-8")
    print(f"wrote {count} medallions to {OUT.relative_to(REPO)}")


if __name__ == "__main__":
    main()
