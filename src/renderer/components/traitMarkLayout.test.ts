import { describe, expect, it } from 'vitest';
import { TILE_TRAIT_MARKS } from '../../shared/tile-trait-marks';
import { CARD_PLANE_HEIGHT, CARD_PLANE_WIDTH } from './tileShatter';
import {
    TRAIT_MARK_CENTER_Y,
    TRAIT_MARK_GAP,
    TRAIT_MARK_PLATE,
    traitMarkGlyphLayout
} from './traitMarkLayout';

/** The Deck's densest board measured 97.5 px per card unit at 1280x800 (floor 60); the e2e fit contract checks the drawn marks. */
const DECK_FLOOR_60_PX_PER_UNIT = 97.5;

describe('traitMarkLayout', () => {
    it('draws each trait its count of glyphs in its shape', () => {
        for (const mark of Object.values(TILE_TRAIT_MARKS)) {
            const glyphs = traitMarkGlyphLayout(mark);
            expect(glyphs).toHaveLength(mark.count);
            expect(new Set(glyphs.map((glyph) => glyph.shape))).toEqual(new Set([mark.shape]));
        }
    });

    it('keeps every mark inside its plate, and the plate inside the card', () => {
        for (const mark of Object.values(TILE_TRAIT_MARKS)) {
            for (const glyph of traitMarkGlyphLayout(mark)) {
                expect(Math.abs(glyph.x) + glyph.width / 2).toBeLessThanOrEqual(TRAIT_MARK_PLATE.width / 2);
                expect(glyph.height).toBeLessThanOrEqual(TRAIT_MARK_PLATE.height);
            }
        }
        for (const centre of Object.values(TRAIT_MARK_CENTER_Y)) {
            expect(centre - TRAIT_MARK_PLATE.height / 2).toBeGreaterThan(-CARD_PLANE_HEIGHT / 2);
        }
        expect(TRAIT_MARK_PLATE.width).toBeLessThan(CARD_PLANE_WIDTH);
        // Below the face art's frame, which ends about 0.19 under the card's centre.
        expect(TRAIT_MARK_CENTER_Y.face + TRAIT_MARK_PLATE.height / 2).toBeLessThanOrEqual(-0.19);
    });

    it('meets the 7-inch bar on the Deck by its own numbers (22 px mark, 9 px glyph, 4 px gap)', () => {
        const px = (units: number) => units * DECK_FLOOR_60_PX_PER_UNIT;
        expect(px(TRAIT_MARK_GAP)).toBeGreaterThanOrEqual(4);
        for (const mark of Object.values(TILE_TRAIT_MARKS)) {
            const glyphs = traitMarkGlyphLayout(mark);
            const left = Math.min(...glyphs.map((glyph) => glyph.x - glyph.width / 2));
            const right = Math.max(...glyphs.map((glyph) => glyph.x + glyph.width / 2));
            expect(px(Math.max(right - left, ...glyphs.map((glyph) => glyph.height)))).toBeGreaterThanOrEqual(22);
            for (const glyph of glyphs) {
                expect(px(Math.min(glyph.width, glyph.height))).toBeGreaterThanOrEqual(9);
            }
        }
    });
});
