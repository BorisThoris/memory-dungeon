import type { RelicId, RunState } from './contracts';
import { runChainTier } from './chain-tier-rules';
import type { RelicPoolHook } from './relic-pool-hooks';
import { countRelicUse, payPoolGold, poolFloorScratch, recordRelicTrigger, withPoolFloorScratch } from './relic-pool-hooks';
import { relicUsesThisFloor } from './relic-trigger-log';
import { runNonNegativeInteger } from './run-number-guards';

/**
 * **The relic pool, risk family** (rules 114, ST-4; owner: agent C of the roster): risk (Hot Streak, Blood Price),
 * recovery (Mend Thread) and greed (Clean Sweep). Each is one trigger, one effect and one number (the constants below),
 * and records a trigger chip whenever it acts. None changes what a floor deals, the slots or the miss bank's rules.
 *
 * - **Hot Streak** (a gamble, R10): a match made with the combo at Fever pays `HOT_STREAK_MATCH_GOLD`; a miss made at
 *   Fever costs `HOT_STREAK_MISS_GOLD`, never more than the purse holds. The tier is the one the turn began on (the
 *   combo the match added to, or the one the miss broke). The shelf offers it only on a streak
 *   (`RelicDesign.gamble.offeredOnStreak`, `poolRelicShelved`). A Fever run holds many matches for the one miss that
 *   ends it, so the win side outweighs the loss side; measured with `yarn soak --relic-value` (R10).
 * - **Blood Price**: a miss made with the combo at Sharp or better pays `BLOOD_PRICE_GOLD`. A trade, not a reason to
 *   miss: the miss still costs its life (a life on the shelf costs 20 gold at the Gate, 100 in Endless) and breaks the
 *   combo, so a deliberate miss sells a life for a seventh of its price or less.
 * - **Mend Thread**: the first match after `MEND_THREAD_MISSES` misses in a row gives a life back, once a floor
 *   (`MEND_THREAD_LIVES`); never past the bank's cap, and a full bank (nothing lost to give back) spends nothing.
 *   The match arms it (`onMatch`); the miss bank pays it on the same turn (`mendThreadLife`, called by `miss-bank.ts`,
 *   which this module cannot import: `relic-pool-rules.ts` imports this one at load).
 * - **Clean Sweep**: a floor cleared without a miss (`lastLevelResult.perfect`) pays `CLEAN_SWEEP_GOLD`.
 *
 * Gated by `relic-pool-rules.ts` (rules 114, ready, held); never a value import of it from here.
 */

/** Gold a Hot Streak match pays, made with the combo at Fever. */
export const HOT_STREAK_MATCH_GOLD = 1;
/** Gold a Hot Streak miss costs, made with the combo at Fever (never below an empty purse). */
export const HOT_STREAK_MISS_GOLD = 1;
/** Gold a Blood Price miss pays, made with the combo at Sharp or better. */
export const BLOOD_PRICE_GOLD = 3;
/** Misses in a row before the Mend Thread's next match gives a life back. */
export const MEND_THREAD_MISSES = 3;
/** Lives the Mend Thread gives back a floor. */
export const MEND_THREAD_LIVES = 1;
/** Gold a floor cleared without a miss pays under the Clean Sweep. */
export const CLEAN_SWEEP_GOLD = 3;

const atFever = (run: RunState): boolean => runChainTier(run) === 'fever';
const atSharp = (run: RunState): boolean => {
    const tier = runChainTier(run);
    return tier === 'sharp' || tier === 'fever';
};

// ---- Hot Streak ----

/** The run after a Hot Streak miss at Fever: up to `HOT_STREAK_MISS_GOLD` taken from the purse, and the board told what it took. */
export const hotStreakLoss = <R extends Pick<RunState, 'gold'> & Partial<Pick<RunState, 'relicTriggers' | 'board' | 'relicUsesThisFloor'>>>(run: R): R => {
    const taken = Math.min(HOT_STREAK_MISS_GOLD, runNonNegativeInteger(run.gold ?? 0));
    return taken > 0 ? recordRelicTrigger({ ...run, gold: runNonNegativeInteger(run.gold ?? 0) - taken }, { id: 'hot_streak', effect: 'loss', amount: taken }) : run;
};

const HOT_STREAK: RelicPoolHook = {
    id: 'hot_streak',
    onMatch: (run, { before }) => (atFever(before) ? payPoolGold(run, 'hot_streak', HOT_STREAK_MATCH_GOLD) : run),
    onMiss: (run, { before }) => (atFever(before) ? hotStreakLoss(run) : run)
};

// ---- Blood Price ----

const BLOOD_PRICE: RelicPoolHook = {
    id: 'blood_price',
    onMiss: (run, { before }) => (atSharp(before) ? payPoolGold(run, 'blood_price', BLOOD_PRICE_GOLD) : run)
};

// ---- Mend Thread ----

/** The Mend Thread's misses in a row on this floor (reset by a match), and whether a match has armed its life. */
export const mendThreadState = (run: Partial<Pick<RunState, 'relicPoolFloorState'>>): { misses: number; armed: boolean } => {
    const scratch = poolFloorScratch(run, 'mend_thread');
    return { misses: runNonNegativeInteger(scratch.count), armed: scratch.armed === true };
};

const MEND_THREAD: RelicPoolHook = {
    id: 'mend_thread',
    maxUsesPerFloor: () => MEND_THREAD_LIVES,
    onMiss: (run) => withPoolFloorScratch(run, 'mend_thread', { count: mendThreadState(run).misses + 1 }),
    onMatch: (run) => {
        const { misses } = mendThreadState(run);
        if (misses === 0) return run;
        const armed = misses >= MEND_THREAD_MISSES && relicUsesThisFloor(run, 'mend_thread') < MEND_THREAD_LIVES;
        return withPoolFloorScratch(run, 'mend_thread', armed ? { count: 0, armed: true } : { count: 0 });
    }
};

/** What the miss bank lends the Mend Thread: lives left, the cap, and the run with one life granted. */
export interface PoolBank<R> {
    readonly left: (run: R) => number | null;
    readonly cap: (run: R) => number;
    readonly grant: (run: R) => R;
}

/**
 * The life an armed Mend Thread owes, paid by the miss bank on the turn the match armed it (`miss-bank.ts`): one life
 * back, its use counted and the board told; on a full bank nothing is given and nothing spent. Only a live hook arms
 * it, so this needs no gating of its own; the run as it was when nothing is owed.
 */
export const mendThreadLife = <R extends RunState>(run: R, bank: PoolBank<R>): R => {
    if (!mendThreadState(run).armed) return run;
    const settled = withPoolFloorScratch(run, 'mend_thread', { count: 0 });
    const left = bank.left(settled);
    if (left == null || left >= bank.cap(settled)) return settled;
    return countRelicUse(recordRelicTrigger(bank.grant(settled), { id: 'mend_thread', effect: 'life', amount: MEND_THREAD_LIVES }), 'mend_thread');
};

// ---- Clean Sweep ----

const CLEAN_SWEEP: RelicPoolHook = {
    id: 'clean_sweep',
    onFloorClear: (run) => (run.lastLevelResult?.perfect === true ? payPoolGold(run, 'clean_sweep', CLEAN_SWEEP_GOLD) : run)
};

/** The relics of this family that ship: shelved from rules 114, their hooks live. */
export const RISK_POOL_READY: readonly RelicId[] = ['hot_streak', 'blood_price', 'mend_thread', 'clean_sweep'];

/** One entry per relic of this family, keyed by its id. */
export const RISK_POOL_HOOKS: readonly RelicPoolHook[] = [HOT_STREAK, BLOOD_PRICE, MEND_THREAD, CLEAN_SWEEP];
