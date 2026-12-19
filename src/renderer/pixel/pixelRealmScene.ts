/**
 * The pixel art style's realm backdrops: each realm drawn in code at 320x180 in the pixel palette, with its
 * weather, flames and glows animated live and lit by palette-ladder lighting (see `pixelPalette.ts`).
 *
 * One `PixelRealmScene` owns a 320x180 canvas. `frame(dt)` advances and redraws it; the caller scales the
 * canvas up with `image-rendering: pixelated`. Bursts, flashes and dread come in from the game through
 * `burst`, `flash` and `setDread`.
 */
import {
  BAYER4,
  PIXEL_COLOUR_NAMES,
  PIXEL_DREAD_TABLE,
  PIXEL_LADDER,
  PIXEL_RGB,
  PIXEL_TINT_TABLE,
  PIXEL_TINTS,
  type PixelColour,
  type PixelTint,
} from './pixelPalette';
import { MAX_GPU_LAMPS, PixelSceneGpu } from './pixelSceneGpu';
import { SceneWeather } from './sceneWeather';

/** How wide the dithered seam between two light rungs is, as a share of a rung. */
const DITHER_SPREAD = 0.14;
export const PIXEL_SCENE_W = 320;
export const PIXEL_SCENE_H = 180;
const W = PIXEL_SCENE_W;
const H = PIXEL_SCENE_H;

export const PIXEL_REALM_IDS = [
  'ember',
  'frost',
  'tide',
  'storm',
  'grove',
  'keeper',
  'cartographer',
  'warden',
  'hall',
  'portal',
] as const;
export type PixelRealmId = (typeof PIXEL_REALM_IDS)[number];

type Kind =
  'ember' | 'snow' | 'rain' | 'splash' | 'drip' | 'ring' | 'mote' | 'glint' | 'fly' | 'leaf' | 'burst' | 'chip';
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  life: number;
  age: number;
  col: PixelColour;
  lt: number;
  tn?: PixelTint;
  kind: Kind;
  ph: number;
  floor: number;
  cols?: readonly PixelColour[];
}

interface Realm {
  amb: number;
  bg: (p: Pen) => void;
  back: (s: PixelRealmScene, t: number) => void;
  front?: (s: PixelRealmScene, t: number) => void;
  /**
   * The columns a tall screen keeps (`portraitWindows`), side by side, so a phone sees the room's landmarks
   * (pillars, torches, the centrepiece) instead of the middle sliver a crop would leave. Cut on the brick
   * period (12) so the wall runs on across a seam.
   */
  portrait?: readonly (readonly [number, number])[];
}

const DEFAULT_PORTRAIT: readonly (readonly [number, number])[] = [
  [0, 48],
  [108, 212],
  [272, 320],
];

const COLOUR_INDEX: Readonly<Record<PixelColour, number>> = Object.fromEntries(
  PIXEL_COLOUR_NAMES.map((name, i) => [name, i])
) as Record<PixelColour, number>;

/**
 * Drawing helpers that write palette indices into a W x H buffer (no canvas calls): a room is drawn in the palette
 * itself, so nothing has to be read back and matched to it afterwards.
 */
class Pen {
  private seed: number;
  constructor(
    readonly buf: Uint8Array,
    seed: number
  ) {
    this.seed = seed | 0;
  }
  rnd(): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  ri(a: number, b: number): number {
    return a + Math.floor(this.rnd() * (b - a + 1));
  }
  /** One pixel, clipped. */
  dot(ci: number, x: number, y: number): void {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    this.buf[y * W + x] = ci;
  }
  R(c: PixelColour, x: number, y: number, w = 1, h = 1): void {
    const ci = COLOUR_INDEX[c];
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(W, Math.round(x) + Math.round(w));
    const y1 = Math.min(H, Math.round(y) + Math.round(h));
    for (let j = y0; j < y1; j++) this.buf.fill(ci, j * W + x0, j * W + Math.max(x0, x1));
  }
  dith(c: PixelColour, x: number, y: number, w: number, h: number, k: number): void {
    const ci = COLOUR_INDEX[c];
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) if (BAYER4[(j & 3) * 4 + (i & 3)] < k) this.dot(ci, i, j);
  }
  ell(c: PixelColour, cx: number, cy: number, rx: number, ry: number, fill = false): void {
    const ci = COLOUR_INDEX[c];
    for (let y = -ry; y <= ry; y++) {
      const sx = Math.sqrt(Math.max(0, 1 - (y / ry) ** 2)) * rx;
      if (fill) this.R(c, Math.round(cx - sx), Math.round(cy + y), Math.round(sx * 2) + 1, 1);
      else {
        this.dot(ci, Math.round(cx - sx), Math.round(cy + y));
        this.dot(ci, Math.round(cx + sx), Math.round(cy + y));
      }
    }
    if (!fill)
      for (let x = -rx; x <= rx; x++) {
        const sy = Math.sqrt(Math.max(0, 1 - (x / rx) ** 2)) * ry;
        this.dot(ci, Math.round(cx + x), Math.round(cy - sy));
        this.dot(ci, Math.round(cx + x), Math.round(cy + sy));
      }
  }
  floorPlane(top: number, a: PixelColour, b: PixelColour, line: PixelColour): void {
    for (let y = top; y < H; y++) this.R((y - top) / (H - top) < 0.5 ? a : b, 0, y, W, 1);
    this.dith(b, 0, top + (((H - top) / 2) | 0) - 6, W, 6, 6);
    const li = COLOUR_INDEX[line];
    for (let k = -8; k <= 8; k++) {
      const x0 = 160 + k * 12;
      const x1 = 160 + k * 60;
      for (let y = top; y < H; y++) this.dot(li, Math.round(x0 + (x1 - x0) * ((y - top) / (H - top))), y);
    }
    for (let y = top + 3, s = 3; y < H; y += s, s += 2) this.R(line, 0, y, W, 1);
  }
  pillar(x: number, y0: number, y1: number, w: number, c: readonly [PixelColour, PixelColour, PixelColour]): void {
    this.R(c[1], x, y0, w, y1 - y0);
    this.R(c[2], x + 1, y0, 2, y1 - y0);
    this.R(c[0], x + w - 2, y0, 2, y1 - y0);
    this.R(c[2], x - 3, y0, w + 6, 4);
    this.R(c[0], x - 3, y0 + 4, w + 6, 1);
    this.R(c[2], x - 3, y1 - 5, w + 6, 5);
    this.R('K', x - 3, y1, w + 6, 1);
    for (let y = y0 + 10; y < y1 - 8; y += 9) this.R(c[0], x + 3, y, w - 6, 1);
  }
  bricks(x0: number, y0: number, w: number, h: number, a: PixelColour, b: PixelColour): void {
    this.R(a, x0, y0, w, h);
    for (let y = y0; y < y0 + h; y++) {
      const row = ((y - y0) / 7) | 0;
      const off = row % 2 ? 6 : 0;
      for (let x = x0; x < x0 + w; x++) {
        if ((y - y0) % 7 === 6 || (x + off) % 12 === 11) this.R('K', x, y);
        else if ((y - y0) % 7 === 0 && (x + off) % 12 < 10 && ((((x + off) / 12) | 0) + row) % 3 === 0) this.R(b, x, y);
      }
    }
  }
  arch(cx: number, top: number, rx: number, bottom: number, c: PixelColour, thick: number): void {
    for (let y = top; y < bottom; y++) {
      const dy = y - top - rx;
      const s = dy < 0 ? Math.sqrt(Math.max(0, rx * rx - dy * dy)) : rx;
      this.R(c, Math.round(cx - s) - thick, y, thick, 1);
      this.R(c, Math.round(cx + s), y, thick, 1);
    }
  }
  vault(cx: number, top: number, rx: number, bottom: number, fill: PixelColour): void {
    for (let y = top; y < bottom; y++) {
      const dy = y - top - rx;
      const s = dy < 0 ? Math.sqrt(Math.max(0, rx * rx - dy * dy)) : rx;
      this.R(fill, Math.round(cx - s), y, Math.round(2 * s), 1);
    }
  }
  flame(x: number, y: number, h: number, t: number, seed: number): void {
    for (let j = 0; j < h; j++) {
      const k = j / h;
      const w = Math.max(1, Math.round((1 - k) * 3.2 + Math.sin(t * 14 + j * 1.7 + seed) * 0.8));
      const ox = Math.round(Math.sin(t * 9 + j * 0.9 + seed) * k * 1.6);
      this.R(k < 0.35 ? 'F2' : k < 0.7 ? 'F1' : 'F0', x - (w >> 1) + ox, y - j, w, 1);
    }
    this.R('PA', x, y - 1);
  }
}

const SPIRES: [number, number][] = [
  [24, 64],
  [80, 46],
  [236, 46],
  [292, 64],
];
const FUNGI: [number, number][] = [
  [24, 168],
  [40, 172],
  [282, 168],
  [298, 174],
  [70, 176],
  [252, 176],
];
const LANTERNS: [number, number, number][] = [
  [22, 58, 1],
  [298, 58, 1],
  [78, 62, 0.7],
  [242, 62, 0.7],
  [124, 66, 0.45],
  [196, 66, 0.45],
];
const BOOK_COLOURS: PixelColour[] = ['F0', 'W0', 'R0', 'GD', 'V0', 'S0', 'M0'];

const REALMS: Record<PixelRealmId, Realm> = {
  ember: {
    amb: -1.3,
    bg(p) {
      p.bricks(0, 0, W, 112, 'BG', 'D2');
      p.vault(160, 4, 46, 112, 'K');
      p.dith('D2', 114, 8, 92, 104, 3);
      p.pillar(8, 0, 112, 30, ['K', 'S0', 'S1']);
      p.pillar(282, 0, 112, 30, ['K', 'S0', 'S1']);
      p.floorPlane(112, 'D3', 'D2', 'K');
      p.R('F0', 0, 150, 52, 2);
      p.R('F0', 268, 150, 52, 2);
      for (const x of [62, 258]) {
        p.R('GDD', x - 7, 118, 14, 4);
        p.R('GD', x - 6, 118, 12, 1);
        p.R('K', x - 1, 122, 3, 14);
        p.R('GDD', x - 5, 135, 10, 2);
      }
    },
    back(s, t) {
      const p = s.pen;
      for (const x of [17, 26, 291, 300]) {
        const k = 0.6 + 0.4 * Math.sin(t * 2.3 + x);
        for (let y = 6; y < 108; y++)
          p.R(y % 9 < 3 && k > 0.7 ? 'F2' : 'F1', x + Math.round(Math.abs(((y + x) % 10) - 5) * 0.6) - 1, y);
        s.lamp(x, 60, 28, 0.9 * k, 'F1');
      }
      for (const x of [62, 258]) {
        p.flame(x - 2, 118, 12, t, x);
        p.flame(x + 2, 118, 9, t, x + 3);
        s.lamp(x, 108, 60, 1.6 + 0.2 * Math.sin(t * 11 + x), 'F1');
        if (Math.random() < 0.35)
          s.spawn({
            x: x + s.ri(-3, 3),
            y: 108,
            vx: (Math.random() - 0.5) * 0.3,
            vy: -0.5 - Math.random() * 0.5,
            life: 90,
            col: 'F2',
            lt: 0.5,
            tn: 'F1',
            kind: 'ember',
          });
      }
      const k = 0.5 + 0.5 * Math.sin(t * 1.6);
      p.ell(k > 0.5 ? 'F1' : 'F0', 160, 162, 124, 14);
      s.lamp(160, 170, 40, 0.7 * k, 'F1');
      for (const x of [26, 294]) s.lamp(x, 151, 18, 0.8 * k, 'F1');
    },
  },
  frost: {
    amb: -0.9,
    bg(p) {
      p.R('D3', 0, 0, W, 112);
      p.dith('W0', 0, 0, W, 112, 5);
      p.vault(160, 8, 40, 112, 'K');
      p.dith('D3', 120, 16, 80, 96, 8);
      for (const cx of [40, 280]) {
        p.R('D2', cx - 36, 6, 72, 106);
        p.arch(cx, 6, 30, 112, 'I0', 4);
      }
      for (const x of [2, 72, 244, 314]) p.pillar(x, 0, 112, 10, ['W0', 'I0', 'I1']);
      for (let x = 0; x < W; x += p.ri(4, 9)) {
        const h = p.ri(3, 10);
        for (let j = 0; j < h; j++) p.R(j < h / 2 ? 'I1' : 'I0', x, j, Math.max(1, (3 - (j * 3) / h) | 0), 1);
      }
      p.floorPlane(112, 'W0', 'D3', 'I0');
      p.ell('I0', 160, 160, 120, 14);
      for (const [x, w] of [
        [0, 70],
        [250, 70],
      ])
        for (let j = 0; j < 14; j++) p.R(j < 3 ? 'PA' : 'I1', x + (x ? j * 2 : 0), 166 + j, w - j * 2, 1);
    },
    back(s, t) {
      s.lamp(160, 40, 70, 0.9, 'W2');
      for (const x of [44, 276]) s.lamp(x, 60, 40, 0.6 + 0.2 * Math.sin(t + x), 'W2');
      if (Math.random() < 0.08)
        s.spawn({ x: s.ri(4, 316), y: s.ri(2, 110), life: 12, col: 'PA', lt: 0.8, kind: 'glint' });
    },
    front(s, t) {
      const gust = Math.sin(t * 0.7) * 0.6;
      for (let i = 0; i < 3; i++)
        s.spawn({
          x: s.ri(-40, W),
          y: -2,
          vx: 0.35 + gust,
          vy: 0.45 + Math.random() * 0.4,
          life: 500,
          col: Math.random() < 0.7 ? 'PA' : 'I1',
          kind: 'snow',
        });
    },
  },
  tide: {
    amb: -1.3,
    bg(p) {
      p.R('D2', 0, 0, W, 112);
      p.dith('T0', 0, 0, W, 112, 9);
      p.ell('K', 160, -14, 70, 26, true);
      p.ell('T2', 160, -14, 24, 10, true);
      p.ell('I1', 160, -16, 16, 7, true);
      for (const [x, w] of [
        [6, 24],
        [54, 16],
        [92, 10],
        [218, 10],
        [250, 16],
        [290, 24],
      ])
        p.pillar(x, 10, 104, w, ['K', 'T0', 'T1']);
      for (let y = 104; y < H; y++) p.R(y < 130 ? 'T0' : 'D2', 0, y, W, 1);
      p.dith('T0', 0, 130, W, 20, 6);
      p.ell('GD', 160, 134, 64, 10, true);
      p.ell('G', 160, 133, 64, 10);
      p.ell('T1', 160, 134, 48, 6, true);
      p.R('G', 0, 118, 94, 1);
      p.R('G', 226, 118, 94, 1);
    },
    back(s, t) {
      const p = s.pen;
      for (let y = 0; y < 150; y++) {
        const half = 12 + y * 0.28;
        const sway = Math.sin(t * 0.8 + y * 0.02) * 3;
        for (let x = Math.round(160 - half + sway); x < 160 + half + sway; x++)
          if (BAYER4[(y & 3) * 4 + (x & 3)] < 3 + (((Math.sin(x * 0.3 + t * 2) + 1) * 1.5) | 0)) p.R('T2', x, y);
      }
      s.lamp(160, 60, 90, 1.3, 'T2');
      for (let i = 0; i < 40; i++) {
        const y = 150 + ((i * 7) % 30);
        const x = (((i * 37 + t * 18 * (i % 2 ? 1 : -1)) % W) + W) % W;
        if (BAYER4[(y & 3) * 4 + ((x | 0) & 3)] < 4) p.R(i % 3 ? 'T1' : 'T2', x, y, 3, 1);
      }
      s.lamp(160, 170, 60, 0.5, 'T2');
      if (Math.random() < 0.03)
        s.spawn({ x: s.ri(10, 310), y: 0, vy: 1.5, g: 0.08, life: 120, col: 'T2', kind: 'drip' });
      if (Math.random() < 0.15)
        s.spawn({
          x: 160 + s.ri(-20, 20),
          y: s.ri(10, 140),
          vx: (Math.random() - 0.5) * 0.1,
          vy: -0.05,
          life: 120,
          col: 'I1',
          lt: 0.3,
          kind: 'mote',
        });
    },
  },
  storm: {
    amb: -1.4,
    bg(p) {
      for (let y = 0; y < 70; y++) p.R(y < 20 ? 'D4' : y < 44 ? 'V0' : 'D4', 0, y, W, 1);
      p.dith('D4', 0, 20, W, 6, 8);
      p.dith('V0', 0, 44, W, 6, 8);
      p.R('S0', 0, 62, W, 8);
      p.R('K', 0, 70, W, 2);
      for (let x = 0; x < W; x += 8) p.R('S0', x, 58, 5, 4);
      for (const [x, h] of SPIRES) {
        p.R('S0', x - 5, 72 - h, 10, h);
        p.R('S1', x - 4, 72 - h, 2, h);
        p.R('K', x + 3, 72 - h, 2, h);
        p.R('V', x - 1, 70 - h, 2, 3);
      }
      for (let y = 72; y < H; y++) p.R(y < 120 ? 'D3' : 'D4', 0, y, W, 1);
      p.dith('D4', 0, 116, W, 6, 6);
      p.ell('V0', 160, 150, 130, 22);
      p.ell('V0', 160, 150, 100, 16);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        p.R('V', 160 + Math.cos(a) * 115, 150 + Math.sin(a) * 19, 2, 1);
      }
    },
    back(s, t) {
      const p = s.pen;
      for (let i = 0; i < 5; i++) {
        const x = ((i * 83 + t * 6) % (W + 80)) - 40;
        const y = 8 + i * 9;
        for (let k = 0; k < 40; k++)
          if (BAYER4[((y + k) & 3) * 4 + (k & 3)] < 5) p.R('D2', x + k, y + (k % 5 === 0 ? 1 : 0), 2, 1);
      }
      for (const [x, h] of SPIRES) s.lamp(x, 70 - h, 16, 0.9 + 0.4 * Math.sin(t * 5 + x), 'V');
      for (let k = 0; k < 5; k++) s.lamp(30 + k * 65, 165, 14, 0.25);
    },
    front(s) {
      for (let i = 0; i < 7; i++)
        s.spawn({
          x: s.ri(-20, W + 40),
          y: -4,
          vx: -0.9,
          vy: 4.5,
          life: 60,
          col: 'S1',
          kind: 'rain',
          floor: s.ri(110, 178),
        });
      if (Math.random() < 0.006) s.strike();
    },
  },
  grove: {
    amb: -1.3,
    bg(p) {
      p.R('D2', 0, 0, W, 112);
      p.dith('R0', 0, 0, W, 40, 4);
      p.vault(160, 14, 38, 112, 'K');
      p.dith('R0', 126, 26, 68, 86, 2);
      for (const x of [8, 62, 250, 302]) {
        p.pillar(x, 0, 112, 12, ['K', 'D3', 'S0']);
        for (let y = 0; y < 112; y++) p.R('R0', x + Math.round(Math.sin(y * 0.25 + x) * 5) + 5, y, 2, 1);
      }
      for (let i = 0; i < 70; i++) p.R(p.rnd() < 0.5 ? 'R0' : 'R1', p.ri(0, 319), p.ri(0, 30), p.ri(2, 5), 2);
      p.floorPlane(112, 'D3', 'D2', 'K');
      p.dith('R0', 0, 140, W, 40, 5);
      p.ell('R1', 160, 160, 118, 14);
      for (const [x, y] of FUNGI) {
        p.R('S2', x, y + 2, 1, 3);
        p.R('W2', x - 2, y, 5, 2);
        p.R('I1', x - 1, y, 2, 1);
      }
    },
    back(s, t) {
      const p = s.pen;
      for (const x of [30, 70, 248, 290])
        for (let y = 0; y < 30; y++)
          p.R(y % 4 ? 'R0' : 'R1', x + Math.round(Math.sin(t * 1.1 + y * 0.15 + x) * (y * 0.08)), y);
      const k = 0.6 + 0.4 * Math.sin(t * 1.3);
      for (const [x, y] of FUNGI) s.lamp(x, y, 16, 1.1 * k, 'W2');
      s.lamp(160, 40, 50, 0.5, 'R2');
      p.ell(k > 0.6 ? 'R2' : 'R1', 160, 160, 118, 14);
    },
    front(s) {
      if (s.count('fly') < 14)
        s.spawn({
          x: s.ri(0, W),
          y: s.ri(20, 170),
          life: 600,
          col: 'R2',
          lt: 1.1,
          tn: 'R2',
          kind: 'fly',
          ph: Math.random() * 9,
        });
      if (Math.random() < 0.3)
        s.spawn({
          x: s.ri(0, W),
          y: -2,
          vx: 0.2,
          vy: 0.35,
          life: 500,
          col: Math.random() < 0.5 ? 'R1' : 'GD',
          kind: 'leaf',
          ph: Math.random() * 9,
        });
    },
  },
  keeper: {
    amb: -1.3,
    bg(p) {
      p.R('D2', 0, 0, W, H);
      for (let y = 0; y < 70; y++) {
        const sx = Math.round(36 + ((70 - y) / 110) * 124);
        p.R('D3', 160 - sx, y, 2 * sx, 1);
      }
      for (let y = 70; y < H; y++) {
        const sx = Math.round(36 + ((y - 70) / 110) * 124);
        p.R(y % 6 < 1 ? 'GDD' : 'D3', 160 - sx, y, 2 * sx, 1);
      }
      p.vault(160, 40, 14, 70, 'K');
      for (const k of [0, 1, 2, 3]) {
        const d = 1 - k * 0.22;
        const sx = 36 + 124 * d;
        for (const sd of [-1, 1]) {
          const x = (160 + sd * (sx - 6 * d)) | 0;
          const h = (40 * d) | 0;
          const w = Math.max(4, (16 * d) | 0);
          p.R('GDD', sd < 0 ? x : x - w, 70 - h, w, h + (k < 1 ? 40 : 20 * d));
          p.R('GD', sd < 0 ? x + 1 : x - w + 1, 70 - h + 2, 1, h);
        }
      }
      for (let y = 0; y < H; y++)
        for (const sd of [-1, 1]) {
          const t = y < 70 ? (70 - y) / 110 : (y - 70) / 110;
          const sx = Math.round(36 + t * 124);
          p.R('S0', 160 + sd * sx - (sd > 0 ? 3 : 0), y, 3, 1);
        }
    },
    back(s, t) {
      const p = s.pen;
      for (const [x, y, sc] of LANTERNS) {
        const f = 0.75 + 0.25 * Math.sin(t * 13 + x) + 0.1 * Math.sin(t * 31 + x);
        p.R('K', x - 1, (y - 4 * sc) | 0, 3, 1);
        p.R('GD', x - 2, (y - 3 * sc) | 0, 5, Math.max(3, (7 * sc) | 0));
        p.R(f > 0.8 ? 'F2' : 'G', x - 1, (y - 2 * sc) | 0, 3, Math.max(2, (5 * sc) | 0));
        s.lamp(x, y, 44 * sc, 1.3 * f * sc + 0.3, 'GL');
        if (Math.random() < 0.06 * sc)
          s.spawn({
            x: x + s.ri(-10, 10),
            y: y + s.ri(-8, 20),
            vx: (Math.random() - 0.5) * 0.08,
            vy: -0.03,
            life: 160,
            col: 'GL',
            kind: 'mote',
          });
      }
      s.lamp(160, 60, 30, 0.6);
    },
  },
  cartographer: {
    amb: -1.3,
    bg(p) {
      p.R('D2', 0, 0, W, 112);
      for (const x0 of [0, 232])
        for (let r = 0; r < 5; r++) {
          const y = 8 + r * 20;
          p.R('GDD', x0, y + 16, 88, 3);
          let x = x0 + 2;
          while (x < x0 + 86) {
            const w = p.ri(2, 4);
            const h = p.ri(9, 15);
            p.R(BOOK_COLOURS[p.ri(0, BOOK_COLOURS.length - 1)], x, y + 16 - h, w, h);
            p.R('K', x + w - 1, y + 16 - h, 1, h);
            x += w + (p.rnd() < 0.15 ? 3 : 0);
          }
        }
      p.ell('K', 160, 22, 26, 26, true);
      p.ell('W0', 160, 22, 22, 22, true);
      p.ell('D3', 160, 22, 24, 24);
      p.dith('W1', 138, 0, 44, 44, 3);
      p.ell('I1', 168, 16, 8, 8, true);
      p.ell('I0', 165, 18, 7, 7, true);
      p.floorPlane(112, 'D3', 'D2', 'K');
      p.ell('GD', 160, 158, 126, 16, true);
      p.ell('PS', 160, 158, 122, 15, true);
      p.ell('G', 160, 158, 126, 16);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const L = k % 2 ? 60 : 118;
        for (let f = 0; f < 1; f += 0.01) p.R('GD', 160 + Math.cos(a) * L * f, 158 + Math.sin(a) * 15 * f * (L / 118));
      }
    },
    back(s, t) {
      const p = s.pen;
      const cx = 44;
      const cy = 72;
      p.ell('GD', cx, cy, 3, 3, true);
      s.lamp(cx, cy, 22, 0.9, 'GL');
      for (const [r, sp, c] of [
        [14, 0.9, 'W2'],
        [22, 0.5, 'F1'],
        [30, 0.3, 'R1'],
      ] as const) {
        p.ell('GD', cx, cy, r, (r * 0.35) | 0);
        const a = t * sp;
        p.R(c, Math.round(cx + Math.cos(a) * r) - 1, Math.round(cy + Math.sin(a) * r * 0.35) - 1, 3, 3);
        s.lamp(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.35, 8, 0.5);
      }
      for (const x of [12, 30, 290, 306]) {
        p.R('PA', x - 1, 104, 3, 8);
        p.flame(x, 104, 5, t, x);
        s.lamp(x, 98, 28, 1.1 + 0.2 * Math.sin(t * 12 + x), 'GL');
      }
      s.lamp(160, 22, 40, 1, 'W2');
      if (Math.random() < 0.1)
        s.spawn({ x: 150 + s.ri(-14, 14), y: s.ri(30, 100), vy: 0.05, life: 150, col: 'I1', lt: 0.2, kind: 'mote' });
    },
  },
  warden: {
    amb: -1.4,
    bg(p) {
      p.bricks(0, 0, W, 112, 'D2', 'S0');
      p.vault(160, 10, 44, 112, 'M0');
      p.vault(160, 16, 38, 112, 'K');
      for (let x = 124; x < 198; x += 7) p.R('S0', x, 22, 2, 90);
      for (let y = 40; y < 112; y += 14) p.R('S0', 122, y, 76, 2);
      p.arch(160, 6, 48, 112, 'S1', 4);
      p.pillar(40, 0, 112, 20, ['K', 'S0', 'S1']);
      p.pillar(260, 0, 112, 20, ['K', 'S0', 'S1']);
      p.floorPlane(112, 'D2', 'K', 'D3');
    },
    back(s, t) {
      const p = s.pen;
      const k = 0.55 + 0.45 * Math.sin(t * 2.2);
      p.dith('F0', 118, 20, 84, 92, k > 0.6 ? 6 : 3);
      p.dith('M0', 118, 20, 84, 92, 8);
      s.lamp(160, 70, 80, 1.4 * k + 0.4, 'F0');
      p.ell(k > 0.5 ? 'F0' : 'M0', 160, 160, 120, 15);
      p.ell('M0', 160, 160, 96, 11);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + t * 0.15;
        p.R(k > 0.7 ? 'F1' : 'F0', Math.round(160 + Math.cos(a) * 108) - 1, Math.round(160 + Math.sin(a) * 13), 3, 1);
      }
      s.lamp(160, 165, 60, k, 'F0');
      for (const [x0, x1] of [
        [50, 120],
        [270, 200],
      ])
        for (let f = 0; f <= 1; f += 0.02) {
          const x = x0 + (x1 - x0) * f;
          const y = 8 + Math.sin(f * Math.PI) * (26 + Math.sin(t * 1.4 + x0) * 4);
          if (((f * 50) | 0) % 2 === 0) p.R('S1', x, y, 2, 2);
          else p.R('S0', x, y, 1, 2);
        }
      for (let i = 0; i < 4; i++) {
        const y = 150 + i * 7;
        const off = (t * (6 + i * 3)) % 32;
        for (let x = -32; x < W; x += 32)
          p.dith(i % 2 ? 'S0' : 'S1', Math.round(x + off * (i % 2 ? 1 : -1)), y, 20, 4, 3);
      }
    },
    front(s) {
      if (Math.random() < 0.2)
        s.spawn({
          x: s.ri(110, 210),
          y: 112,
          vx: (Math.random() - 0.5) * 0.3,
          vy: -0.25 - Math.random() * 0.3,
          life: 220,
          col: 'F1',
          lt: 0.4,
          tn: 'F0',
          kind: 'ember',
        });
    },
  },
  // The plain dungeon hall: menus, the store and any screen without a realm. A lit stair goes down
  // through the great arch, the shard the game is named for turning in the doorway above it.
  hall: {
    amb: -0.85,
    portrait: [
      [12, 48],
      [60, 84],
      [108, 212],
      [236, 260],
      [272, 308],
    ],
    bg(p) {
      p.bricks(0, 0, W, 112, 'BG', 'D2');
      p.vault(160, 10, 50, 112, 'K');
      // The stair: treads narrowing and darkening as they go down and away.
      for (let i = 0; i < 12; i++) {
        const y = 110 - i * 6;
        const half = 46 - i * 2.6;
        const top: PixelColour = i < 3 ? 'S1' : i < 6 ? 'S0' : i < 9 ? 'D4' : 'D3';
        p.R(top, 160 - half, y - 1, half * 2, 2);
        p.R('K', 160 - half, y + 1, half * 2, 4);
        p.R(i < 5 ? 'S0' : 'D3', 160 - half, y + 1, 2, 4);
        p.R(i < 5 ? 'S0' : 'D3', 160 + half - 2, y + 1, 2, 4);
      }
      p.arch(160, 10, 50, 112, 'S1', 4);
      p.arch(160, 12, 47, 112, 'S0', 2);
      for (let k = 0; k < 9; k++) {
        const a = Math.PI + (k / 8) * Math.PI;
        p.R('GD', Math.round(160 + Math.cos(a) * 52) - 1, Math.round(60 + Math.sin(a) * 52) - 1, 3, 3);
      }
      p.pillar(20, 0, 112, 22, ['K', 'S0', 'S1']);
      p.pillar(278, 0, 112, 22, ['K', 'S0', 'S1']);
      // Banners of the house: violet cloth, a gold shard.
      for (const x of [86, 222]) {
        p.R('GD', x - 9, 8, 20, 2);
        p.R('V0', x - 7, 10, 16, 38);
        p.R('V', x - 6, 10, 2, 38);
        for (let j = 0; j < 4; j++) p.R('V0', x - 7 + j, 48 + j, 16 - j * 2, 1);
        p.R('G', x, 22, 2, 2);
        p.R('GL', x - 1, 24, 4, 4);
        p.R('G', x, 28, 2, 4);
        p.R('GD', x, 32, 2, 2);
      }
      p.floorPlane(112, 'D3', 'D2', 'K');
      p.ell('GD', 160, 158, 120, 15);
      p.ell('GDD', 160, 158, 100, 11);
      for (const x of [62, 258]) {
        p.R('K', x - 1, 62, 3, 14);
        p.R('GDD', x - 3, 74, 7, 2);
        p.R('GD', x - 4, 60, 9, 2);
      }
    },
    back(s, t) {
      const p = s.pen;
      for (const x of [62, 258]) {
        p.flame(x, 60, 9, t, x);
        s.lamp(x, 54, 58, 1.5 + 0.2 * Math.sin(t * 11 + x), 'F1');
        if (Math.random() < 0.08)
          s.spawn({
            x: x + s.ri(-2, 2),
            y: 52,
            vx: (Math.random() - 0.5) * 0.2,
            vy: -0.4,
            life: 70,
            col: 'F2',
            lt: 0.4,
            tn: 'F1',
            kind: 'ember',
          });
      }
      // The shard: a turning crystal over the stair, its light thrown down the treads.
      const cy = 58 + Math.round(Math.sin(t * 1.4) * 3);
      const turn = Math.cos(t * 0.9);
      const hw = Math.max(1, Math.round(Math.abs(turn) * 7));
      for (let j = -12; j <= 12; j++) {
        const w = Math.round(hw * (1 - Math.abs(j) / 13));
        if (w <= 0) continue;
        p.R('V0', 160 - w, cy + j, w * 2, 1);
        p.R(turn > 0 ? 'VL' : 'V', 160 - w + 1, cy + j, Math.max(1, w - 1), 1);
      }
      p.R('PA', 160 - Math.round(turn * 2), cy - 6, 1, 3);
      s.lamp(160, cy, 46, 1.7, 'V');
      s.lamp(160, 100, 40, 0.8, 'V');
      if (Math.random() < 0.2)
        s.spawn({
          x: 160 + s.ri(-10, 10),
          y: cy + s.ri(-10, 10),
          vx: (Math.random() - 0.5) * 0.3,
          vy: -0.15 - Math.random() * 0.2,
          life: 90,
          col: 'VL',
          lt: 0.5,
          tn: 'V',
          kind: 'mote',
        });
    },
  },
  // The way in (Choose your path): a ring of old stone on a dais, a gate turning in it.
  portal: {
    amb: -0.9,
    portrait: [
      [12, 48],
      [96, 224],
      [272, 308],
    ],
    bg(p) {
      p.bricks(0, 0, W, 120, 'D2', 'D3');
      p.pillar(20, 0, 120, 22, ['K', 'S0', 'S1']);
      p.pillar(278, 0, 120, 22, ['K', 'S0', 'S1']);
      p.floorPlane(120, 'D3', 'D2', 'K');
      // The dais: three steps up to the ring.
      for (let i = 0; i < 3; i++) {
        const half = 96 - i * 16;
        const y = 132 - i * 6;
        p.R('S0', 160 - half, y, half * 2, 2);
        p.R('D4', 160 - half, y + 2, half * 2, 4);
        p.R('K', 160 - half, y + 6, half * 2, 1);
      }
      p.ell('K', 160, 70, 56, 56, true);
      for (let r = 50; r <= 56; r++) p.ell(r < 52 ? 'S1' : r > 54 ? 'K' : 'S0', 160, 70, r, r);
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        p.R(k % 4 ? 'GD' : 'G', Math.round(160 + Math.cos(a) * 53), Math.round(70 + Math.sin(a) * 53), 2, 2);
      }
      for (const x of [74, 246]) {
        p.R('GDD', x - 6, 112, 12, 3);
        p.R('GD', x - 5, 112, 10, 1);
        p.R('K', x - 1, 115, 3, 13);
        p.R('GDD', x - 4, 127, 8, 2);
      }
    },
    back(s, t) {
      const p = s.pen;
      const bands: PixelColour[] = ['D3', 'T0', 'T1', 'T0', 'D4', 'V0', 'T0', 'D3'];
      for (let y = 22; y <= 118; y++)
        for (let x = 112; x <= 208; x++) {
          const dx = x - 160;
          const dy = y - 70;
          const r = Math.hypot(dx, dy);
          if (r > 48) continue;
          const a = Math.atan2(dy, dx);
          const v = (a * 3) / Math.PI + r * 0.12 - t * 1.6;
          const band = ((Math.floor(v * 2) % bands.length) + bands.length) % bands.length;
          if (r > 40 && BAYER4[(y & 3) * 4 + (x & 3)] < (r - 40) * 2) continue;
          p.R(r < 4 ? 'T2' : bands[band], x, y);
        }
      s.lamp(160, 70, 56, 1.0 + 0.2 * Math.sin(t * 3), 'T2');
      s.lamp(160, 130, 50, 0.8, 'T2');
      for (const x of [74, 246]) {
        p.flame(x - 2, 112, 10, t, x);
        p.flame(x + 2, 112, 7, t, x + 5);
        s.lamp(x, 104, 46, 1.3 + 0.2 * Math.sin(t * 12 + x), 'F1');
      }
      if (Math.random() < 0.3) {
        const a = Math.random() * Math.PI * 2;
        s.spawn({
          x: 160 + Math.cos(a) * 46,
          y: 70 + Math.sin(a) * 46,
          vx: -Math.cos(a) * 0.5 - Math.sin(a) * 0.4,
          vy: -Math.sin(a) * 0.5 + Math.cos(a) * 0.4,
          life: 80,
          col: Math.random() < 0.5 ? 'I1' : 'T2',
          lt: 0.4,
          tn: 'T2',
          kind: 'mote',
        });
      }
    },
  },
};

const BURST_COLOURS: Record<'fire' | 'water' | 'frost' | 'grove' | 'arcane' | 'gold', readonly PixelColour[]> = {
  fire: ['F2', 'F1', 'F0'],
  water: ['W2', 'W1', 'W0'],
  frost: ['I1', 'I0', 'W1'],
  grove: ['R2', 'R1', 'R0'],
  arcane: ['VL', 'V', 'V0'],
  gold: ['GL', 'G', 'GD'],
};
export type PixelBurstKind = keyof typeof BURST_COLOURS;
const BURST_TINT: Record<PixelBurstKind, PixelTint> = {
  fire: 'F1',
  water: 'W2',
  frost: 'W2',
  grove: 'R2',
  arcane: 'V',
  gold: 'GL',
};

export interface PixelSceneOptions {
  lighting: boolean;
  weather: boolean;
  motion: boolean;
}

export class PixelRealmScene {
  readonly canvas: HTMLCanvasElement;
  readonly pen: Pen;
  /** True when the room is lit on the GPU. */
  get onGpu(): boolean {
    return this.gpu !== null;
  }
  /** The GPU the room is lit on, for headless captures to check. */
  gpuName(): string | null {
    return this.gpu ? this.gpu.rendererName() : null;
  }
  /** The GPU lighting pass, or null where WebGL2 is missing: then the CPU lights the room (`shadeOnCpu`). */
  private readonly gpu: PixelSceneGpu | null;
  private readonly g: CanvasRenderingContext2D | null;
  /** This frame's lamps in order: x, y, radius, strength in the first row, the tint (or -1) in the second. */
  private readonly lampData = new Float32Array(MAX_GPU_LAMPS * 4 * 2);
  private lampCount = 0;
  /** The room's still picture and the frame being drawn, as palette indices. */
  private readonly plate = new Uint8Array(W * H);
  private readonly frameBuf = new Uint8Array(W * H);
  private readonly image: ImageData | null;
  private readonly out: Uint32Array | null;
  /** Each palette colour as a canvas pixel word. */
  private readonly words = new Uint32Array(PIXEL_RGB.map(([r, g, b]) => (255 << 24) | (b << 16) | (g << 8) | r));
  private readonly light = new Float32Array(W * H);
  private readonly tintW = new Float32Array(W * H);
  private readonly tintId = new Int8Array(W * H);
  private parts: Particle[] = [];
  /** The weather as matter, cell by cell (`sceneWeather.ts`). */
  readonly weather = new SceneWeather(W, H);
  private realm: PixelRealmId = 'hall';
  private clock = 0;
  private flashLevel = 0;
  private dread = 0;
  private boltPts: [number, number][] | null = null;
  private boltT = 0;
  options: PixelSceneOptions = { lighting: true, weather: true, motion: true };

  constructor(doc: Document = document) {
    this.canvas = doc.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.gpu = PixelSceneGpu.create(this.canvas, W, H);
    if (this.gpu) {
      this.g = null;
      this.image = null;
      this.out = null;
    } else {
      const g = this.canvas.getContext('2d');
      if (!g) throw new Error('pixel scene: no 2d context');
      this.g = g;
      g.imageSmoothingEnabled = false;
      this.image = g.createImageData(W, H);
      this.out = new Uint32Array(this.image.data.buffer);
    }
    this.pen = new Pen(this.frameBuf, 1);
    this.setRealm('hall');
  }

  /** The columns a tall screen keeps for this room, left to right. */
  portraitWindows(): readonly (readonly [number, number])[] {
    return REALMS[this.realm].portrait ?? DEFAULT_PORTRAIT;
  }

  get realmId(): PixelRealmId {
    return this.realm;
  }

  setRealm(id: PixelRealmId): void {
    this.realm = id;
    const pen = new Pen(this.plate, PIXEL_REALM_IDS.indexOf(id) * 977 + 3);
    this.plate.fill(0);
    REALMS[id].bg(pen);
    this.parts = [];
    this.weather.clear();
  }

  setDread(level: number): void {
    this.dread = Math.max(0, Math.min(1, level));
  }

  ri(a: number, b: number): number {
    return a + Math.floor(Math.random() * (b - a + 1));
  }

  count(kind: Kind): number {
    let n = 0;
    for (const p of this.parts) if (p.kind === kind) n++;
    return n;
  }

  spawn(o: Partial<Particle> & Pick<Particle, 'x' | 'y' | 'kind'>): void {
    if (!this.options.motion) return;
    // The weather is matter (`sceneWeather.ts`): it piles, pools and lies where it lands.
    const col = o.col ?? 'PA';
    if (o.kind === 'snow') return this.weather.flake(o.x, o.y, o.vy ?? 0.5, o.vx ?? 0, col);
    if (o.kind === 'rain') return this.weather.drop(o.x, o.y, o.vy ?? 4, o.vx ?? 0, col, o.floor);
    if (o.kind === 'leaf') return this.weather.leaf(o.x, o.y, o.vy ?? 0.35, o.vx ?? 0, col);
    if (o.kind === 'drip') return this.weather.drop(o.x, o.y, 3, 0, col, 150 + (Math.round(o.x) % 20));
    if (this.parts.length > 900) return;
    this.parts.push({ vx: 0, vy: 0, g: 0, life: 60, age: 0, col: 'PA', lt: 0, ph: 0, floor: H, ...o });
  }

  lamp(x: number, y: number, r: number, k: number, tint?: PixelTint): void {
    const ti = tint === undefined ? -1 : PIXEL_TINTS.indexOf(tint);
    if (this.lampCount < MAX_GPU_LAMPS) {
      const n = this.lampCount++;
      this.lampData.set([x, y, r, k], n * 4);
      this.lampData[MAX_GPU_LAMPS * 4 + n * 4] = ti;
    }
    if (this.gpu) return;
    const x0 = Math.max(0, (x - r) | 0);
    const x1 = Math.min(W - 1, (x + r) | 0);
    const y0 = Math.max(0, (y - r) | 0);
    const y1 = Math.min(H - 1, (y + r) | 0);
    const inv = 1 / (r * r);
    for (let j = y0; j <= y1; j++)
      for (let i = x0; i <= x1; i++) {
        const d2 = ((i - x) * (i - x) + (j - y) * (j - y)) * inv;
        if (d2 >= 1) continue;
        const v = k * (1 - d2);
        const q = j * W + i;
        this.light[q] += v;
        if (ti >= 0 && v > this.tintW[q] * 0.6) {
          this.tintW[q] = Math.max(this.tintW[q], v);
          this.tintId[q] = ti;
        }
      }
  }

  /** A lightning strike on one of the storm spires (any realm: a white flash and a bolt from the top). */
  strike(): void {
    const [sx, sh] = SPIRES[this.ri(0, SPIRES.length - 1)];
    let x = sx + this.ri(-30, 30);
    const end = 70 - sh;
    const pts: [number, number][] = [];
    for (let y = 0; y < end; y += 2) {
      x += this.ri(-2, 2);
      pts.push([x, y]);
    }
    this.boltPts = pts;
    this.boltT = 0.35;
    this.flashLevel = 3;
  }

  flash(level = 1.2): void {
    this.flashLevel = Math.max(this.flashLevel, level);
  }

  /** A burst of element-coloured sparks at a point in 0..1 scene coordinates. */
  burst(nx: number, ny: number, kind: PixelBurstKind, size = 26): void {
    const cols = BURST_COLOURS[kind];
    const x = nx * W;
    const y = ny * H;
    for (let i = 0; i < size; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 0.6 + Math.random() * 1.8;
      this.spawn({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 0.8,
        g: 0.06,
        life: 40 + this.ri(0, 30),
        col: cols[0],
        lt: 0.9,
        tn: BURST_TINT[kind],
        kind: 'burst',
        cols,
      });
    }
    for (let i = 0; i < 6; i++)
      this.spawn({
        x,
        y,
        vx: (Math.random() - 0.5) * 2,
        vy: -Math.random() * 2,
        g: 0.1,
        life: 50,
        col: 'PA',
        kind: 'chip',
      });
    if (kind === 'water') this.spawn({ x, y, life: 24, kind: 'ring', col: 'W2', lt: 0.6 });
    this.flash(0.9);
  }

  frame(dt: number): void {
    const { lighting, weather, motion } = this.options;
    if (motion) this.clock += Math.min(0.05, dt);
    const t = this.clock;
    const p = this.pen;
    const realm = REALMS[this.realm];
    this.lampCount = 0;
    if (!this.gpu) {
      this.light.fill(0);
      this.tintW.fill(0);
    }
    const buf = this.frameBuf;
    buf.set(this.plate);
    if (this.realm === 'ember' && motion)
      for (let y = 0; y < 110; y++) {
        // The heat shimmer: a row of the wall slips a pixel sideways.
        const o = Math.round(Math.sin(y * 0.5 + t * 7) * 0.6);
        if (o > 0) buf.copyWithin(y * W + o, y * W, y * W + W - o);
        else if (o < 0) buf.copyWithin(y * W, y * W - o, y * W + W);
      }
    realm.back(this, t);
    this.lamp(160, 94, 110, 1.3);
    this.stepParticles(t, motion);
    if (motion) this.weather.step();
    this.weather.draw((c, x, y) => p.R(c, x, y));
    if (weather && motion && realm.front) realm.front(this, t);
    if (this.boltT > 0 && this.boltPts) {
      this.boltT -= dt;
      for (const [x, y] of this.boltPts) {
        p.R('VL', x, y, 1, 2);
        p.R('PA', x, y);
      }
      const end = this.boltPts[this.boltPts.length - 1];
      this.lamp(end[0], end[1], 40, 2, 'V');
    }
    if (this.flashLevel > 0) this.flashLevel = Math.max(0, this.flashLevel - dt * 6);
    this.shade(realm.amb + this.flashLevel, lighting);
  }

  private stepParticles(t: number, motion: boolean): void {
    const p = this.pen;
    const parts = this.parts;
    for (let i = parts.length - 1; i >= 0; i--) {
      const q = parts[i];
      if (motion) {
        q.age++;
        q.vy += q.g;
        q.x += q.vx;
        q.y += q.vy;
      }
      if (q.age > q.life) {
        parts.splice(i, 1);
        continue;
      }
      const k = q.age / q.life;
      if (q.kind === 'ember') {
        q.x += Math.sin(q.age * 0.15) * 0.2;
        q.col = k < 0.3 ? 'F2' : k < 0.7 ? 'F1' : 'F0';
      }
      if (q.kind === 'burst' && q.cols) q.col = q.cols[Math.min(2, (k * 3) | 0)];
      if (q.kind === 'fly') {
        q.x += Math.sin(t * 0.7 + q.ph) * 0.25;
        q.y += Math.cos(t * 0.9 + q.ph * 1.3) * 0.2;
        if (Math.sin(t * 3 + q.ph) <= 0.2) continue;
      }
      if (q.kind === 'leaf') {
        q.x += Math.sin(t * 2 + q.ph) * 0.5;
        if (q.y > 176) {
          q.vy = 0;
          q.vx = 0;
        }
      }
      if (q.kind === 'snow' && q.y > 174 + ((q.x * 7) % 5)) {
        q.vy = 0;
        q.vx = 0;
        q.life = Math.min(q.life, q.age + 40);
      }
      if (q.kind === 'rain') {
        if (q.y >= q.floor) {
          parts.splice(i, 1);
          p.R('S2', q.x - 1, q.floor);
          p.R('S2', q.x + 1, q.floor);
          continue;
        }
        p.R(q.col, q.x, q.y);
        p.R('S1', q.x + 0.2, q.y - 1);
        p.R('S0', q.x + 0.4, q.y - 2);
        continue;
      }
      if (q.kind === 'drip' && q.y > 150 + (q.x % 20)) {
        parts.splice(i, 1);
        this.spawn({ x: q.x, y: q.y, life: 22, kind: 'ring', col: 'T2' });
        continue;
      }
      if (q.kind === 'ring') {
        const r = (1 + q.age * 0.9) | 0;
        p.ell(q.col, q.x | 0, q.y | 0, r, Math.max(1, (r * 0.35) | 0));
        if (q.lt) this.lamp(q.x, q.y, 10 + q.age, q.lt * (1 - k));
        continue;
      }
      if (q.kind === 'glint') {
        p.R('PA', q.x - 1, q.y, 3, 1);
        p.R('PA', q.x, q.y - 1, 1, 3);
        this.lamp(q.x, q.y, 6, 0.6);
        continue;
      }
      p.R(q.col, q.x, q.y);
      if (q.lt) this.lamp(q.x, q.y, q.kind === 'fly' ? 12 : 8, q.lt * (q.kind === 'burst' ? 1 - k : 1), q.tn);
    }
  }

  /** Light every pixel by stepping its palette ladder, dithered; tinted lights recolour; dread remaps. */
  private shade(amb: number, lighting: boolean): void {
    if (this.gpu) {
      this.gpu.render({
        indices: this.frameBuf,
        lamps: this.lampData,
        lampCount: this.lampCount,
        amb,
        flash: this.flashLevel,
        dread: this.dread,
        spread: DITHER_SPREAD,
        lighting,
      });
      return;
    }
    this.shadeOnCpu(amb, lighting);
  }

  /** The same lighting on the CPU, for a device without WebGL2. */
  private shadeOnCpu(amb: number, lighting: boolean): void {
    const buf = this.frameBuf;
    const out = this.out;
    if (!out || !this.g || !this.image) return;
    const words = this.words;
    const light = this.light;
    const tintW = this.tintW;
    const flash = this.flashLevel;
    const dreadCut = this.dread;
    for (let y = 0, q = 0; y < H; y++)
      for (let x = 0; x < W; x++, q++) {
        const ix = buf[q];
        // Dither only near a rung's edge: clean bands of light with a seam of checker between them, as hand pixel art does.
        const b = 0.5 + ((BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5) * DITHER_SPREAD;
        let rung = 3;
        if (lighting) {
          const l = light[q];
          rung = Math.max(0, Math.min(4, Math.floor(amb + (l < 3.2 ? l : 3.2) + 3 + b)));
          if (rung > 3 && flash < 0.5 && l < 2.8) rung = 3;
        }
        let c = PIXEL_LADDER[ix][rung];
        if (lighting && tintW[q] > 0 && b < Math.min(0.85, tintW[q] * 0.55)) c = PIXEL_TINT_TABLE[this.tintId[q]][c];
        if (dreadCut > 0 && b < dreadCut) c = PIXEL_DREAD_TABLE[c];
        out[q] = words[c];
      }
    this.g.putImageData(this.image, 0, 0);
  }
}
