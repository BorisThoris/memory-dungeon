/**
 * Where the seen-card mark sits on a card's back (Mark seen cards, `seenCards.ts`), in card-plane units (the card
 * is `CARD_PLANE_WIDTH` x `CARD_PLANE_HEIGHT`, 0.74 x 1.08).
 *
 * Held to the trait marks' Deck bar (`traitMarkLayout.ts`): at 1280x800 a floor-60 card is about 72 px wide
 * (97.5 px per card unit), so the mark spans at least 22 px and every stroke is at least 9 px thick.
 * The glyph is a tick: a shape no trait mark uses (they are pips and bars) and no element's back symbol (a wave,
 * a flower, a triangle, a diamond), so it reads without its colour and never suggests an element. It is one
 * neutral ivory on every card and says only "seen": never the face, the element or the pair.
 *
 * It sits in the back's upper-left corner (as the player sees it) on a dark disc: clear of the trait-lane rail
 * along the top edge, the inscribed trait's mark below the seal (`TRAIT_MARK_CENTER_Y.back`) and the element's
 * emblem in the middle. Its disc touches the corner ring a peek or a clump read puts on a card while the player aims
 * one; that ring lasts only the aim.
 */

/** Every stroke of the tick. */
export const SEEN_CARD_MARK_STROKE = 0.093;
/** The dark disc behind the tick, so it reads on any element's back. */
export const SEEN_CARD_MARK_PLATE_RADIUS = 0.15;
/** The mark's centre from the card's centre, as the player looks at the back. */
export const SEEN_CARD_MARK_CENTER = { x: -0.22, y: 0.285 } as const;
export const SEEN_CARD_MARK_COLOR = '#f4ecd8';

export interface SeenCardMarkStroke {
    /** Centre, from the mark's centre, as the player sees it. */
    readonly x: number;
    readonly y: number;
    readonly length: number;
    readonly thickness: number;
    /** Radians, counter-clockwise from the +x axis, as the player sees it. */
    readonly angle: number;
}

/** The tick's corner, from the mark's centre: low and left of centre, so the long stroke has room to rise. */
const TICK_CORNER = { x: -0.029, y: -0.056 } as const;
const SHORT_STROKE = { length: 0.09, angle: (3 * Math.PI) / 4 } as const;
const LONG_STROKE = { length: 0.19, angle: (52 * Math.PI) / 180 } as const;

/** A stroke from the tick's corner, reaching half a stroke past it so the two meet without a notch. */
const strokeFromCorner = ({ length, angle }: { length: number; angle: number }): SeenCardMarkStroke => {
    const overlap = SEEN_CARD_MARK_STROKE / 2;
    const reach = (length - overlap) / 2;
    return {
        x: TICK_CORNER.x + Math.cos(angle) * reach,
        y: TICK_CORNER.y + Math.sin(angle) * reach,
        length: length + overlap,
        thickness: SEEN_CARD_MARK_STROKE,
        angle
    };
};

export const seenCardMarkStrokes = (): SeenCardMarkStroke[] => [strokeFromCorner(SHORT_STROKE), strokeFromCorner(LONG_STROKE)];

/** The four corners of a stroke, as the player sees it. */
export const seenCardMarkStrokeCorners = ({ x, y, length, thickness, angle }: SeenCardMarkStroke): [number, number][] => {
    const along = [Math.cos(angle), Math.sin(angle)] as const;
    const across = [-Math.sin(angle), Math.cos(angle)] as const;
    return [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1]
    ].map(([a, b]) => [x + (along[0] * a! * length) / 2 + (across[0] * b! * thickness) / 2, y + (along[1] * a! * length) / 2 + (across[1] * b! * thickness) / 2]);
};

/** The tick's extent on its longer axis, in card units. */
export const seenCardMarkSpan = (): number => {
    const corners = seenCardMarkStrokes().flatMap(seenCardMarkStrokeCorners);
    const xs = corners.map(([x]) => x);
    const ys = corners.map(([, y]) => y);
    return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
};
