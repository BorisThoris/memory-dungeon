import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { spriteProblems } from './pixelSprites';
import { PIXEL_SPRITE_SETS } from './sprites';

const UI = join(__dirname, '../assets/ui');

describe('hand-drawn pixel sprites', () => {
  it('draws every painted UI picture: one sprite per painting, no strays', () => {
    for (const [set, sprites] of Object.entries(PIXEL_SPRITE_SETS)) {
      const painted = readdirSync(join(UI, set))
        .filter((f) => f.endsWith('.webp'))
        .map((f) => f.replace(/\.webp$/u, '').replace(/^[a-z]+-/u, ''))
        .sort();
      expect(Object.keys(sprites).sort(), set).toEqual(painted);
    }
  });

  it('keeps every sprite well formed: even rows, every pixel a kit colour', () => {
    const problems = Object.entries(PIXEL_SPRITE_SETS).flatMap(([set, sprites]) =>
      Object.entries(sprites).flatMap(([id, sprite]) => spriteProblems(sprite).map((p) => `${set}/${id}: ${p}`))
    );
    expect(problems).toEqual([]);
  });

  it('draws icons at 24x24 and doors at 36x50', () => {
    for (const [set, sprites] of Object.entries(PIXEL_SPRITE_SETS))
      for (const [id, sprite] of Object.entries(sprites)) {
        const size = [sprite.rows[0].length, sprite.rows.length];
        expect(size, `${set}/${id}`).toEqual(set === 'doors' ? [36, 50] : [24, 24]);
      }
  });
});
