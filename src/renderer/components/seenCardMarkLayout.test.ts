import { describe, expect, it } from 'vitest';
import { CARD_PLANE_HEIGHT, CARD_PLANE_WIDTH } from './tileShatter';
import { TRAIT_MARK_CENTER_Y, TRAIT_MARK_PLATE } from './traitMarkLayout';
import {
    SEEN_CARD_MARK_CENTER,
    SEEN_CARD_MARK_PLATE_RADIUS,
    seenCardMarkSpan,
    seenCardMarkStrokeCorners,
    seenCardMarkStrokes
} from './seenCardMarkLayout';

/** Pixels per card-plane unit on the Deck bar's reference card: a floor-60 card at 1280x800 (`traitMarkLayout.ts`). */
const DECK_PX_PER_CARD_UNIT = 97.5;
/** The trait-lane rail along the back's top edge (`TileBoardReadabilityMarkers`: 0.26 x 0.026 at 0.39 of the height). */
const RAIL = { halfWidth: 0.13, bottom: CARD_PLANE_HEIGHT * 0.39 - 0.013 } as const;

describe('the seen-card mark layout', () => {
    it('meets the Deck bar the trait marks meet: 22 px long, 9 px strokes, on a floor-60 card at 1280x800', () => {
        expect(seenCardMarkSpan() * DECK_PX_PER_CARD_UNIT).toBeGreaterThanOrEqual(22);
        for (const stroke of seenCardMarkStrokes()) expect(stroke.thickness * DECK_PX_PER_CARD_UNIT).toBeGreaterThanOrEqual(9);
    });

    it('keeps the tick on its disc and the disc on the card, clear of the rail, the inscribed mark and the emblem', () => {
        for (const [x, y] of seenCardMarkStrokes().flatMap(seenCardMarkStrokeCorners)) {
            expect(Math.hypot(x, y)).toBeLessThanOrEqual(SEEN_CARD_MARK_PLATE_RADIUS);
        }
        const { x, y } = SEEN_CARD_MARK_CENTER;
        const r = SEEN_CARD_MARK_PLATE_RADIUS;
        expect(Math.abs(x) + r).toBeLessThanOrEqual(CARD_PLANE_WIDTH / 2);
        expect(y + r).toBeLessThanOrEqual(CARD_PLANE_HEIGHT / 2);
        // The rail: the disc's nearest point to the rail's box is outside the disc.
        const nearX = Math.max(-RAIL.halfWidth, Math.min(x, RAIL.halfWidth));
        const nearY = Math.max(RAIL.bottom, y);
        expect(Math.hypot(x - nearX, y - nearY)).toBeGreaterThanOrEqual(r);
        // The inscribed trait's plate below the seal.
        expect(y - r).toBeGreaterThan(TRAIT_MARK_CENTER_Y.back + TRAIT_MARK_PLATE.height / 2);
        // The element's emblem, about 0.19 around the card's centre.
        expect(Math.hypot(x, y) - r).toBeGreaterThanOrEqual(0.19);
    });
});
