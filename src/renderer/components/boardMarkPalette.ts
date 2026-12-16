import { ANCHOR_MARK_COLOR } from './tileBoardReadability';
import { FINDABLE_MARKER_COLOR } from './findableMarkerColor';
import { RENDERER_THEME } from '../styles/theme';

/**
 * The small marks a card wears for a state the player must tell apart, with the colour and the
 * shape each one draws in. The board reads its colours from here and so does the colour-clarity
 * gate (`colourClarity.test.ts`), so a colour changed here is measured.
 *
 * `shape` is what a player who cannot see the colour still has. Two marks in the same `slot` with
 * the same `shape` are told apart by colour alone, and the gate holds that pair to the colour-only
 * threshold under every simulated colour vision, whether or not the two can be on one card: a
 * player compares one card's mark with another's.
 */
export type BoardMarkShape = 'ring' | 'dashed-ring' | 'diamond' | 'triangle' | 'square' | 'disc' | 'pin';
/** Where on the card, as the player sees it: the back's corners, or `face-…` on a face-up card. */
export type BoardMarkSlot = 'upper-left' | 'upper-right' | 'lower-right' | 'top-centre' | 'bottom-centre' | 'face-upper-right';

export interface BoardMark {
    readonly color: string;
    readonly opacity: number;
    readonly shape: BoardMarkShape;
    readonly slot: BoardMarkSlot;
}

export const BOARD_MARKS = {
    /** Shifting spotlight: the ward costs. A triangle pointing down, unlike the ember rune (2026-12-10). */
    spotlightWard: { color: '#ff7a6a', opacity: 0.88, shape: 'triangle', slot: 'upper-left' },
    /** Shifting spotlight: the bounty pays. */
    spotlightBounty: { color: '#5ee0c8', opacity: 0.88, shape: 'ring', slot: 'lower-right' },
    /** N-back anchor's marked card. A square (2026-12-10): as a ring it was dE00 3.2 from the clump read's for a tritanope. */
    anchor: { color: ANCHOR_MARK_COLOR, opacity: 0.9, shape: 'square', slot: 'upper-left' },
    clump: { color: '#7de8b8', opacity: 0.9, shape: 'ring', slot: 'upper-left' },
    /**
     * The next card of a clump read: the read's ring broken into dashes (2026-12-16), so it no longer
     * differs from the read by its faintness alone; still 3:1 on every back (was 0.34, 2.1:1 on bone).
     */
    clumpNext: { color: '#7de8b8', opacity: 0.7, shape: 'dashed-ring', slot: 'upper-left' },
    /**
     * A pickup is on the face only (`player-visible-board.ts`): its mark shows once the card is turned.
     * The shard's is a diamond and the Curio's a ring (2026-12-16, `FINDABLE_MARK_SHAPE`).
     */
    shardPickup: { color: FINDABLE_MARKER_COLOR.meteor_shard, opacity: 0.95, shape: 'diamond', slot: 'face-upper-right' },
    curioPickup: { color: FINDABLE_MARKER_COLOR.curio, opacity: 0.95, shape: 'ring', slot: 'face-upper-right' },
    peek: { color: '#59b4d9', opacity: 0.9, shape: 'ring', slot: 'upper-right' },
    /** Sticky fingers' locked slot, beside the padlock `cardStatusPaint` draws. Lighter than the old #c65a28, 2.1:1 on bone. */
    stickyLock: { color: '#ec8048', opacity: 0.88, shape: 'ring', slot: 'upper-right' },
    pinTarget: { color: '#e8c878', opacity: 0.88, shape: 'ring', slot: 'bottom-centre' },
    swapTarget: { color: '#5dd6ff', opacity: 0.9, shape: 'ring', slot: 'top-centre' },
    swapOrigin: { color: '#f2f9ff', opacity: 0.96, shape: 'disc', slot: 'top-centre' },
    /** A pinned face-down card (2026-12-10): it had only a warm tint before, dE00 2.9 on the ember back. */
    pinned: { color: '#f2d39d', opacity: 0.96, shape: 'pin', slot: 'upper-right' }
} as const satisfies Record<string, BoardMark>;

export type BoardMarkId = keyof typeof BOARD_MARKS;

/** The dark plate a seen or pinned mark sits on, so it reads on every element's back. */
export const BOARD_MARK_PLATE = { color: '#07060b', opacity: 0.8 } as const;

/** Match, mismatch and Gambit's neutral rim. Never alone: a match leaves the board, a miss turns back. */
export const RESOLVE_RIM_COLORS = {
    match: RENDERER_THEME.colors.emeraldBright,
    mismatch: RENDERER_THEME.colors.danger,
    gambit: RENDERER_THEME.colors.cyanBright
} as const;

/** The face-down card's tint while pinned; kept, now beside the pin mark. */
export const PINNED_BACK_TINT = '#d4b870';
