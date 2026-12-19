import { PIXEL_PALETTE, type PixelColour } from './pixelPalette';

/**
 * Hand-drawn pixel sprites: the pixel art style's own pictures for the relics, wares, residents, boss emblems,
 * achievement medallions and realm doors (the owner, 2026-12-19: recreate, not filter). Each sprite is rows of
 * characters, one per pixel; its legend names a kit colour for each character, and '.' is transparent. They are
 * turned into PNG URLs once, at their own size, and the page scales them nearest-neighbour.
 */
export interface PixelSprite {
  /** Character -> kit colour. '.' is always transparent and needs no entry. */
  readonly legend: Readonly<Record<string, PixelColour>>;
  readonly rows: readonly string[];
}

export type PixelSpriteSet = Readonly<Record<string, PixelSprite>>;

/** The sprite's problems in plain words (ragged rows, a character without a colour), or an empty list. */
export function spriteProblems(sprite: PixelSprite): string[] {
  const problems: string[] = [];
  const width = sprite.rows[0]?.length ?? 0;
  if (sprite.rows.length === 0 || width === 0) problems.push('no pixels');
  sprite.rows.forEach((row, y) => {
    if (row.length !== width) problems.push(`row ${y} is ${row.length} wide, not ${width}`);
    for (const ch of row) if (ch !== '.' && !(ch in sprite.legend)) problems.push(`row ${y}: '${ch}' has no colour`);
  });
  for (const colour of Object.values(sprite.legend))
    if (!(colour in PIXEL_PALETTE)) problems.push(`'${colour}' is not a kit colour`);
  return problems;
}

/** Paints a sprite into a canvas of its own size. */
export function paintSprite(canvas: HTMLCanvasElement, sprite: PixelSprite): void {
  const problems = spriteProblems(sprite);
  if (problems.length) throw new Error(`pixel sprite is malformed: ${problems.join('; ')}`);
  const width = sprite.rows[0]?.length ?? 0;
  canvas.width = width;
  canvas.height = sprite.rows.length;
  const g = canvas.getContext('2d');
  if (!g) return;
  g.clearRect(0, 0, canvas.width, canvas.height);
  sprite.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      const colour = sprite.legend[ch];
      if (!colour) continue;
      g.fillStyle = PIXEL_PALETTE[colour];
      g.fillRect(x, y, 1, 1);
    }
  });
}

const urls = new Map<PixelSprite, string>();

/** A sprite as a PNG data URL, made once. Null outside a browser. */
export function spriteUrl(sprite: PixelSprite | undefined): string | null {
  if (!sprite) return null;
  const known = urls.get(sprite);
  if (known) return known;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  paintSprite(canvas, sprite);
  let url: string;
  try {
    url = canvas.toDataURL('image/png');
  } catch {
    return null;
  }
  if (!url.startsWith('data:image/png')) return null;
  urls.set(sprite, url);
  return url;
}
