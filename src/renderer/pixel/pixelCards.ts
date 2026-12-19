/**
 * Pixel card art: the card back and the 80 card faces, drawn in code on a 30x40 grid in the pixel palette
 * and scaled up nearest-neighbour, so every pixel stays square whatever size the board draws them at.
 *
 * Face n is icon `PIXEL_ICON_ORDER[n % 20]` in colour ramp `FACE_RAMPS[floor(n / 20)]`: twenty icons in four
 * colourways, so every pair is told apart by shape and colour at once.
 */
import { PIXEL_ICON_ORDER, PIXEL_ICONS } from './pixelIcons';
import { BAYER4, PIXEL_PALETTE, PIXEL_RAMPS, type PixelColour, type PixelRamp } from './pixelPalette';

export const PIXEL_CARD_W = 30;
export const PIXEL_CARD_H = 40;
export const PIXEL_FACE_COUNT = 80;
export const FACE_RAMPS: readonly PixelRamp[] = ['fire', 'water', 'grove', 'arcane'];

type Ctx = CanvasRenderingContext2D;
const fill = (g: Ctx, c: PixelColour, x: number, y: number, w = 1, h = 1): void => {
  g.fillStyle = PIXEL_PALETTE[c];
  g.fillRect(x, y, w, h);
};

/** Cut corners, a bevelled rim (mid, dark, light), a dark inner line, then the fill. */
export function drawCardShell(
  g: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  inner: PixelColour | null,
  rim: readonly [PixelColour, PixelColour, PixelColour] = ['G', 'GD', 'GL']
): void {
  fill(g, 'K', x + 1, y, w - 2, h);
  fill(g, 'K', x, y + 1, w, h - 2);
  fill(g, rim[0], x + 1, y + 1, w - 2, h - 2);
  fill(g, rim[1], x + 1, y + h - 2, w - 2, 1);
  fill(g, rim[1], x + w - 2, y + 1, 1, h - 2);
  fill(g, rim[2], x + 2, y + 1, w - 4, 1);
  fill(g, rim[2], x + 1, y + 2, 1, h - 4);
  fill(g, 'K', x + 2, y + 2, w - 4, h - 4);
  if (inner) fill(g, inner, x + 3, y + 3, w - 6, h - 6);
}

/** Draw rows of ramp digits ('1'..'4', '.' clear) with a 1 px near-black outline. */
export function drawIconRows(
  g: Ctx,
  rows: readonly string[],
  ramp: readonly PixelColour[],
  ox: number,
  oy: number
): void {
  g.fillStyle = PIXEL_PALETTE.K;
  rows.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (ch === '.') return;
      for (const [a, b] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ])
        g.fillRect(ox + i + a, oy + j + b, 1, 1);
    })
  );
  rows.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (ch === '.') return;
      g.fillStyle = PIXEL_PALETTE[ramp[Number(ch) - 1]];
      g.fillRect(ox + i, oy + j, 1, 1);
    })
  );
}

export function drawPixelIcon(g: Ctx, name: string, ramp: PixelRamp, ox: number, oy: number): void {
  const rows = PIXEL_ICONS[name];
  if (rows) drawIconRows(g, rows, PIXEL_RAMPS[ramp], ox, oy);
}

const GEM = [
  '....l....',
  '...lGg...',
  '..lGGGg..',
  '.lGvVvGg.',
  'lGvVLVvGg',
  '.gGvVvGg.',
  '..gGGGg..',
  '...gGg...',
  '....g....',
];
const GEM_COLOURS: Record<string, PixelColour> = { g: 'GD', G: 'G', l: 'GL', v: 'V0', V: 'V', L: 'VL' };

/** The card back on a 30x40 context: a violet lattice under a gold-and-violet gem. */
export function drawPixelCardBack(g: Ctx, x = 0, y = 0): void {
  const w = PIXEL_CARD_W;
  const h = PIXEL_CARD_H;
  drawCardShell(g, x, y, w, h, 'D3');
  g.fillStyle = PIXEL_PALETTE.D4;
  for (let j = 3; j < h - 3; j++)
    for (let i = 3; i < w - 3; i++) if ((i + j) % 6 === 0 || (i - j + 60) % 6 === 0) g.fillRect(x + i, y + j, 1, 1);
  const ox = x + ((w / 2 - 4) | 0);
  const oy = y + ((h / 2 - 4) | 0);
  g.fillStyle = PIXEL_PALETTE.K;
  GEM.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (ch === '.') return;
      for (const [a, b] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ])
        g.fillRect(ox + i + a, oy + j + b, 1, 1);
    })
  );
  GEM.forEach((row, j) =>
    [...row].forEach((ch, i) => {
      if (ch !== '.') fill(g, GEM_COLOURS[ch], ox + i, oy + j);
    })
  );
  for (const [a, b] of [
    [5, 5],
    [w - 6, 5],
    [5, h - 6],
    [w - 6, h - 6],
  ])
    fill(g, 'GD', x + a, y + b);
}

export function pixelFaceSpec(n: number): { icon: string; ramp: PixelRamp } {
  const k = ((n % PIXEL_FACE_COUNT) + PIXEL_FACE_COUNT) % PIXEL_FACE_COUNT;
  return {
    icon: PIXEL_ICON_ORDER[k % PIXEL_ICON_ORDER.length],
    ramp: FACE_RAMPS[Math.floor(k / PIXEL_ICON_ORDER.length) % FACE_RAMPS.length],
  };
}

/** Face n on a 30x40 context: paper, a thin inner rule, the icon, and the colourway's band at the foot. */
export function drawPixelCardFace(g: Ctx, n: number, x = 0, y = 0, misted = false): void {
  const w = PIXEL_CARD_W;
  const h = PIXEL_CARD_H;
  const { icon, ramp } = pixelFaceSpec(n);
  const t = PIXEL_RAMPS[ramp];
  drawCardShell(g, x, y, w, h, 'PA');
  fill(g, 'PS', x + 5, y + 5, w - 10, 1);
  fill(g, 'PS', x + 5, y + h - 6, w - 10, 1);
  fill(g, 'PS', x + 5, y + 5, 1, h - 10);
  fill(g, 'PS', x + w - 6, y + 5, 1, h - 10);
  for (const [a, b] of [
    [5, 5],
    [w - 6, 5],
    [5, h - 6],
    [w - 6, h - 6],
  ])
    fill(g, t[0], x + a, y + b);
  fill(g, t[1], x + 7, y + h - 10, w - 14, 3);
  fill(g, t[2], x + 7, y + h - 10, w - 14, 1);
  drawPixelIcon(g, icon, ramp, x + ((w - 15) >> 1), y + ((h - 6 - 15) >> 1));
  if (misted)
    for (let j = 3; j < h - 3; j++)
      for (let i = 3; i < w - 3; i++) if (BAYER4[(j & 3) * 4 + (i & 3)] < 4) fill(g, 'I1', x + i, y + j);
}

/** A canvas holding the art at `scale` x its 30x40 size, nearest-neighbour. */
export function pixelCardCanvas(draw: (g: Ctx) => void, scale = 8, doc: Document = document): HTMLCanvasElement {
  const small = doc.createElement('canvas');
  small.width = PIXEL_CARD_W;
  small.height = PIXEL_CARD_H;
  const sg = small.getContext('2d');
  const big = doc.createElement('canvas');
  big.width = PIXEL_CARD_W * scale;
  big.height = PIXEL_CARD_H * scale;
  const bg = big.getContext('2d');
  if (!sg || !bg) return big;
  draw(sg);
  bg.imageSmoothingEnabled = false;
  bg.drawImage(small, 0, 0, big.width, big.height);
  return big;
}

const SUIT_LOOK: Record<
  string,
  { ramp: PixelRamp; icon: string; rim: readonly [PixelColour, PixelColour, PixelColour] }
> = {
  ember: { ramp: 'fire', icon: 'flame', rim: ['F1', 'F0', 'F2'] },
  tide: { ramp: 'water', icon: 'drop', rim: ['W1', 'W0', 'W2'] },
  moss: { ramp: 'grove', icon: 'leaf', rim: ['R1', 'R0', 'R2'] },
  bone: { ramp: 'stone', icon: 'skull', rim: ['S2', 'S1', 'PA'] },
};

/** Scale a 30x40 drawing up to fill `canvas`, nearest-neighbour. */
function blitCard(target: Ctx, canvas: HTMLCanvasElement, draw: (g: Ctx) => void): void {
  const small = canvas.ownerDocument.createElement('canvas');
  small.width = PIXEL_CARD_W;
  small.height = PIXEL_CARD_H;
  const sg = small.getContext('2d');
  if (!sg) return;
  draw(sg);
  target.save();
  target.imageSmoothingEnabled = false;
  target.clearRect(0, 0, canvas.width, canvas.height);
  target.drawImage(small, 0, 0, canvas.width, canvas.height);
  target.restore();
}

/** A card back filling `canvas`: the violet lattice back, or an element's back (its rim, its icon on the lattice). */
export function paintPixelCardBack(
  target: Ctx,
  canvas: HTMLCanvasElement,
  suit?: string | null,
  empowered = false
): void {
  const look = suit ? SUIT_LOOK[suit] : undefined;
  blitCard(target, canvas, (g) => {
    if (!look) {
      drawPixelCardBack(g);
      return;
    }
    drawCardShell(g, 0, 0, PIXEL_CARD_W, PIXEL_CARD_H, 'D3', empowered ? ['GL', 'G', 'PA'] : look.rim);
    g.fillStyle = PIXEL_PALETTE.D4;
    for (let j = 3; j < PIXEL_CARD_H - 3; j++)
      for (let i = 3; i < PIXEL_CARD_W - 3; i++)
        if ((i + j) % 6 === 0 || (i - j + 60) % 6 === 0) g.fillRect(i, j, 1, 1);
    drawPixelIcon(g, look.icon, look.ramp, (PIXEL_CARD_W - 15) >> 1, (PIXEL_CARD_H - 15) >> 1);
    if (empowered)
      for (const [a, b] of [
        [4, 4],
        [PIXEL_CARD_W - 5, 4],
        [4, PIXEL_CARD_H - 5],
        [PIXEL_CARD_W - 5, PIXEL_CARD_H - 5],
      ] as const)
        fill(g, 'F2', a, b);
  });
}

/** The face's paper and frame filling `canvas`, with no icon: the static front every face card shares. */
export function paintPixelCardFront(target: Ctx, canvas: HTMLCanvasElement, suit?: string | null): void {
  const rim = suit ? SUIT_LOOK[suit]?.rim : undefined;
  blitCard(target, canvas, (g) => {
    drawCardShell(g, 0, 0, PIXEL_CARD_W, PIXEL_CARD_H, 'PA', rim);
    fill(g, 'PS', 5, 5, PIXEL_CARD_W - 10, 1);
    fill(g, 'PS', 5, PIXEL_CARD_H - 6, PIXEL_CARD_W - 10, 1);
    fill(g, 'PS', 5, 5, 1, PIXEL_CARD_H - 10);
    fill(g, 'PS', PIXEL_CARD_W - 6, 5, 1, PIXEL_CARD_H - 10);
  });
}

/** Face n's icon and colour band in a rect of the face canvas, at the largest whole-pixel scale that fits. */
export function paintPixelFaceIllustration(target: Ctx, n: number, x: number, y: number, w: number, h: number): void {
  const { icon, ramp } = pixelFaceSpec(n);
  const t = PIXEL_RAMPS[ramp];
  const cell = Math.max(1, Math.floor(Math.min(w / 19, h / 24)));
  const small = target.canvas.ownerDocument.createElement('canvas');
  small.width = 19;
  small.height = 24;
  const g = small.getContext('2d');
  if (!g) return;
  drawPixelIcon(g, icon, ramp, 2, 2);
  fill(g, t[1], 3, 20, 13, 2);
  fill(g, t[2], 3, 20, 13, 1);
  target.save();
  target.imageSmoothingEnabled = false;
  target.drawImage(
    small,
    Math.round(x + (w - 19 * cell) / 2),
    Math.round(y + (h - 24 * cell) / 2),
    19 * cell,
    24 * cell
  );
  target.restore();
}

const faceIndexByUrl = new Map<string, number>();
/** Register the face illustrations' URLs in deal order, so an illustration's image maps to the same pixel face every time. */
export function registerPixelFaceUrls(
  urls: readonly string[],
  base = typeof location === 'undefined' ? 'http://localhost/' : location.href
): void {
  urls.forEach((u, i) => {
    faceIndexByUrl.set(u, i);
    try {
      faceIndexByUrl.set(new URL(u, base).href, i);
    } catch {
      // a URL that does not parse keeps its plain key
    }
  });
}
export function pixelFaceIndexForUrl(src: string): number {
  const known = faceIndexByUrl.get(src);
  if (known !== undefined) return known;
  let h = 0;
  for (let i = 0; i < src.length; i++) h = (Math.imul(h, 31) + src.charCodeAt(i)) | 0;
  return Math.abs(h) % PIXEL_FACE_COUNT;
}

let backDataUrl: string | null = null;

/** The plain pixel card back as an image URL, for CSS that draws card backs (the run's loading screen). */
export function pixelCardBackDataUrl(doc: Document = document): string {
  if (backDataUrl) return backDataUrl;
  const canvas = doc.createElement('canvas');
  canvas.width = 60;
  canvas.height = 84;
  const g = canvas.getContext('2d');
  if (!g) return '';
  paintPixelCardBack(g, canvas);
  backDataUrl = canvas.toDataURL('image/png');
  return backDataUrl;
}
