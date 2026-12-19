import { describe, expect, it } from 'vitest';
import { Cell, SceneWeather, SETTLED_CAP } from './sceneWeather';

const count = (w: SceneWeather, c: Cell): number => w.cell.reduce((n, v) => n + (v === c ? 1 : 0), 0);
const lowest = (w: SceneWeather, c: Cell): number => {
  let y = -1;
  w.cell.forEach((v, i) => {
    if (v === c) y = Math.max(y, Math.floor(i / w.width));
  });
  return y;
};

describe('scene weather', () => {
  it('lets snow settle on the floor and pile up before it melts', () => {
    const w = new SceneWeather(320, 180, 3);
    for (let s = 0; s < 400; s++) {
      for (let k = 0; k < 6; k++) w.flake(40 + ((s * 13 + k * 37) % 240), 0, 0.8, 0.1, 'PA');
      w.step();
    }
    expect(count(w, Cell.Snow)).toBeGreaterThan(300);
    expect(lowest(w, Cell.Snow)).toBeGreaterThanOrEqual(112);
    for (let s = 0; s < 400 && count(w, Cell.Flake) > 0; s++) w.step();
    expect(count(w, Cell.Flake)).toBe(0);
    const settled = w.settledCells;
    for (let s = 0; s < 1000; s++) w.step();
    expect(w.settledCells).toBeLessThan(settled * 0.8);
    for (let s = 0; s < 1000; s++) w.step();
    expect(w.liveCells).toBe(0);
  });

  it('turns rain into puddles on the floor that dry', () => {
    const w = new SceneWeather(320, 180, 5);
    for (let s = 0; s < 60; s++) {
      for (let k = 0; k < 4; k++) w.drop(20 + ((s * 29 + k * 71) % 280), 0, 4.5, -0.9, 'S1');
      w.step();
    }
    expect(count(w, Cell.Puddle)).toBeGreaterThan(40);
    expect(count(w, Cell.Drop)).toBeGreaterThan(0);
    for (let s = 0; s < 800; s++) w.step();
    expect(w.liveCells).toBe(0);
  });

  it('keeps a crowded room under its cap by melting faster', () => {
    const w = new SceneWeather(320, 180, 9);
    for (let s = 0; s < 1500; s++) {
      for (let k = 0; k < 20; k++) w.flake((s * 7 + k * 17) % 320, 0, 1, 0, 'PA');
      w.step();
    }
    expect(w.settledCells).toBeLessThan(SETTLED_CAP * 1.5);
  });
});
