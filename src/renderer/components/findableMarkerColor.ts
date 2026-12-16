import type { FindableKind } from '../../shared/contracts';

/**
 * Each pickup's colour on the card: the glint cyan, the meteor shard amber, the Curio violet
 * (`curio-rules.ts`) - the colour loot games give the stranger finds. The corner glyph, the ring
 * around a shard or a Curio and the back's faint tint all read it from here.
 */
export const FINDABLE_MARKER_COLOR: Readonly<Record<FindableKind, string>> = {
    score_glint: '#87eafa',
    meteor_shard: '#ffb561',
    curio: '#c58bff'
};

/** The faint tint a pickup lends a face-down card's back. */
export const FINDABLE_BACK_TINT: Readonly<Record<FindableKind, string>> = {
    score_glint: '#5ee0c8',
    meteor_shard: '#ffb561',
    curio: '#b07bff'
};

/** Pickups that wear a ring on both faces: the ones that put an item in the player's hand. */
export const findableWearsRing = (kind: FindableKind | undefined): kind is 'meteor_shard' | 'curio' =>
    kind === 'meteor_shard' || kind === 'curio';

/**
 * Each pickup's own silhouette (colour alternatives, 2026-12-16): seen from a distance a pickup was
 * one dot whose colour alone said which it was. Now the glint is a four-point sparkle, the meteor
 * shard a diamond (a cut stone) and the Curio a round ring, so a player who cannot tell the colours
 * apart still can. The distant card paints them (`traceFindableMarkPath`); on a near card the shard
 * wears a diamond outline and the Curio the round ring (`TileBezel.tsx`), and a glint wears neither.
 */
export type FindableMarkShape = 'sparkle' | 'diamond' | 'ring';

export const FINDABLE_MARK_SHAPE: Readonly<Record<FindableKind, FindableMarkShape>> = {
    score_glint: 'sparkle',
    meteor_shard: 'diamond',
    curio: 'ring'
};

/**
 * Traces a pickup's silhouette at (x, y), `r` from its centre to its farthest point, for a fill. The
 * ring is traced as two circles, so `fill('evenodd')` leaves its middle open.
 */
export const traceFindableMarkPath = (
    context: Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'arc' | 'closePath'>,
    kind: FindableKind,
    x: number,
    y: number,
    r: number
): void => {
    const shape = FINDABLE_MARK_SHAPE[kind];
    context.beginPath();
    if (shape === 'sparkle') {
        // Four long points and four short waists: a glint's star, concave where the others are not.
        const waist = r * 0.3;
        for (let i = 0; i < 8; i += 1) {
            const angle = -Math.PI / 2 + (i * Math.PI) / 4;
            const reach = i % 2 === 0 ? r : waist;
            const px = x + Math.cos(angle) * reach;
            const py = y + Math.sin(angle) * reach;
            if (i === 0) context.moveTo(px, py);
            else context.lineTo(px, py);
        }
        context.closePath();
        return;
    }
    if (shape === 'diamond') {
        // Taller than wide, like a cut stone, so it is not read as the anchor's square turned.
        context.moveTo(x, y - r);
        context.lineTo(x + r * 0.68, y);
        context.lineTo(x, y + r);
        context.lineTo(x - r * 0.68, y);
        context.closePath();
        return;
    }
    context.arc(x, y, r * 0.86, 0, Math.PI * 2);
    context.closePath();
    context.moveTo(x + r * 0.42, y);
    context.arc(x, y, r * 0.42, 0, Math.PI * 2, true);
    context.closePath();
};
