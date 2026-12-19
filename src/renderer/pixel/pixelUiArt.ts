import { isPixelArtActive } from './pixelArtMode';
import { spriteUrl, type PixelSprite } from './pixelSprites';
import { PIXEL_SPRITE_SETS } from './sprites';

/**
 * The pixel art style's own pictures for the painted UI art: each painting in `assets/ui/<set>/` has a sprite drawn
 * by hand on a pixel grid (`sprites/`), keyed by the painting's name without its set prefix (`relic-anvil.webp` ->
 * `anvil`). A set's art module pairs its paintings with their sprites once (`pixelTwins`) and hands out the sprite
 * while Pixel art is on (`styled`), so every consumer follows the setting without knowing about it. Sprites are made
 * into images in the page, so they never stream from the network.
 */
export const pixelTwins = (set: string, files: Readonly<Record<string, string>>): ReadonlyMap<string, PixelSprite> => {
  const sprites = PIXEL_SPRITE_SETS[set] ?? {};
  const map = new Map<string, PixelSprite>();
  for (const [path, url] of Object.entries(files)) {
    const id = path
      .replace(/^.*\//u, '')
      .replace(/\.webp$/u, '')
      .replace(/^[a-z]+-/u, '');
    const sprite = sprites[id];
    if (sprite) map.set(url, sprite);
  }
  return map;
};

/** The URL to show: the sprite while Pixel art is on, else the painting. */
export const styled = <T extends string | null | undefined>(map: ReadonlyMap<string, PixelSprite>, url: T): T =>
  isPixelArtActive() && url ? ((spriteUrl(map.get(url)) as T | null) ?? url) : url;
