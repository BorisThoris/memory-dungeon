import { describe, expect, it } from 'vitest';
import { Matter, PowderSim, type PowderFate } from './powderSim';

const card = (w: number, h: number): number[][] => Array.from({ length: h }, () => Array.from({ length: w }, () => 20));

const count = (sim: PowderSim, m: Matter): number => sim.matter.reduce((n, v) => n + (v === m ? 1 : 0), 0);

const run = (fate: PowderFate, steps: number) => {
  const sim = new PowderSim(80, 80, 7);
  sim.stampCard(30, 10, card(12, 16), fate);
  const paper = count(sim, Matter.Paper);
  for (let i = 0; i < steps; i++) sim.step();
  return { sim, paper };
};

describe('powder sim', () => {
  it('burns a card away: fire eats the paper and leaves smoke and ash', () => {
    const { sim, paper } = run('burn', 90);
    expect(paper).toBeGreaterThan(150);
    expect(count(sim, Matter.Paper)).toBeLessThan(paper * 0.5);
    for (let i = 0; i < 600; i++) sim.step();
    expect(count(sim, Matter.Paper)).toBe(0);
  });

  it('liquefies a card from the top into water that pours down', () => {
    const { sim } = run('liquefy', 60);
    expect(count(sim, Matter.Water)).toBeGreaterThan(0);
    let lowest = 0;
    sim.matter.forEach((m, i) => {
      if (m === Matter.Water) lowest = Math.max(lowest, (i / sim.width) | 0);
    });
    expect(lowest).toBeGreaterThan(26);
  });

  it('crumbles a card into grit that piles on the floor', () => {
    const { sim } = run('crumble', 160);
    expect(count(sim, Matter.Paper)).toBe(0);
    const floorRow = sim.matter.subarray((sim.height - 1) * sim.width);
    expect(floorRow.filter((m) => m === Matter.Grit).length).toBeGreaterThan(5);
  });

  it('grows a card out into plant and leaves', () => {
    const { sim } = run('grow', 50);
    expect(count(sim, Matter.Plant) + count(sim, Matter.Leaf)).toBeGreaterThan(10);
  });

  it('empties again: everything that falls drains away', () => {
    const { sim } = run('liquefy', 2000);
    expect(sim.liveCells).toBe(0);
  });

  it('throws a pinch of an element at a point', () => {
    const sim = new PowderSim(40, 40, 3);
    sim.spray(20, 20, 'burn', 12);
    expect(sim.liveCells).toBeGreaterThan(5);
  });
});
