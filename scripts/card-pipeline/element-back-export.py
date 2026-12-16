#!/usr/bin/env python3
"""Cut the picked element card-back plates (batch I, `element-backs.zimage.manifest.json`) to what `ElementCardBack` paints.

For each pick in `element-backs.zimage.picks.json` ({"card-back-element-ember": "c01"}): scale to the back's canvas
(320 x 467, `ElementCardBack.tsx` W x H), then hold the plate's mean on the element's body colour
(`ELEMENT_CARD_BACK_BASE`, which the colour-clarity gate reads every mark against): each channel is scaled in linear light
so the mean lands on the body colour, and the texture's contrast round that mean is damped by --calm so the rune and the
ink on top read as before. Writes `src/renderer/assets/textures/cards/card-back-element-<suit>.webp`, records each
plate's measured mean in the picks file's "measured" block (`elementCardBackPlates.test.ts` holds it to the body
colour), and a check sheet (plate, plate with the vignette and rune, the flat body, at full and board size) per suit.

    python3 scripts/card-pipeline/element-back-export.py --batch <dir with card-back-element-*-cNN.png> --check <out.png>
"""
import argparse
import json
import re
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
W, H = 320, round(320 * 1.08 / 0.74)

ap = argparse.ArgumentParser()
ap.add_argument('--batch', type=Path, required=True)
ap.add_argument('--manifest', type=Path, default=HERE / 'element-backs.zimage.manifest.json')
ap.add_argument('--picks', type=Path, default=HERE / 'element-backs.zimage.picks.json')
ap.add_argument('--calm', type=float, default=0.8, help='Contrast kept round the mean (1 = as painted).')
ap.add_argument('--quality', type=int, default=84)
ap.add_argument('--crop', type=float, default=0.04, help='Share of each side cropped first: some takes paint a rounded card on a pale ground.')
ap.add_argument('--check', type=Path, default=None)
args = ap.parse_args()

palette = (ROOT / 'src/renderer/components/elementCardBackPalette.ts').read_text(encoding='utf-8')
base_block = palette.split('ELEMENT_CARD_BACK_BASE')[1].split('};')[0]
BASE = {suit: hexa for suit, hexa in re.findall(r"(\w+): '#([0-9a-f]{6})'", base_block)}
RUNES = {'ember': '▲', 'tide': '≈', 'moss': '✿', 'bone': '◆'}


def to_lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


entries = {e['id']: e for e in json.loads(args.manifest.read_text(encoding='utf-8'))['entries']}
picks = json.loads(args.picks.read_text(encoding='utf-8'))
measured = {}
rows = []
for plate_id, take in picks.items():
    if plate_id.startswith('$') or plate_id == 'measured':
        continue
    suit = entries[plate_id]['suit']
    src = Image.open(args.batch / f'{plate_id}-{take}.png').convert('RGB')
    mx, my = int(src.width * args.crop), int(src.height * args.crop)
    src = src.crop((mx, my, src.width - mx, src.height - my)).resize((W, H), Image.LANCZOS)
    lin = to_lin(np.asarray(src).astype(np.float64) / 255)
    target_srgb = np.array([int(BASE[suit][i:i + 2], 16) for i in (0, 2, 4)]) / 255
    target = to_lin(target_srgb)
    # Damp the contrast in linear light round the plate's own mean, then scale each channel onto the body colour.
    mean = lin.reshape(-1, 3).mean(0)
    lin = mean + (lin - mean) * args.calm
    for _ in range(4):  # clipping moves the mean a little; a few passes settle it
        lin = np.clip(lin * (target / lin.reshape(-1, 3).mean(0)), 0, 1)
    out = to_srgb(lin)
    img = Image.fromarray((out * 255 + 0.5).astype(np.uint8))
    target_path = ROOT / 'src/renderer/assets/textures/cards' / f'card-back-element-{suit}.webp'
    img.save(target_path, 'WEBP', quality=args.quality, method=6)
    got = np.asarray(Image.open(target_path).convert('RGB')).astype(np.float64).reshape(-1, 3).mean(0)
    measured[suit] = '#' + ''.join(f'{int(round(v)):02x}' for v in got)
    print(f'{plate_id} {take} -> {target_path.relative_to(ROOT)} ({target_path.stat().st_size} bytes), mean {measured[suit]} vs body #{BASE[suit]}')
    rows.append((suit, img))

picks['measured'] = measured
args.picks.write_text(json.dumps(picks, indent=2) + '\n', encoding='utf-8')

if args.check:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 96)
    def dress(plate, suit):
        im = plate.copy().convert('RGBA')
        yy, xx = np.mgrid[0:H, 0:W]
        r = np.hypot(xx - W / 2, yy - H / 2) / (max(W, H) * 0.7)
        a = np.clip((r - 0.35 * min(W, H) / (max(W, H) * 0.7)) / (1 - 0.35 * min(W, H) / (max(W, H) * 0.7)), 0, 1) * 0.35
        im = Image.alpha_composite(im, Image.fromarray(np.dstack([np.zeros((H, W, 3)), a * 255]).astype(np.uint8), 'RGBA'))
        d = ImageDraw.Draw(im)
        d.text((W / 2, H * 0.52), RUNES[suit], font=font, anchor='mm', fill=(20, 10, 5, 230), stroke_width=3, stroke_fill=(255, 230, 160, 255))
        return im.convert('RGB')
    cells = []
    for suit, plate in rows:
        flat = Image.new('RGB', (W, H), '#' + BASE[suit])
        big = [plate, dress(plate, suit), dress(flat, suit)]
        small = [c.resize((56, 82), Image.LANCZOS) for c in big[1:]]
        cells.append((big, small))
    sheet = Image.new('RGB', (3 * (W + 8) + 2 * 64 + 8, len(cells) * (H + 8)), (18, 18, 22))
    for i, (big, small) in enumerate(cells):
        for j, c in enumerate(big):
            sheet.paste(c, (j * (W + 8), i * (H + 8)))
        for j, c in enumerate(small):
            sheet.paste(c, (3 * (W + 8) + j * 64, i * (H + 8) + 20))
    sheet.save(args.check)
    print('check sheet', args.check)
