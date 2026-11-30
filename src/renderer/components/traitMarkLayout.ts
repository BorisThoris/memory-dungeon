/**
 * Where a trait mark's glyphs sit on a card, in card-plane units (the card is
 * `CARD_PLANE_WIDTH` x `CARD_PLANE_HEIGHT`, 0.74 x 1.08).
 *
 * ST-5 of the store redesign (`docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`): the marks have
 * to read on a Steam Deck, a 1280x800 panel on a 7-inch screen (about 215 px per inch). The bar,
 * held by `e2e/ui-fit-contract.spec.ts` at the Descent's densest board (floor 60):
 *
 * - the whole mark spans at least 22 px on its long side: 0.1 inch on the Deck, about 22 arcminutes
 *   at a 40 cm handheld distance, the preferred character height in ANSI/HFES 100-2007 (16 is
 *   that standard's minimum);
 * - every glyph is at least 9 px on its short side, Valve's smallest text size for a Deck
 *   Verified game, so no part of a mark is finer than the smallest text the platform accepts;
 * - glyphs stand at least 4 px apart, so one, two and three count apart.
 *
 * A floor-60 card measured 72 px wide at 1280x800 (97.5 px per card unit), so the numbers
 * below carry a small margin over 22, 9 and 4 px there. A one-glyph mark (Conduit's dot,
 * Stasis's bar) is the mark, so it is drawn the full height; Echo's two dots share the width.
 *
 * The mark sits on a dark plate in the lower part of the card, below the face art's frame (which
 * ends about 0.19 below the centre) and clear of the number badge, the trait preview (top) and the
 * findable pip (bottom right).
 */
import type { TraitMarkSignature } from '../../shared/tile-trait-marks';
import { traitMarkOffsets } from '../../shared/tile-trait-marks';

/** The height every mark is drawn at: a bar's length, a lone dot's diameter. */
export const TRAIT_MARK_HEIGHT = 0.25;
/** A bar's thickness. */
export const TRAIT_MARK_BAR_WIDTH = 0.105;
/** The space between two glyphs. */
export const TRAIT_MARK_GAP = 0.05;
/** Echo's two dots: smaller than a lone dot so the pair fits the plate. */
export const TRAIT_MARK_PAIRED_PIP_DIAMETER = 0.17;
/** The dark plate behind the glyphs, so they read on any face art and any back. */
export const TRAIT_MARK_PLATE = { width: 0.5, height: 0.29 } as const;
/** Centre of the mark below the card's centre: on the face (below the art) and on the back (below the seal). */
export const TRAIT_MARK_CENTER_Y = { face: -0.345, back: -0.37 } as const;

export interface TraitMarkGlyphLayout {
    readonly shape: 'pip' | 'bar';
    /** Centre, relative to the mark's centre. */
    readonly x: number;
    readonly width: number;
    readonly height: number;
}

export const traitMarkGlyphLayout = ({ count, shape }: TraitMarkSignature): TraitMarkGlyphLayout[] => {
    if (shape === 'bar') {
        return traitMarkOffsets(count, TRAIT_MARK_BAR_WIDTH + TRAIT_MARK_GAP).map((x) => ({
            shape,
            x,
            width: TRAIT_MARK_BAR_WIDTH,
            height: TRAIT_MARK_HEIGHT
        }));
    }
    const diameter = count === 1 ? TRAIT_MARK_HEIGHT : TRAIT_MARK_PAIRED_PIP_DIAMETER;
    return traitMarkOffsets(count, diameter + TRAIT_MARK_GAP).map((x) => ({ shape, x, width: diameter, height: diameter }));
};
