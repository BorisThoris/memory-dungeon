"""Pixel versions of the painted UI art, for the Pixel art setting.

Each painting in src/renderer/assets/ui/<set>/ is shrunk to a small grid and mapped onto the kit's 32 colours
(src/renderer/pixel/pixelPalette.ts) through a 4x4 ordered dither, then written as a PNG of the same name under
src/renderer/assets/ui-pixel/<set>/. The set's art module serves it while Pixel art is on. Run from the repo root:

    python3 scripts/pixel-art/pixelate-ui.py

It is idempotent: the same paintings give the same files.
"""
import glob
import os
import re

from PIL import Image, ImageEnhance

ROOT = os.getcwd()
PALETTE_TS = os.path.join(ROOT, 'src/renderer/pixel/pixelPalette.ts')
SRC = os.path.join(ROOT, 'src/renderer/assets/ui')
OUT = os.path.join(ROOT, 'src/renderer/assets/ui-pixel')
BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
# Set -> (width, height) of the pixel grid, and how far the dither nudges a colour (share of full scale).
SETS = {
    'achievements': ((40, 40), 0.10),
    'emblems': ((40, 40), 0.10),
    'residents': ((40, 40), 0.10),
    'relics': ((44, 44), 0.10),
    'wares': ((44, 44), 0.10),
    'doors': ((72, 100), 0.08),
}


def palette():
    text = open(PALETTE_TS, encoding='utf8').read()
    block = text[text.index('PIXEL_PALETTE'):]
    block = block[: block.index('}')]
    return [tuple(int(h[i:i + 2], 16) for i in (0, 2, 4)) for h in re.findall(r"'#([0-9a-fA-F]{6})'", block)]


def nearest(pal, c):
    best, bd = pal[0], 1e18
    for p in pal:
        d = 0.30 * (c[0] - p[0]) ** 2 + 0.59 * (c[1] - p[1]) ** 2 + 0.11 * (c[2] - p[2]) ** 2
        if d < bd:
            best, bd = p, d
    return best


def pixelate(path, size, spread, pal):
    im = Image.open(path).convert('RGB')
    im = ImageEnhance.Contrast(im).enhance(1.15)
    im = ImageEnhance.Color(im).enhance(1.2)
    small = im.resize(size, Image.Resampling.BOX)
    px = small.load()
    out = Image.new('RGB', size)
    op = out.load()
    for y in range(size[1]):
        for x in range(size[0]):
            b = (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5
            r, g, bl = px[x, y]
            n = b * spread * 255
            op[x, y] = nearest(pal, (r + n, g + n, bl + n))
    return out


def main():
    pal = palette()
    assert len(pal) == 32, f'palette has {len(pal)} colours'
    total = 0
    for name, (size, spread) in SETS.items():
        os.makedirs(os.path.join(OUT, name), exist_ok=True)
        for path in sorted(glob.glob(os.path.join(SRC, name, '*.webp'))):
            target = os.path.join(OUT, name, os.path.splitext(os.path.basename(path))[0] + '.png')
            pixelate(path, size, spread, pal).save(target, optimize=True)
            total += 1
    print(f'pixelate-ui: {total} files in {os.path.relpath(OUT, ROOT)}')


if __name__ == '__main__':
    main()
