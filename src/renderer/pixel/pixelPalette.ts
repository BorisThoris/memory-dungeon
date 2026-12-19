/**
 * The pixel art style's one palette and the tables built from it.
 *
 * Every pixel the pixel style draws is one of these colours. Light never blends: a lit pixel climbs its
 * colour's ladder (darker ... lighter partners in the same palette), dithered through a 4x4 Bayer matrix,
 * and a tinted light swaps a pixel for its nearest palette colour toward the tint.
 */
export const PIXEL_PALETTE = {
  K: '#05050a',
  BG: '#0e0d14',
  D2: '#17142a',
  D3: '#241f3d',
  D4: '#3a3160',
  V0: '#5e3fa8',
  V: '#9c69f2',
  VL: '#cdb2ff',
  GDD: '#5a3a1c',
  GD: '#9a6b32',
  G: '#e1ad66',
  GL: '#f5d39a',
  PA: '#f3ece0',
  PS: '#b9ad99',
  F0: '#b8321e',
  F1: '#ff7f2a',
  F2: '#ffd25a',
  W0: '#1e4c9e',
  W1: '#3a8ef0',
  W2: '#8fd8ff',
  I0: '#7fb6d9',
  I1: '#ddf3ff',
  R0: '#2a6e34',
  R1: '#5dbb4a',
  R2: '#b2e86a',
  S0: '#4b4658',
  S1: '#78728a',
  S2: '#a9a3b8',
  T0: '#0f3b45',
  T1: '#1f7a7a',
  T2: '#5fd4c4',
  M0: '#4a0f1a',
} as const;

export type PixelColour = keyof typeof PIXEL_PALETTE;
export const PIXEL_COLOUR_NAMES = Object.keys(PIXEL_PALETTE) as PixelColour[];
export const PIXEL_RGB: [number, number, number][] = PIXEL_COLOUR_NAMES.map((n) => {
  const h = PIXEL_PALETTE[n];
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
});
export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5] as const;

/** The palette index nearest to an RGB colour (luma-weighted), optionally never `skip`. */
export function nearestPixelColour(c: readonly number[], skip = -1): number {
  let best = 0;
  let bestD = Infinity;
  PIXEL_RGB.forEach((q, i) => {
    if (i === skip) return;
    const d = (q[0] - c[0]) ** 2 * 0.3 + (q[1] - c[1]) ** 2 * 0.59 + (q[2] - c[2]) ** 2 * 0.11;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

const luma = (c: readonly number[]): number => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;

const DARKER = PIXEL_RGB.map((c, i) => {
  const t = [c[0] * 0.55 + 4, c[1] * 0.55 + 3, c[2] * 0.6 + 8];
  let j = nearestPixelColour(t);
  if (j === i || luma(PIXEL_RGB[j]) >= luma(c)) j = nearestPixelColour(t, i);
  return luma(PIXEL_RGB[j]) < luma(c) ? j : i;
});
const LIGHTER = PIXEL_RGB.map((c, i) => {
  const t = [c[0] * 1.3 + 30, c[1] * 1.3 + 30, c[2] * 1.3 + 30];
  let j = nearestPixelColour(t);
  if (j === i) j = nearestPixelColour(t, i);
  return luma(PIXEL_RGB[j]) > luma(c) ? j : i;
});

/** Five rungs per colour: three darker, itself, one lighter. Rung 3 is the colour as drawn. */
export const PIXEL_LADDER: number[][] = PIXEL_RGB.map((_, i) => {
  const d1 = DARKER[i];
  const d2 = DARKER[d1];
  return [DARKER[d2], d2, d1, i, LIGHTER[i]];
});

export const PIXEL_TINTS = ['F1', 'W2', 'R2', 'V', 'F0', 'T2', 'GL'] as const satisfies readonly PixelColour[];
export type PixelTint = (typeof PIXEL_TINTS)[number];
/** For each tint, each palette colour mixed 45% toward the tint and snapped back to the palette. */
export const PIXEL_TINT_TABLE: number[][] = PIXEL_TINTS.map((n) => {
  const t = PIXEL_RGB[PIXEL_COLOUR_NAMES.indexOf(n)];
  return PIXEL_RGB.map((c) =>
    nearestPixelColour([c[0] * 0.55 + t[0] * 0.45, c[1] * 0.55 + t[1] * 0.45, c[2] * 0.55 + t[2] * 0.45])
  );
});
/** Dread: every colour pulled toward a dark blood red. */
export const PIXEL_DREAD_TABLE: number[] = PIXEL_RGB.map((c) =>
  nearestPixelColour([c[0] * 0.85 + 38, c[1] * 0.42, c[2] * 0.5 + 6])
);

/** Colour ramps (dark, mid, light, highlight) for icons and bursts. */
export const PIXEL_RAMPS = {
  fire: ['F0', 'F1', 'F2', 'PA'],
  water: ['W0', 'W1', 'W2', 'PA'],
  frost: ['W0', 'I0', 'I1', 'PA'],
  grove: ['R0', 'R1', 'R2', 'PA'],
  arcane: ['V0', 'V', 'VL', 'PA'],
  gold: ['GDD', 'GD', 'G', 'GL'],
  stone: ['S0', 'S1', 'S2', 'PA'],
  tide: ['T0', 'T1', 'T2', 'I1'],
  blood: ['M0', 'F0', 'F1', 'F2'],
} as const satisfies Record<string, readonly [PixelColour, PixelColour, PixelColour, PixelColour]>;
export type PixelRamp = keyof typeof PIXEL_RAMPS;
