import { BAYER4, PIXEL_COLOUR_NAMES, PIXEL_RGB, type PixelColour } from './pixelPalette';

/**
 * The board's matter, pixel by pixel (2026-12-19, the owner: "we can literally burn up or liquify pixel by pixel
 * ... like Dan-Ball's Powder Toy"). With Pixel art on, a card that leaves the board is not a shader dissolving a
 * quad: its own pixels are stamped into this grid as paper, and the grid's rules take them apart. Fire eats the
 * paper cell by cell and leaves smoke rising and ash falling; a water card runs, top first, into water that pours
 * down, spreads and drains; growth puts out shoots that climb and drop leaves; bone and plain cards crumble into
 * their own coloured grit that falls and piles. A press throws a pinch of the card's element where it was pressed.
 *
 * One cell is one pixel of the board's pixel canvas. Every rule is local (a cell and its eight neighbours) and the
 * scan alternates direction each step, so piles and pours come out even. Nothing here knows about React or three.
 */
export const enum Matter {
  Empty = 0,
  Paper = 1,
  Fire = 2,
  Ember = 3,
  Ash = 4,
  Smoke = 5,
  Water = 6,
  Plant = 7,
  Leaf = 8,
  Grit = 9,
  Steam = 10,
}

/** What becomes of a card's paper. */
export type PowderFate = 'burn' | 'liquefy' | 'grow' | 'crumble';

const idx = (name: PixelColour): number => PIXEL_COLOUR_NAMES.indexOf(name);
const FIRE = [idx('F2'), idx('F1'), idx('F0'), idx('M0')];
const WATER = [idx('W1'), idx('W2'), idx('W1'), idx('T1')];
const SMOKE = [idx('S0'), idx('D4'), idx('D3')];
const ASH = [idx('D4'), idx('S0'), idx('D3')];
const PLANT = [idx('R1'), idx('R0'), idx('R2')];
const LEAF = [idx('R1'), idx('R2'), idx('R0'), idx('R1'), idx('GD')];
const STEAM = [idx('I1'), idx('S2'), idx('PA')];
const EMBER = [idx('F2'), idx('F1'), idx('F0')];

export interface StampCell {
  /** Palette index of the pixel. */
  colour: number;
}

export class PowderSim {
  readonly width: number;
  readonly height: number;
  readonly matter: Uint8Array;
  readonly colour: Uint8Array;
  /** Frames a cell has left (fire, smoke, water, ash on the floor), or until it turns (paper's fuse). */
  readonly life: Int16Array;
  /** Paper's fate, per cell. */
  private readonly fate: Uint8Array;
  private readonly stamp: Uint8Array;
  private tick = 0;
  private live = 0;
  private seed: number;
  /** RGBA of each palette colour, little-endian, for `render`. */
  private readonly rgba: Uint32Array;

  constructor(width: number, height: number, seed = 1) {
    this.width = Math.max(1, width | 0);
    this.height = Math.max(1, height | 0);
    const n = this.width * this.height;
    this.matter = new Uint8Array(n);
    this.colour = new Uint8Array(n);
    this.life = new Int16Array(n);
    this.fate = new Uint8Array(n);
    this.stamp = new Uint8Array(n);
    this.seed = seed | 0 || 1;
    this.rgba = new Uint32Array(PIXEL_RGB.map(([r, g, b]) => (255 << 24) | (b << 16) | (g << 8) | r));
  }

  /** Cells that are not empty. */
  get liveCells(): number {
    return this.live;
  }

  private rnd(): number {
    // xorshift32: cheap, and seeded so a test can replay a run.
    let x = this.seed;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x;
    return (x >>> 0) / 4294967296;
  }

  private chance(p: number): boolean {
    return this.rnd() < p;
  }

  private at(x: number, y: number): number {
    return x < 0 || y < 0 || x >= this.width || y >= this.height ? -1 : y * this.width + x;
  }

  private set(i: number, m: Matter, colour: number, life: number): void {
    if (this.matter[i] === Matter.Empty && m !== Matter.Empty) this.live++;
    else if (this.matter[i] !== Matter.Empty && m === Matter.Empty) this.live--;
    this.matter[i] = m;
    this.colour[i] = colour;
    this.life[i] = life;
  }

  private pick(ramp: readonly number[]): number {
    return ramp[(this.rnd() * ramp.length) | 0];
  }

  /**
   * Put a card's pixels on the grid at (x, y), `pixels` rows of palette indices (-1 is no pixel), and set what
   * becomes of them. The fuse is how long each cell holds before its fate takes it: a burn is lit at the foot,
   * a liquefy runs from the top, a crumble from the edges in, growth from a few seeds.
   */
  stampCard(x0: number, y0: number, pixels: readonly (readonly number[])[], fate: PowderFate): void {
    const h = pixels.length;
    const w = h ? pixels[0].length : 0;
    const code = fate === 'burn' ? 1 : fate === 'liquefy' ? 2 : fate === 'grow' ? 3 : 4;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const c = pixels[j][i];
        if (c < 0) continue;
        const k = this.at(x0 + i, y0 + j);
        if (k < 0) continue;
        const edge = Math.min(i, w - 1 - i, j, h - 1 - j);
        const noise = (this.rnd() * 6) | 0;
        const fuse =
          fate === 'liquefy'
            ? 2 + (h - 1 - j) * 1.7 + noise
            : fate === 'crumble'
              ? 2 + edge * 2.2 + noise
              : fate === 'grow'
                ? 150 + noise * 4
                : 110 + noise * 6;
        this.set(k, Matter.Paper, c, Math.round(fuse));
        this.fate[k] = code;
      }
    if (fate === 'burn')
      for (let i = 0; i < w; i += 2) {
        const k = this.at(x0 + i, y0 + h - 1 - ((this.rnd() * 2) | 0));
        if (k >= 0 && this.matter[k] === Matter.Paper)
          this.set(k, Matter.Fire, this.pick(FIRE), 8 + ((this.rnd() * 8) | 0));
      }
    if (fate === 'grow')
      for (let s = 0; s < Math.max(3, (w * h) / 160); s++) {
        const k = this.at(x0 + ((this.rnd() * w) | 0), y0 + ((this.rnd() * h) | 0));
        if (k >= 0 && this.matter[k] === Matter.Paper)
          this.set(k, Matter.Plant, this.pick(PLANT), 30 + ((this.rnd() * 20) | 0));
      }
  }

  /** A pinch of an element thrown from a point: what a press, a hit or a spell leaves in the air. */
  spray(x: number, y: number, fate: PowderFate, count = 14): void {
    for (let n = 0; n < count; n++) {
      const a = this.rnd() * Math.PI * 2;
      const r = this.rnd() * 4;
      const k = this.at(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r));
      if (k < 0 || this.matter[k] !== Matter.Empty) continue;
      if (fate === 'burn') this.set(k, Matter.Fire, this.pick(FIRE), 6 + ((this.rnd() * 10) | 0));
      else if (fate === 'liquefy') this.set(k, Matter.Water, this.pick(WATER), 60 + ((this.rnd() * 40) | 0));
      else if (fate === 'grow') this.set(k, Matter.Leaf, this.pick(LEAF), 120);
      else this.set(k, Matter.Grit, idx(this.chance(0.5) ? 'S2' : 'S1'), 160);
    }
  }

  clear(): void {
    this.matter.fill(0);
    this.life.fill(0);
    this.live = 0;
  }

  /** One step of every rule. */
  step(): void {
    if (this.live === 0) return;
    this.tick = (this.tick + 1) & 255;
    const mark = this.tick || 1;
    const { width: w, height: h } = this;
    const leftFirst = (this.tick & 1) === 0;
    for (let y = h - 1; y >= 0; y--)
      for (let n = 0; n < w; n++) {
        const x = leftFirst ? n : w - 1 - n;
        const i = y * w + x;
        const m = this.matter[i];
        if (m === Matter.Empty || this.stamp[i] === mark) continue;
        switch (m) {
          case Matter.Paper:
            this.paper(i, x, y, mark);
            break;
          case Matter.Fire:
            this.fire(i, x, y, mark);
            break;
          case Matter.Smoke:
          case Matter.Steam:
            this.gas(i, x, y, mark);
            break;
          case Matter.Water:
            this.fall(i, x, y, mark, true);
            if (--this.life[i] <= 0 && this.matter[i] === Matter.Water) this.set(i, Matter.Empty, 0, 0);
            break;
          case Matter.Plant:
            this.plant(i, x, y, mark);
            break;
          case Matter.Ember:
            if (--this.life[i] <= 0) this.set(i, Matter.Ash, this.pick(ASH), 220);
            else this.fall(i, x, y, mark, false);
            break;
          case Matter.Leaf:
            if (this.chance(0.45)) this.fall(i, x, y, mark, false, true);
            if (--this.life[i] <= 0 && this.matter[i] === Matter.Leaf) this.set(i, Matter.Empty, 0, 0);
            break;
          case Matter.Ash:
          case Matter.Grit:
            this.fall(i, x, y, mark, false);
            if (--this.life[i] <= 0) this.set(i, Matter.Empty, 0, 0);
            break;
          default:
            break;
        }
      }
  }

  private move(i: number, j: number, mark: number): void {
    const m = this.matter[j];
    const c = this.colour[j];
    const l = this.life[j];
    this.matter[j] = this.matter[i];
    this.colour[j] = this.colour[i];
    this.life[j] = this.life[i];
    this.fate[j] = this.fate[i];
    this.matter[i] = m;
    this.colour[i] = c;
    this.life[i] = l;
    this.stamp[j] = mark;
  }

  /** Powders fall, then slide off a pile; a liquid also runs sideways. Gases are pushed aside. */
  private fall(i: number, x: number, y: number, mark: number, liquid: boolean, flutter = false): void {
    const below = this.at(x, y + 1);
    const light = (k: number) =>
      k >= 0 && (this.matter[k] === Matter.Empty || this.matter[k] === Matter.Smoke || this.matter[k] === Matter.Steam);
    const sink = (k: number) => light(k) || (!liquid && k >= 0 && this.matter[k] === Matter.Water && this.chance(0.5));
    if (flutter) {
      const sway = this.chance(0.5) ? -1 : 1;
      const k = this.at(x + sway, y + 1);
      if (sink(k)) return this.move(i, k, mark);
    }
    if (sink(below)) return this.move(i, below, mark);
    const d = this.chance(0.5) ? -1 : 1;
    const a = this.at(x + d, y + 1);
    const b = this.at(x - d, y + 1);
    if (sink(a)) return this.move(i, a, mark);
    if (sink(b)) return this.move(i, b, mark);
    if (liquid) {
      for (let s = 1; s <= 6; s++) {
        const k = this.at(x + d * s, y);
        if (!light(k)) break;
        if (s === 6 || !light(this.at(x + d * (s + 1), y))) return this.move(i, k, mark);
      }
    }
    this.stamp[i] = mark;
  }

  private gas(i: number, x: number, y: number, mark: number): void {
    if (--this.life[i] <= 0) {
      this.set(i, Matter.Empty, 0, 0);
      return;
    }
    const dx = this.chance(0.4) ? (this.chance(0.5) ? -1 : 1) : 0;
    const k = this.at(x + dx, y - 1);
    if (k >= 0 && this.matter[k] === Matter.Empty) this.move(i, k, mark);
    else if (k < 0) this.set(i, Matter.Empty, 0, 0);
    else this.stamp[i] = mark;
  }

  private fire(i: number, x: number, y: number, mark: number): void {
    // Light whatever will burn next to it.
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const k = this.at(x + dx, y + dy);
        if (k < 0) continue;
        const m = this.matter[k];
        if ((m === Matter.Paper || m === Matter.Plant || m === Matter.Leaf) && this.chance(dy < 0 ? 0.13 : 0.05))
          this.set(k, Matter.Fire, this.pick(FIRE), 8 + ((this.rnd() * 10) | 0));
        else if (m === Matter.Water && this.chance(0.3)) {
          this.set(k, Matter.Steam, this.pick(STEAM), 30);
          this.set(i, Matter.Smoke, this.pick(SMOKE), 20);
          return;
        }
      }
    const left = --this.life[i];
    if (left <= 0) {
      const r = this.rnd();
      if (r < 0.35) this.set(i, Matter.Smoke, this.pick(SMOKE), 26 + ((this.rnd() * 20) | 0));
      else if (r < 0.6) this.set(i, Matter.Ember, this.pick(EMBER), 14 + ((this.rnd() * 20) | 0));
      else this.set(i, Matter.Empty, 0, 0);
      return;
    }
    this.colour[i] = FIRE[Math.min(FIRE.length - 1, (((18 - left) / 6) | 0) + (this.chance(0.3) ? 1 : 0))];
    // Flames lick upward.
    if (this.chance(0.5)) {
      const k = this.at(x + (this.chance(0.5) ? -1 : 1) * (this.chance(0.5) ? 1 : 0), y - 1);
      if (k >= 0 && this.matter[k] === Matter.Empty) {
        this.move(i, k, mark);
        return;
      }
    }
    this.stamp[i] = mark;
  }

  private paper(i: number, x: number, y: number, mark: number): void {
    this.stamp[i] = mark;
    const fate = this.fate[i];
    if (fate === 1) {
      // Burns when a flame reaches it; a scrap the fire missed catches by itself once its fuse is out.
      if (--this.life[i] <= 0) this.set(i, Matter.Fire, this.pick(FIRE), 8 + ((this.rnd() * 8) | 0));
      return;
    }
    if (--this.life[i] > 0) return;
    if (fate === 2) {
      // Liquefy: the card's own colour runs off as water and turns to water as it goes.
      this.set(i, Matter.Water, this.chance(0.2) ? this.colour[i] : this.pick(WATER), 70 + ((this.rnd() * 50) | 0));
    } else if (fate === 3) {
      this.set(i, Matter.Leaf, this.pick(LEAF), 160 + ((this.rnd() * 80) | 0));
    } else {
      // Crumble: grit in the card's own colours, that falls and piles.
      this.set(i, Matter.Grit, this.colour[i], 150 + ((this.rnd() * 90) | 0));
    }
    void x;
    void y;
  }

  private plant(i: number, x: number, y: number, mark: number): void {
    this.stamp[i] = mark;
    const energy = --this.life[i];
    if (energy <= 0) {
      this.set(i, Matter.Leaf, this.pick(LEAF), 140 + ((this.rnd() * 60) | 0));
      return;
    }
    if (!this.chance(0.35)) return;
    // Grow mostly up and out, through the paper (eating it) or into the air.
    const dir = this.rnd();
    const dx = dir < 0.25 ? -1 : dir < 0.5 ? 1 : 0;
    const dy = dir < 0.8 ? -1 : 0;
    const k = this.at(x + dx, y + dy);
    if (k < 0) return;
    const m = this.matter[k];
    if (m === Matter.Paper || (m === Matter.Empty && dy < 0 && dx === 0 && this.chance(0.18))) {
      this.set(k, Matter.Plant, this.chance(0.15) ? idx('R2') : this.pick(PLANT), energy - 1 - ((this.rnd() * 3) | 0));
      this.stamp[k] = mark;
    }
  }

  /** Draw the grid into RGBA pixels (`ImageData.data` as 32-bit words). Gases dither as they thin. */
  render(out: Uint32Array): void {
    const { width: w } = this;
    const n = this.matter.length;
    for (let i = 0; i < n; i++) {
      const m = this.matter[i];
      if (m === Matter.Empty) {
        out[i] = 0;
        continue;
      }
      if (m === Matter.Smoke || m === Matter.Steam) {
        const x = i % w;
        const y = (i / w) | 0;
        if (BAYER4[(y & 3) * 4 + (x & 3)] >= Math.min(12, this.life[i] / 2)) {
          out[i] = 0;
          continue;
        }
      }
      out[i] = this.rgba[this.colour[i]] ?? 0;
    }
  }
}
