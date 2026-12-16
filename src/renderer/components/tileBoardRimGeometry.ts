import { Path, RingGeometry, Shape, ShapeGeometry } from 'three';
import type { GraphicsQualityPreset } from '../../shared/contracts';
import { GAMEPLAY_BOARD_VISUALS } from './gameplayVisualConfig';
import { CARD_PLANE_HEIGHT, CARD_PLANE_WIDTH } from './tileShatter';

let curseRingSingleton: RingGeometry | null = null;
let findableCornerHaloSingleton: RingGeometry | null = null;
let findableCornerRingSingleton: RingGeometry | null = null;
let findableShardGlyphSingleton: RingGeometry | null = null;
let findableScoreGlyphSingleton: RingGeometry | null = null;

/** Shared curse ring — identical for every tile (`TileBoardScene`). */
export const getSharedCurseRingGeometry = (): RingGeometry => {
    if (!curseRingSingleton) {
        const maxR = Math.max(CARD_PLANE_WIDTH, CARD_PLANE_HEIGHT) * 0.48;
        curseRingSingleton = new RingGeometry(maxR * 0.86, maxR, 36);
    }
    return curseRingSingleton;
};

export const getSharedFindableCornerHaloGeometry = (): RingGeometry => {
    if (!findableCornerHaloSingleton) {
        findableCornerHaloSingleton = new RingGeometry(0.032, 0.048, 24);
    }
    return findableCornerHaloSingleton;
};

export const getSharedFindableCornerRingGeometry = (): RingGeometry => {
    if (!findableCornerRingSingleton) {
        findableCornerRingSingleton = new RingGeometry(0.02, 0.032, 22);
    }
    return findableCornerRingSingleton;
};

let wardTriangleSingleton: RingGeometry | null = null;
let anchorSquareSingleton: RingGeometry | null = null;

/**
 * Colour clarity (2026-12-10): the spotlight's ward, the anchor's mark and a clump read share the
 * back's upper-left corner, and as plain rings only their colour told them apart: the anchor's teal
 * and the clump read's mint were dE00 3.2 apart for a tritanope. The anchor is now a square and the
 * ward a triangle pointing down (the ember rune points up); the round ring stays with the clump
 * read. Sized so each outline covers about the round ring's area.
 */
export const getSharedWardTriangleGeometry = (): RingGeometry => {
    if (!wardTriangleSingleton) {
        // Point down: an upright outline would echo the ember rune's triangle on the same back.
        wardTriangleSingleton = new RingGeometry(0.026, 0.046, 3, 1, -Math.PI / 2);
    }
    return wardTriangleSingleton;
};

export const getSharedAnchorSquareGeometry = (): RingGeometry => {
    if (!anchorSquareSingleton) {
        anchorSquareSingleton = new RingGeometry(0.022, 0.038, 4, 1, Math.PI / 4);
    }
    return anchorSquareSingleton;
};

let findableShardDiamondSingleton: RingGeometry | null = null;
let clumpNextDashedRingSingleton: ShapeGeometry | null = null;

/**
 * The meteor shard's corner mark on a near card (colour alternatives, 2026-12-16): a diamond outline
 * where the Curio keeps the round ring, so the two are not told apart by colour alone. Four
 * segments from angle 0 put the corners up, down and to the sides.
 */
export const getSharedFindableShardDiamondGeometry = (): RingGeometry => {
    if (!findableShardDiamondSingleton) {
        findableShardDiamondSingleton = new RingGeometry(0.024, 0.04, 4, 1, 0);
    }
    return findableShardDiamondSingleton;
};

/** Dashes in the clump read's next-card ring. */
export const CLUMP_NEXT_DASHES = 6;

/**
 * The next card of a clump read (colour alternatives, 2026-12-16): the read's own ring broken into
 * dashes. It was the same ring as the read, told apart only by being fainter; a broken ring says
 * "this one next" in its shape. Same radii as the round ring, so it sits in the same corner.
 */
export const getSharedClumpNextDashedRingGeometry = (): ShapeGeometry => {
    if (!clumpNextDashedRingSingleton) {
        const inner = 0.02;
        const outer = 0.032;
        const step = (Math.PI * 2) / CLUMP_NEXT_DASHES;
        const dash = step * 0.55;
        const shapes: Shape[] = [];
        for (let i = 0; i < CLUMP_NEXT_DASHES; i += 1) {
            const start = Math.PI / 2 + i * step - dash / 2;
            const shape = new Shape();
            shape.absarc(0, 0, outer, start, start + dash, false);
            shape.absarc(0, 0, inner, start + dash, start, true);
            shape.closePath();
            shapes.push(shape);
        }
        clumpNextDashedRingSingleton = new ShapeGeometry(shapes, 4);
    }
    return clumpNextDashedRingSingleton;
};

export const getSharedFindableShardGlyphGeometry = (): RingGeometry => {
    if (!findableShardGlyphSingleton) {
        findableShardGlyphSingleton = new RingGeometry(0.006, 0.016, 4);
    }
    return findableShardGlyphSingleton;
};

export const getSharedFindableScoreGlyphGeometry = (): RingGeometry => {
    if (!findableScoreGlyphSingleton) {
        findableScoreGlyphSingleton = new RingGeometry(0.008, 0.016, 18);
    }
    return findableScoreGlyphSingleton;
};

/**
 * TBF-009: segment counts for circular rings (low = cheaper mesh).
 */
const getRimRingSegments = (quality: GraphicsQualityPreset): number => {
    switch (quality) {
        case 'low':
            return 28;
        case 'high':
            return 72;
        case 'medium':
        default:
            return 48;
    }
};

/** Crisp inner resolving ring — circular path (low / fallback). */
const createResolvingCrispRingGeometry = (quality: GraphicsQualityPreset): RingGeometry =>
    new RingGeometry(CARD_PLANE_WIDTH * 0.37, CARD_PLANE_WIDTH * 0.505, getRimRingSegments(quality));

/** Focus ring — slightly outside resolving inner. */
const createFocusRingGeometry = (quality: GraphicsQualityPreset): RingGeometry =>
    new RingGeometry(CARD_PLANE_WIDTH * 0.35, CARD_PLANE_WIDTH * 0.52, getRimRingSegments(quality));

/**
 * TBF-004: rounded-rect bezel ring (outer − inner), XY plane, centered.
 * Falls back to circular rings elsewhere when `useRoundedRim === false` (low quality).
 */
const roundRectContour = (ctx: Shape | Path, x: number, y: number, w: number, h: number, r: number): void => {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
};

/** Inner hole: clockwise (outer `roundRectContour` is CCW) so the annulus keeps correct face winding. */
const roundRectHoleContour = (ctx: Path, x: number, y: number, w: number, h: number, r: number): void => {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + w - radius, y);
    ctx.lineTo(x + radius, y);
    ctx.quadraticCurveTo(x, y, x, y + radius);
    ctx.lineTo(x, y + h - radius);
    ctx.quadraticCurveTo(x, y + h, x + radius, y + h);
    ctx.lineTo(x + w - radius, y + h);
    ctx.quadraticCurveTo(x + w, y + h, x + w, y + h - radius);
    ctx.lineTo(x + w, y + radius);
    ctx.quadraticCurveTo(x + w, y, x + w - radius, y);
};

const createRoundedRectBezelRingGeometry = (
    outerPad: number,
    innerPad: number,
    outerCorner: number,
    innerCorner: number
): ShapeGeometry => {
    const ow = CARD_PLANE_WIDTH + outerPad * 2;
    const oh = CARD_PLANE_HEIGHT + outerPad * 2;
    const iw = CARD_PLANE_WIDTH - innerPad * 2;
    const ih = CARD_PLANE_HEIGHT - innerPad * 2;
    const ox = -ow / 2;
    const oy = -oh / 2;
    const ix = -iw / 2;
    const iy = -ih / 2;

    const shape = new Shape();
    roundRectContour(shape, ox, oy, ow, oh, outerCorner);

    const hole = new Path();
    roundRectHoleContour(hole, ix, iy, iw, ih, innerCorner);
    shape.holes.push(hole);

    return new ShapeGeometry(shape);
};

/** Shared resolving rim: matches card silhouette better than a circle (medium+). */
let resolvingRoundedSingleton: ShapeGeometry | null = null;
let focusRoundedSingleton: ShapeGeometry | null = null;
let matchedRoundedSingleton: ShapeGeometry | null = null;
let auraRoundedSingleton: ShapeGeometry | null = null;
let arcaneGlowRoundedSingleton: ShapeGeometry | null = null;

export const getResolvingRoundedRectRingGeometry = (): ShapeGeometry => {
    if (!resolvingRoundedSingleton) {
        resolvingRoundedSingleton = createRoundedRectBezelRingGeometry(0.04, 0.02, 0.09, 0.085);
    }
    return resolvingRoundedSingleton;
};

export const getFocusRoundedRectRingGeometry = (): ShapeGeometry => {
    if (!focusRoundedSingleton) {
        focusRoundedSingleton = createRoundedRectBezelRingGeometry(0.045, 0.016, 0.095, 0.09);
    }
    return focusRoundedSingleton;
};

export const getMatchedRoundedRectRingGeometry = (): ShapeGeometry => {
    if (!matchedRoundedSingleton) {
        const geometry = GAMEPLAY_BOARD_VISUALS.matchedEdgeEffect.geometry;
        matchedRoundedSingleton = createRoundedRectBezelRingGeometry(
            geometry.outerPad,
            geometry.innerPad,
            geometry.outerCorner,
            geometry.innerCorner
        );
    }
    return matchedRoundedSingleton;
};

/** Flame envelope is wider than the separate, semantic trait-marker borders. */
export const getCardAuraGeometry = (): ShapeGeometry => {
    auraRoundedSingleton ??= createRoundedRectBezelRingGeometry(
        GAMEPLAY_BOARD_VISUALS.matchedEdgeEffect.auraOuterPad, 0.01, 0.24, 0.084);
    return auraRoundedSingleton;
};

export const getArcaneGlowRoundedRectRingGeometry = (): ShapeGeometry => {
    if (!arcaneGlowRoundedSingleton) {
        arcaneGlowRoundedSingleton = createRoundedRectBezelRingGeometry(0.06, 0.018, 0.108, 0.086);
    }
    return arcaneGlowRoundedSingleton;
};

const crispRingByQuality = new Map<GraphicsQualityPreset, RingGeometry>();
const focusRingByQuality = new Map<GraphicsQualityPreset, RingGeometry>();

/** One shared mesh per quality tier (many tiles reuse the same BufferGeometry). */
export const getSharedResolvingCrispRingGeometry = (quality: GraphicsQualityPreset): RingGeometry => {
    let g = crispRingByQuality.get(quality);
    if (!g) {
        g = createResolvingCrispRingGeometry(quality);
        crispRingByQuality.set(quality, g);
    }
    return g;
};

export const getSharedFocusRingGeometry = (quality: GraphicsQualityPreset): RingGeometry => {
    let g = focusRingByQuality.get(quality);
    if (!g) {
        g = createFocusRingGeometry(quality);
        focusRingByQuality.set(quality, g);
    }
    return g;
};
