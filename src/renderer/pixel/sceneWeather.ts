import type { PixelColour } from './pixelPalette';

/**
 * A room's weather as matter, pixel by pixel (the owner's brief, 2026-12-19: "environmental effects also pixel by
 * pixel, like a powder toy"). Every flake, drop and leaf is a cell of a grid the size of the scene (320x180). It
 * moves one cell at a time, and once it reaches the depth of floor it was falling towards it stays there:
 *
 * - snow settles and piles up where it lands, a drift growing upward cell by cell, then melts away slowly;
 * - rain falls in streaks, splashes and runs into puddles along the floor that spread, merge and dry;
 * - leaves flutter down and lie on the floor before they rot;
 * - a drip from the roof lands in a pool and spreads like rain.
 *
 * The scene draws the cells before it lights the frame, so the lamps light the snow and the puddles too.
 * `PixelRealmScene.spawn` hands its weather particles here.
 */
export const enum Cell {
  Empty = 0,
  Flake = 1,
  Snow = 2,
  Drop = 3,
  Puddle = 4,
  Splash = 5,
  Leaf = 6,
  Litter = 7,
}

/** Snow, litter and puddles a room keeps at most; past it, what settles melts sooner. */
export const SETTLED_CAP = 5200;
/** Rows of the floor: the floor plane starts here in every realm. */
const FLOOR_TOP = 112;

export class SceneWeather {
  readonly width: number;
  readonly height: number;
  readonly cell: Uint8Array;
  private readonly colour: (PixelColour | undefined)[];
  private readonly life: Uint16Array;
  private readonly land: Uint8Array;
  /** Per cell: chance (0..100) of falling a row in a step, and the signed chance of moving a column. */
  private readonly fallChance: Uint8Array;
  private readonly sideChance: Int8Array;
  private readonly stamp: Uint8Array;
  private tick = 0;
  private settled = 0;
  private live = 0;
  private seed: number;

  constructor(width: number, height: number, seed = 7) {
    this.width = width;
    this.height = height;
    const n = width * height;
    this.cell = new Uint8Array(n);
    this.colour = new Array<PixelColour | undefined>(n);
    this.life = new Uint16Array(n);
    this.land = new Uint8Array(n);
    this.fallChance = new Uint8Array(n);
    this.sideChance = new Int8Array(n);
    this.stamp = new Uint8Array(n);
    this.seed = seed >>> 0 || 1;
  }

  get liveCells(): number {
    return this.live;
  }

  get settledCells(): number {
    return this.settled;
  }

  private rnd(): number {
    let s = this.seed;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.seed = s >>> 0;
    return this.seed / 4294967296;
  }

  private chance(p: number): boolean {
    return this.rnd() < p;
  }

  private at(x: number, y: number): number {
    return x < 0 || y < 0 || x >= this.width || y >= this.height ? -1 : y * this.width + x;
  }

  private isSettled(c: number): boolean {
    return c === Cell.Snow || c === Cell.Puddle || c === Cell.Litter;
  }

  private put(i: number, c: Cell, colour: PixelColour | undefined, life: number): void {
    const was = this.cell[i];
    if (was === Cell.Empty && c !== Cell.Empty) this.live++;
    else if (was !== Cell.Empty && c === Cell.Empty) this.live--;
    if (this.isSettled(was)) this.settled--;
    if (this.isSettled(c)) this.settled++;
    this.cell[i] = c;
    this.colour[i] = colour;
    this.life[i] = Math.max(0, Math.min(65535, Math.round(life)));
  }

  private move(i: number, j: number): void {
    this.cell[j] = this.cell[i];
    this.colour[j] = this.colour[i];
    this.life[j] = this.life[i];
    this.land[j] = this.land[i];
    this.fallChance[j] = this.fallChance[i];
    this.sideChance[j] = this.sideChance[i];
    this.stamp[j] = this.tick;
    this.cell[i] = Cell.Empty;
    this.colour[i] = undefined;
  }

  /** The floor row a falling thing comes to rest on: the far floor more often than the near, as it looks. */
  private floorDepth(): number {
    const r = this.rnd();
    return Math.min(this.height - 1, FLOOR_TOP + Math.floor(r * r * (this.height - FLOOR_TOP)));
  }

  private launch(x: number, y: number, c: Cell, colour: PixelColour, fall: number, side: number, life: number): void {
    const xi = Math.round(x);
    const yi = Math.max(0, Math.round(y));
    const i = this.at(xi, yi);
    if (i < 0 || this.cell[i] !== Cell.Empty) return;
    this.put(i, c, colour, life);
    this.land[i] = this.floorDepth();
    this.fallChance[i] = Math.max(1, Math.min(100, Math.round(fall * 100)));
    this.sideChance[i] = Math.max(-100, Math.min(100, Math.round(side * 100)));
  }

  /** A snowflake: `fall` and `drift` are its speed in pixels a step (a chance below one). */
  flake(x: number, y: number, fall: number, drift: number, colour: PixelColour): void {
    this.launch(x, y, Cell.Flake, colour, fall, drift, 0);
  }

  /** A raindrop (or a drip from the roof, `toRow` its pool), falling `fall` rows a step. */
  drop(x: number, y: number, fall: number, drift: number, colour: PixelColour, toRow?: number): void {
    this.launch(x, y, Cell.Drop, colour, Math.min(1, fall / 6), drift, Math.max(1, Math.round(fall)));
    const i = this.at(Math.round(x), Math.max(0, Math.round(y)));
    if (i >= 0 && toRow !== undefined && this.cell[i] === Cell.Drop)
      this.land[i] = Math.min(this.height - 1, Math.max(FLOOR_TOP, toRow));
  }

  /** A leaf, fluttering down. */
  leaf(x: number, y: number, fall: number, drift: number, colour: PixelColour): void {
    this.launch(x, y, Cell.Leaf, colour, fall, drift, 0);
  }

  clear(): void {
    this.cell.fill(0);
    this.colour.fill(undefined);
    this.live = 0;
    this.settled = 0;
  }

  /** One step: the oldest settled matter goes first when the room is full. */
  step(): void {
    if (this.live === 0) return;
    this.tick = (this.tick + 1) & 255 || 1;
    const crowded = this.settled > SETTLED_CAP;
    const { width: w, height: h } = this;
    const leftFirst = (this.tick & 1) === 0;
    for (let y = h - 1; y >= 0; y--)
      for (let n = 0; n < w; n++) {
        const x = leftFirst ? n : w - 1 - n;
        const i = y * w + x;
        const c = this.cell[i];
        if (c === Cell.Empty || this.stamp[i] === this.tick) continue;
        switch (c) {
          case Cell.Flake:
          case Cell.Leaf:
            this.fallSoft(i, x, y, c);
            break;
          case Cell.Drop:
            this.fallRain(i, x, y);
            break;
          case Cell.Snow:
          case Cell.Litter:
            if ((this.life[i] -= crowded ? Math.min(this.life[i], 4) : 1) <= 0) this.put(i, Cell.Empty, undefined, 0);
            else if (c === Cell.Snow) this.slump(i, x, y);
            break;
          case Cell.Puddle:
            this.puddle(i, x, y, crowded);
            break;
          case Cell.Splash:
            if (--this.life[i] <= 0) this.put(i, Cell.Empty, undefined, 0);
            break;
          default:
            break;
        }
      }
  }

  /** Snow and leaves: drift down at their own pace and settle on their floor row, piling up on what lies there. */
  private fallSoft(i: number, x: number, y: number, c: Cell): void {
    const land = this.land[i];
    if (y >= land) {
      this.settle(i, x, y, c);
      return;
    }
    let nx = x;
    const side = this.sideChance[i] / 100;
    const flutter = c === Cell.Leaf ? Math.sin((this.tick + x * 3) * 0.3) * 0.6 : 0;
    if (this.chance(Math.abs(side + flutter))) nx += side + flutter > 0 ? 1 : -1;
    const ny = this.chance(this.fallChance[i] / 100) ? y + 1 : y;
    if (nx === x && ny === y) {
      this.stamp[i] = this.tick;
      return;
    }
    if (nx < -1 || nx > this.width) {
      this.put(i, Cell.Empty, undefined, 0);
      return;
    }
    const j = this.at(nx, ny);
    if (j < 0) {
      this.put(i, Cell.Empty, undefined, 0);
      return;
    }
    if (this.cell[j] === Cell.Empty) this.move(i, j);
    else if (ny > y && this.isSettled(this.cell[j])) {
      // Matter lying on a farther stretch of floor is behind this flake: it falls on past it to its own row.
      if (ny >= land) return this.settle(i, x, y, c);
      let k = ny;
      while (k <= land && k < this.height && this.isSettled(this.cell[k * this.width + nx])) k++;
      const to = this.at(nx, Math.min(k, land));
      if (to >= 0 && this.cell[to] === Cell.Empty) this.move(i, to);
      else this.settle(i, x, y, c);
    } else this.stamp[i] = this.tick;
  }

  /** Comes to rest: on its row, or on top of the pile already there. */
  private settle(i: number, x: number, y: number, c: Cell): void {
    const snow = c === Cell.Flake;
    const life = snow ? 700 + this.rnd() * 500 : 500 + this.rnd() * 300;
    const colour = this.colour[i];
    this.put(i, Cell.Empty, undefined, 0);
    for (let yy = y; yy >= Math.max(FLOOR_TOP - 20, y - 24); yy--) {
      const k = this.at(x, yy);
      if (k >= 0 && this.cell[k] === Cell.Empty) {
        this.put(k, snow ? Cell.Snow : Cell.Litter, colour, life);
        this.stamp[k] = this.tick;
        return;
      }
    }
  }

  /** A pile of snow keeps a slope: a cell with nothing beside and below it slides off. */
  private slump(i: number, x: number, y: number): void {
    const below = this.at(x, y + 1);
    if (below < 0 || this.cell[below] !== Cell.Snow) return;
    if (!this.chance(0.08)) return;
    const d = this.chance(0.5) ? -1 : 1;
    const side = this.at(x + d, y);
    const down = this.at(x + d, y + 1);
    if (side >= 0 && down >= 0 && this.cell[side] === Cell.Empty && this.cell[down] === Cell.Empty) this.move(i, down);
  }

  /** Rain: falls in long strides and lands as a puddle cell with a splash either side. */
  private fallRain(i: number, x: number, y: number): void {
    const land = this.land[i];
    const stride = Math.max(1, this.life[i]);
    const side = this.sideChance[i] / 100;
    let nx = x + Math.round(side * stride * 0.25);
    let ny = Math.min(land, y + stride);
    if (ny >= land) {
      nx = Math.max(0, Math.min(this.width - 1, nx));
      const colour = this.colour[i];
      this.put(i, Cell.Empty, undefined, 0);
      this.pool(nx, land, colour);
      for (const d of [-1, 1]) {
        const k = this.at(nx + d, land - 1);
        if (k >= 0 && this.cell[k] === Cell.Empty) {
          this.put(k, Cell.Splash, 'S2', 3);
          this.stamp[k] = this.tick;
        }
      }
      return;
    }
    const j = this.at(nx, ny);
    if (j < 0) {
      this.put(i, Cell.Empty, undefined, 0);
      return;
    }
    if (this.cell[j] !== Cell.Empty) {
      ny = y + 1;
      const k = this.at(x, ny);
      if (k >= 0 && this.cell[k] === Cell.Empty) this.move(i, k);
      else this.stamp[i] = this.tick;
      return;
    }
    this.move(i, j);
  }

  /** Water reaches the floor: a new puddle cell, or a deeper, longer-lived one where there is one already. */
  private pool(x: number, y: number, colour: PixelColour | undefined): void {
    const k = this.at(x, y);
    if (k < 0) return;
    if (this.cell[k] === Cell.Puddle) {
      this.life[k] = Math.min(400, this.life[k] + 40);
      for (const d of [-1, 1]) {
        const s = this.at(x + d, y);
        if (s >= 0 && this.cell[s] === Cell.Empty) {
          this.put(s, Cell.Puddle, colour, this.life[k] * 0.6);
          return;
        }
      }
      return;
    }
    if (this.cell[k] === Cell.Empty) this.put(k, Cell.Puddle, colour === 'T2' ? 'T2' : 'S2', 70 + this.rnd() * 60);
  }

  /** A puddle runs along its row now and then, toward the shallow side, and dries. */
  private puddle(i: number, x: number, y: number, crowded: boolean): void {
    if ((this.life[i] -= crowded ? Math.min(this.life[i], 3) : 1) <= 0) {
      this.put(i, Cell.Empty, undefined, 0);
      return;
    }
    if (!this.chance(0.12)) return;
    const d = this.chance(0.5) ? -1 : 1;
    const k = this.at(x + d, y);
    if (k >= 0 && this.cell[k] === Cell.Empty) {
      const far = this.at(x + 2 * d, y);
      if (far < 0 || this.cell[far] !== Cell.Puddle) this.move(i, k);
    }
  }

  /**
   * Draw every live cell with `plot` (the scene's pen). A raindrop draws its streak above it; a puddle catches the
   * light in a slow shimmer; matter about to melt or dry thins out in a dither.
   */
  draw(plot: (colour: PixelColour, x: number, y: number) => void): void {
    if (this.live === 0) return;
    const { width: w } = this;
    const n = this.cell.length;
    for (let i = 0; i < n; i++) {
      const c = this.cell[i];
      if (c === Cell.Empty) continue;
      const x = i % w;
      const y = (i / w) | 0;
      const colour = this.colour[i] ?? 'PA';
      if (c === Cell.Drop) {
        const side = this.sideChance[i] > 0 ? 1 : this.sideChance[i] < 0 ? -1 : 0;
        plot(colour, x, y);
        plot('S1', x - side, y - 1);
        plot('S0', x - side, y - 2);
        continue;
      }
      if (
        (c === Cell.Snow || c === Cell.Puddle || c === Cell.Litter) &&
        this.life[i] < 32 &&
        ((x + y * 3 + this.life[i]) & 3) === 0
      )
        continue;
      if (c === Cell.Puddle) {
        plot(((x + (this.tick >> 3)) & 7) === 0 ? 'PA' : colour, x, y);
        continue;
      }
      plot(colour, x, y);
    }
  }
}
