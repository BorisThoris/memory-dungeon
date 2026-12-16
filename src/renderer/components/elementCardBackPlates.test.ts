import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TILE_SUITS } from '../../shared/tile-suit-rules';
import { ELEMENT_CARD_BACK_BASE } from './elementCardBackPalette';

/**
 * The element backs' painted plates (batch I of the authored-assets plan) keep each element's colour: the colour-clarity
 * gate (`colourClarity.test.ts`) reads every mark against `ELEMENT_CARD_BACK_BASE`, so a plate whose mean wandered off
 * its body colour would make that gate measure a ground no player sees. `element-back-export.py` holds each plate's mean
 * on the body colour and records what it measured on the written WebP in the picks file; this holds it there.
 */
const picks = JSON.parse(readFileSync(resolve(process.cwd(), 'scripts/card-pipeline/element-backs.zimage.picks.json'), 'utf-8')) as {
    measured: Record<string, string>;
};

const rgb = (hex: string): number[] => [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16));

describe('element card-back plates', () => {
    it('every element has a plate whose mean sits on its body colour', () => {
        for (const suit of TILE_SUITS) {
            const measured = picks.measured[suit];
            expect(measured, suit).toMatch(/^#[0-9a-f]{6}$/u);
            const body = rgb(ELEMENT_CARD_BACK_BASE[suit]);
            rgb(measured!).forEach((channel, index) => expect(Math.abs(channel - body[index]!), `${suit} channel ${index}`).toBeLessThanOrEqual(4));
        }
    });
});
