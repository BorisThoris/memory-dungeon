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

/**
 * The size of one art pixel in CSS pixels on a desktop-sized screen: the backdrop's 320 columns across a 1600 px
 * window, and the cell of the falling-sand layer, so matter and room share one grain. Smaller screens scale it down.
 */
export const PIXEL_GRAIN_CSS = 5;
export const pixelGrain = (cssWidth: number): number => Math.max(2, Math.min(PIXEL_GRAIN_CSS, cssWidth / 320));
