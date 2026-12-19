/**
 * Whether the Pixel art setting is on, for code outside React (the card textures) and for the stylesheet.
 *
 * `App` calls `setPixelArtActive` from the saved setting on every render; a change puts `pixel-art` on
 * `<html>` (global.css switches the type and the image scaling on it) and tells the listeners, which drop
 * the textures they built for the other style.
 */
let active = false;
const listeners = new Set<(on: boolean) => void>();

export const isPixelArtActive = (): boolean => active;

export function setPixelArtActive(
  on: boolean,
  html: HTMLElement | null = typeof document === 'undefined' ? null : document.documentElement
): void {
  if (html) html.classList.toggle('pixel-art', on);
  if (on === active) return;
  active = on;
  for (const listener of listeners) listener(on);
}

export function onPixelArtChange(listener: (on: boolean) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The board's pixel ratio in pixel art: about 420 render pixels across the board, never above 1. */
export const PIXEL_BOARD_RENDER_WIDTH = 420;
export const pixelBoardDpr = (boardCssWidth: number): number =>
  Math.min(1, Math.max(0.12, PIXEL_BOARD_RENDER_WIDTH / Math.max(1, boardCssWidth)));
