import type { RelicId, RunState, Tile } from './contracts';
import { countRelicUse, recordRelicTrigger } from './relic-trigger-log';
import { runNonNegativeInteger } from './run-number-guards';

/**
 * **The relic pool's hook shape** (rules 114, ST-4 of `docs/product/STORE_TRAITS_REDESIGN_2026-11-27.md`).
 *
 * A leaf: the types every family module (`relic-pool-trait.ts`, `relic-pool-board.ts`, `relic-pool-risk.ts`) writes its
 * relics against, and the few helpers they share. It imports no rules module, so a family module can import it without
 * a cycle; `relic-pool-rules.ts` imports the families and dispatches.
 *
 * A hook is called only for a relic the run holds, on rules 114 and later, once the relic is in its family's ready
 * list (`relic-pool-rules.ts` does the gating, never the hook). A hook that has nothing to do returns the run it was
 * given, the same object: a refused flip must stay untouched (`flip-tile-transition.ts`).
 */

/** A matched pair, as the match seam saw it (`board-turn-transition.ts`). */
export interface PoolMatchContext {
    /** The run the turn began on. */
    readonly before: RunState;
    /** The two cards matched, as they lay before the turn (trait, suit and position on `before.board`). */
    readonly tiles: readonly [Tile, Tile];
    /** True when this match cleared the floor: the floor clear follows, and every light goes dark with it. */
    readonly clears: boolean;
    /** Links the pool added to this match's combo (`comboLinks`), so the relic that added them can count and show it. */
    readonly extraLinks: number;
    /** Rules 119: the pairs a kindling relic added to this match's pop (`chunk-break-rules.ts` `relicPop`), when any. */
    readonly relicPop?: { readonly id: RelicId; readonly pairs: number };
    /**
     * Rules 120: takes a pair off the board the way a bomb does (`board-power-actions.ts` `takePairOffBoard`), handed in by
     * the seam, since a relic module importing it would close an import cycle through `chunk-break-rules.ts` back to
     * `relic-pool-rules.ts` (in the browser: `POOL_RELICS` read before its initialisation). The Gravedigger's Spade digs with it.
     */
    readonly takePair?: (run: RunState, pairKey: string) => RunState;
}

/** A miss, as the miss bank saw it (`miss-bank.ts` `applyMissBudget`). */
export interface PoolMissContext {
    /** The run the turn began on (its combo and tier are the ones the miss broke). */
    readonly before: RunState;
    /** What the turn charged in tries before the pool (one; two on a Heavy card or a failed Gambit). */
    readonly chargedBase: number;
    /** What the miss will charge after the pool's `missCost` hooks. */
    readonly charged: number;
    /** True when a relic will forgive this miss whole (`relicMissWaiver`), so what it charges is never paid (Lead Apron). */
    readonly forgiven?: boolean;
}

/** A miss about to break the combo (`turn-mismatch-rules.ts`): the cards it turned and the streak it would end. */
export interface PoolComboBreakContext {
    readonly before: RunState;
    readonly tiles: readonly Tile[];
    readonly streak: number;
}

/** A flip (`flip-tile-transition.ts`): the card turned, and the run before it. */
export interface PoolFlipContext {
    readonly before: RunState;
    readonly tileId: string;
}

/** A peek (`board-power-actions.ts` `applyPeek`, rules 120): the card peeked at, and the run before it. */
export interface PoolPeekContext {
    readonly before: RunState;
    readonly tileId: string;
}

/** A chain that grew on a resolved turn (`miss-bank.ts`): links before and after the turn. */
export interface PoolChainContext {
    readonly before: RunState;
    readonly linksBefore: number;
    readonly linksAfter: number;
}

/** A Stasis lock a match set (`board-turn-transition.ts`): the index of the locked card on the board. */
export interface PoolStasisContext {
    readonly before: RunState;
    readonly lockedIndex: number;
}

/** The floor's transitions: `before` is the run on the far side of the stairs or the clear. */
export interface PoolFloorContext {
    readonly before: RunState;
}

/**
 * One relic's hooks. Every member is optional; a family module lists one entry per relic it owns. Run-to-run hooks
 * return the run (the same object when nothing changed); value hooks are pure and return the value, and the matching
 * run hook (`onMatch` for `comboLinks`, `onMiss` for `missCost`) counts the use and records the trigger.
 */
export interface RelicPoolHook {
    readonly id: RelicId;
    /** The most this relic's once-a-floor count (`relicUsesThisFloor`) may reach; the soak holds it (`run-soak.ts`). */
    readonly maxUsesPerFloor?: (run: RunState) => number;
    /** After a match has resolved, after the rules-109 relics (`applyRelicMatch`). Called on a clearing match too (`clears`). */
    readonly onMatch?: (run: RunState, ctx: PoolMatchContext) => RunState;
    /** Extra combo links a match adds (Conduit Lens, Keystone), added where the Anchor Chain's are. Pure. */
    readonly comboLinks?: (before: RunState, ctx: Omit<PoolMatchContext, 'extraLinks' | 'clears'>) => number;
    /** On a missed turn, before a relic forgives it and before the bank charges it. */
    readonly onMiss?: (run: RunState, ctx: PoolMissContext) => RunState;
    /**
     * A miss this relic forgives whole (Scout's Cord, rules 117): the run with the free miss counted and the trigger
     * recorded, or null to let it be charged. Asked before the rules-109 relics forgive it (`relicMissWaiver`).
     */
    readonly waiveMiss?: (before: RunState, after: RunState) => RunState | null;
    /** What a miss charges (Lead Apron): given what it charges so far, return the new figure (at least 1). Pure. */
    readonly missCost?: (before: RunState, after: RunState, charged: number) => number;
    /**
     * A miss about to break the combo (Echo Drum): return a run (with the use counted, the trigger recorded) to keep the
     * combo standing through this miss, or null to let it break. Decided before the void spew and the streak's reset.
     */
    readonly onComboBreak?: (run: RunState, ctx: PoolComboBreakContext) => RunState | null;
    /**
     * Whether two plain cards of one element pair on this run's turn although their pictures differ (Kinship Knot,
     * rules 123, built as 121): asked by the turn seam (`tilesMatchOnBoard`), which then re-keys the board as Element pairs does. Pure.
     */
    readonly kinPairs?: (run: RunState) => boolean;
    /** After a card is turned face up. */
    readonly onFlip?: (run: RunState, ctx: PoolFlipContext) => RunState;
    /** After a peek showed a card (Jeweler's Loupe, rules 120). */
    readonly onPeek?: (run: RunState, ctx: PoolPeekContext) => RunState;
    /** After a resolved turn grew the chain (Whisper Coin's fifth link), before the bank pays the rung. */
    readonly onChainLink?: (run: RunState, ctx: PoolChainContext) => RunState;
    /** After a match set a Stasis lock (Stasis Anchor). */
    readonly onStasisLock?: (run: RunState, ctx: PoolStasisContext) => RunState;
    /** As the next floor opens (status `memorize`), after its curio moved in. */
    readonly onFloorStart?: (run: RunState, ctx: PoolFloorContext) => RunState;
    /** On a floor clear, with `lastLevelResult` written (Clean Sweep reads `perfect`). */
    readonly onFloorClear?: (run: RunState, ctx: PoolFloorContext) => RunState;
}

/** A relic's own scratch state (`relicPoolFloorState`, `relicPoolRunState`): a count, cards, and a flag. */
export interface RelicPoolScratch {
    count?: number;
    tileIds?: string[];
    armed?: boolean;
}

type ScratchRun = Partial<Pick<RunState, 'relicPoolFloorState' | 'relicPoolRunState'>>;

/** The relic's scratch on this floor (reset on the stairs), or an empty one. */
export const poolFloorScratch = (run: ScratchRun, id: RelicId): RelicPoolScratch => run.relicPoolFloorState?.[id] ?? {};

/** The relic's scratch for the run (kept across floors), or an empty one. */
export const poolRunScratch = (run: ScratchRun, id: RelicId): RelicPoolScratch => run.relicPoolRunState?.[id] ?? {};

/** The run with the relic's floor scratch replaced. */
export const withPoolFloorScratch = <R extends ScratchRun>(run: R, id: RelicId, scratch: RelicPoolScratch): R => ({
    ...run,
    relicPoolFloorState: { ...run.relicPoolFloorState, [id]: scratch }
});

/** The run with the relic's run scratch replaced. */
export const withPoolRunScratch = <R extends ScratchRun>(run: R, id: RelicId, scratch: RelicPoolScratch): R => ({
    ...run,
    relicPoolRunState: { ...run.relicPoolRunState, [id]: scratch }
});

/** The run with `amount` gold paid by the relic, and the board told. Nothing at all for 0 or less. */
export const payPoolGold = <R extends Pick<RunState, 'gold'> & Partial<Pick<RunState, 'relicTriggers' | 'board' | 'relicUsesThisFloor'>>>(run: R, id: RelicId, amount: number): R => {
    const paid = runNonNegativeInteger(amount);
    return paid > 0 ? recordRelicTrigger({ ...run, gold: runNonNegativeInteger(run.gold ?? 0) + paid }, { id, effect: 'gold', amount: paid }) : run;
};

/**
 * The run with face-down cards lit by the relic until the next flip (the lantern's field, as the Hearts and the Candle
 * light), the board told. Only cards still hidden and not lit already; nothing at all when none are left.
 */
export const lightPoolCards = <R extends Pick<RunState, 'lanternLitTileIds'> & Partial<Pick<RunState, 'board' | 'relicTriggers' | 'relicUsesThisFloor'>>>(run: R, id: RelicId, tileIds: readonly string[], effect: 'light' | 'reveal' = 'light'): R => {
    const lit = new Set(run.lanternLitTileIds ?? []);
    const hidden = new Set((run.board?.tiles ?? []).filter((tile) => tile.state === 'hidden').map((tile) => tile.id));
    const fresh = [...new Set(tileIds)].filter((tileId) => hidden.has(tileId) && !lit.has(tileId));
    return fresh.length > 0 ? recordRelicTrigger({ ...run, lanternLitTileIds: [...lit, ...fresh] }, { id, effect, amount: fresh.length, tileIds: fresh }) : run;
};

/** The run with the relic's once-a-floor rule counted (re-exported so a family module needs one import). */
export { countRelicUse, recordRelicTrigger };
