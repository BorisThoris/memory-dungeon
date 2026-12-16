"""Cut the Steam achievement icons from a Z-Image batch (DGE-028 2026-10-24, SR-B1 2026-12-07).

Steam's achievement guide (partner.steamgames.com/doc/features/achievements/ach_guide, read
2026-12-07): "achievement icons should be 256x256 pixel PNG images. They can be as small as
64x64 ... JPG images are also accepted", square; bulk upload names files `<API name>_ACHIEVED`
and `<API name>_UNACHIEVED`, and Steam can generate a grayscale unachieved icon itself. We ship
our own unachieved icon (grey and dimmed, so it reads as locked on a dark list) and use JPG,
which Steam accepts, to keep 62 icons small in the repo.

This reads the first dark-ground take `<takes>/<id>-cNN.png` (768x768) from a run of
`steam-achievements.zimage.manifest.json` and writes, into project-media/steam/achievements/:

  <API name>_ACHIEVED.jpg    the achieved icon, 256x256
  <API name>_UNACHIEVED.jpg  the unachieved icon: the same emblem in grey, dimmed
  achievements.md            the Partner rows, to type in beside them (`--rows` regenerates the
                             table from `yarn steam:partner-config`; it needs Node, run it in the VM)

A take is named for the entry's `id`, the in-game AchievementId; the icons are named for its Steam API
name, the entry's `steamApiName` where it differs from the id (the score achievements and the chunk one, SR-B1: the
take `ACH_SCORE_TEN_THOUSAND-c01.png` is the 100,000-point vault, cut to ACH_SCORE_HUNDRED_THOUSAND_*).

The takes of the 2026-10-24 batch are in D:/agent-work/memory-dungeon/2026-10-24-steam-icons (not in
the repo); the manifest's prompts and seeds regenerate the same family of takes, not bit-exactly.
The upload is by hand (Steamworks > Stats & Achievements > bulk upload, the files' names assign them).
Run, in the VM:
  python3 scripts/card-pipeline/steam-achievement-icons.py --takes /mnt/d/agent-work/memory-dungeon/2026-10-24-steam-icons
New achievements only (their takes in another batch; every other icon is left as it is):
  python3 scripts/card-pipeline/steam-achievement-icons.py --takes <batch> --only ACH_KIT_KEEPER,ACH_KIT_EVERY --rows
The eight of 2026-12-12 were cut that way from /mnt/d/agent-work/memory-dungeon/2026-12-12-achievements/takes.
"""
from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageOps

SIZE = 256
ICONS_LINE = "Icons: `<API Name>_ACHIEVED.jpg` and `<API Name>_UNACHIEVED.jpg`, 256x256 (Steam's bulk-upload names; see the script's docstring)."
REPO = Path(__file__).resolve().parents[2]
MANIFEST = REPO / "scripts" / "card-pipeline" / "steam-achievements.zimage.manifest.json"
OUT = REPO / "project-media" / "steam" / "achievements"


def cut(source: Path, pale: bool) -> tuple[Image.Image, Image.Image]:
    image = Image.open(source).convert("RGB")
    # The medallion sits inside a dark margin: crop to it so it fills the icon.
    side = int(min(image.size) * 0.9)
    left, top = (image.width - side) // 2, (image.height - side) // 2
    icon = image.crop((left, top, left + side, top + side)).resize((SIZE, SIZE), Image.LANCZOS)
    # Some takes paint the corners pale: the medallion is round, so outside it is the dungeon's dark.
    mask = Image.new("L", (SIZE * 4, SIZE * 4), 0)
    # A medallion painted on a pale ground sits smaller in it: mask inside its rim, or a white ring shows.
    # Insets were tuned on a 256-pixel mask for the 64-pixel icon; they scale with the mask.
    inset = round((22 if pale else 2) * SIZE / 64)
    ImageDraw.Draw(mask).ellipse((inset, inset, SIZE * 4 - 1 - inset, SIZE * 4 - 1 - inset), fill=255)
    icon = Image.composite(icon, Image.new("RGB", (SIZE, SIZE), (12, 10, 9)), mask.resize((SIZE, SIZE), Image.LANCZOS))
    locked = ImageEnhance.Brightness(ImageOps.grayscale(icon).convert("RGB")).enhance(0.55)
    return icon, locked


def ground(path: Path) -> float:
    """The take's brightness at its edges: a medallion painted on a pale ground reads as a white ring."""
    image = Image.open(path).convert("L")
    w, h = image.size
    return sum(image.getpixel(xy) for xy in [(8, 8), (w - 9, 8), (8, h - 9), (w - 9, h - 9), (w // 2, 6), (6, h // 2)]) / 6


def pick(takes: Path, entry_id: str) -> Path | None:
    """The first take on a dark ground; else the first take."""
    found = sorted(takes.glob(f"{entry_id}-c*.png"))
    return next((t for t in found if ground(t) < 60), found[0] if found else None)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--takes", type=Path, required=True, help="The batch's output folder.")
    parser.add_argument("--rows", action="store_true", help="Regenerate the Partner rows with yarn (needs Node).")
    parser.add_argument("--only", default="", help="Comma-separated API names to cut; the other icons are left untouched.")
    args = parser.parse_args()
    entries = json.loads(MANIFEST.read_text(encoding="utf8"))["entries"]
    ids = [entry["id"] for entry in entries]
    api_names = {entry["id"]: entry.get("steamApiName", entry["id"]) for entry in entries}
    # --only names API names (the files it writes); an id is accepted where no API name shadows it. The
    # reused score name ACH_SCORE_TEN_THOUSAND means the 10,000-point coins (in-game ACH_SCORE_THOUSAND).
    by_name = {**{i: i for i in ids}, **{name: i for i, name in api_names.items()}}
    only = [i for i in args.only.split(",") if i]
    if only:
        unknown = [i for i in only if i not in by_name]
        if unknown:
            raise SystemExit(f"not in the manifest: {', '.join(unknown)}")
        ids = [by_name[i] for i in only]
    OUT.mkdir(parents=True, exist_ok=True)
    picks = {i: pick(args.takes, i) for i in ids}
    missing = [i for i, take in picks.items() if take is None]
    if missing:
        raise SystemExit(f"no take for: {', '.join(missing)}")
    # The 64x64 cut of 2026-10-24 used other names; leave no stale icon beside the new ones.
    for stale in list(OUT.glob("ACH_*.jpg")):
        if not stale.stem.endswith(("_ACHIEVED", "_UNACHIEVED")):
            stale.unlink()
    for i in ids:
        icon, locked = cut(picks[i], ground(picks[i]) >= 60)
        icon.save(OUT / f"{api_names[i]}_ACHIEVED.jpg", quality=92)
        locked.save(OUT / f"{api_names[i]}_UNACHIEVED.jpg", quality=92)
    md = OUT / "achievements.md"
    if args.rows:
        table = subprocess.run(["yarn", "-s", "tsx", "scripts/steam-partner-config.ts"], cwd=REPO, capture_output=True, text=True, encoding="utf8", check=True).stdout
        table = table.split("# Rich Presence")[0].rstrip()
    else:
        table = md.read_text(encoding="utf8").split("\nIcons:")[0].rstrip()
    md.write_text(table + "\n\n" + ICONS_LINE + "\n", encoding="utf8")
    print(f"{len(ids)} achievements cut, {2 * len(ids)} icons written in {OUT}")


if __name__ == "__main__":
    main()
