import { BAYER4, PIXEL_PALETTE } from './pixelPalette';
import { PIXEL_SCENE_H, PIXEL_SCENE_W, type PixelRealmScene } from './pixelRealmScene';

/**
 * What the player sees of a pixel scene, shaped to the box it fills.
 *
 * A wide box shows the scene whole (the stylesheet covers the box with it, as before). A tall one (a phone held
 * upright) would crop the 320x180 room to the middle sliver, about 83 pixels of it on a phone: the dark centre of
 * the room with none of its landmarks. So a tall box gets a view of its own: the room's portrait columns
 * (`portraitWindows`, its pillars, torches and centrepiece) set side by side, and the wall above and the floor
 * below carried on, falling off into the dark, until the view has the box's shape. The pixels come out smaller
 * on a phone than a crop's, which is what lets a phone read the room.
 */
export interface PixelView {
  readonly canvas: HTMLCanvasElement;
  draw(): void;
  dispose(): void;
}

/** Boxes at least this wide for their height show the whole scene. */
const WIDE_ASPECT = 1.25;
/** Rows the wall above and the floor below repeat on, a multiple of the brick course (7). */
const WALL_PERIOD = 28;
const FLOOR_PERIOD = 14;

export function composePixelView(scene: PixelRealmScene, host: HTMLElement): PixelView {
  const doc = host.ownerDocument;
  const canvas = doc.createElement('canvas');
  const g = canvas.getContext('2d');
  let aspect = PIXEL_SCENE_W / PIXEL_SCENE_H;
  let shade: HTMLCanvasElement | null = null;
  let windows = scene.portraitWindows();
  let top = 0;

  const layout = (): void => {
    const rect = host.getBoundingClientRect();
    aspect = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : PIXEL_SCENE_W / PIXEL_SCENE_H;
    windows = scene.portraitWindows();
    if (aspect >= WIDE_ASPECT) {
      canvas.width = PIXEL_SCENE_W;
      canvas.height = PIXEL_SCENE_H;
      shade = null;
      top = 0;
      return;
    }
    const width = windows.reduce((sum, [a, b]) => sum + (b - a), 0);
    const height = Math.max(PIXEL_SCENE_H, Math.round(width / aspect));
    canvas.width = width;
    canvas.height = height;
    top = Math.floor((height - PIXEL_SCENE_H) * 0.45);
    shade = darkness(doc, width, height, top);
  };

  const draw = (): void => {
    if (!g) return;
    if (windows !== scene.portraitWindows()) layout();
    g.imageSmoothingEnabled = false;
    if (aspect >= WIDE_ASPECT) {
      g.drawImage(scene.canvas, 0, 0);
      return;
    }
    let x = 0;
    for (const [a, b] of windows) {
      const w = b - a;
      g.drawImage(scene.canvas, a, 0, w, PIXEL_SCENE_H, x, top, w, PIXEL_SCENE_H);
      // The wall carries on up, course by course; the floor carries on down.
      for (let y = top - WALL_PERIOD; y > -WALL_PERIOD; y -= WALL_PERIOD)
        g.drawImage(scene.canvas, a, 0, w, WALL_PERIOD, x, y, w, WALL_PERIOD);
      for (let y = top + PIXEL_SCENE_H; y < canvas.height; y += FLOOR_PERIOD)
        g.drawImage(scene.canvas, a, PIXEL_SCENE_H - FLOOR_PERIOD, w, FLOOR_PERIOD, x, y, w, FLOOR_PERIOD);
      x += w;
    }
    if (shade) g.drawImage(shade, 0, 0);
  };

  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => layout());
  observer?.observe(host);
  layout();

  return {
    canvas,
    draw,
    dispose(): void {
      observer?.disconnect();
      canvas.remove();
    },
  };
}

/** Ordered-dither black over the carried-on wall and floor, thicker the further from the room. */
function darkness(doc: Document, width: number, height: number, top: number): HTMLCanvasElement {
  const c = doc.createElement('canvas');
  c.width = width;
  c.height = height;
  const g = c.getContext('2d');
  if (!g) return c;
  g.fillStyle = PIXEL_PALETTE.K;
  const bottom = top + PIXEL_SCENE_H;
  for (let y = 0; y < height; y++) {
    const away = y < top ? top - y : y >= bottom ? y - bottom + 1 : 0;
    if (away === 0) continue;
    const k = Math.min(16, Math.round(away / 6) + 2);
    for (let x = 0; x < width; x++) if (BAYER4[(y & 3) * 4 + (x & 3)] < k) g.fillRect(x, y, 1, 1);
  }
  return c;
}
