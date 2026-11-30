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
 *   ends it, so the win side outweighs the loss side. Measured (`yarn soak --relic-value`, 100 seeds, gifted): with the
 *   roster's one-gold loss it won 13:1 (informed-average) and 28:1 (informed-careful) - a loss nobody would notice - so
 *   a miss at Fever costs three, about 4:1 and 9:1, inside R10's "at least 3:1 to 4:1" and a stake a player feels.
 * - **Blood Price**: once a floor (`BLOOD_PRICE_PER_FLOOR`), a miss that breaks a combo (one link or more, and the combo
 *   falls) pays `BLOOD_PRICE_GOLD`. The roster's trigger, a miss at Sharp or better, paid back in a median 3 and 5 floors
 *   (R9: 2) and at Clean or better in 3 and 4: a player who remembers misses mostly before a combo forms. A trade, not a
 *   reason to miss: the miss still costs its life (a life on the shelf costs 20 gold at the Gate, 100 in Endless; Blood
 *   Price pays 3) and the combo, whose rungs the climb back only pays again. A miss a relic forgives (Tide Heart, Second
 *   Wind, the lives the Moss Heart, the Dial and the Purse hold) is paid too, since the pool answers a miss before a
 *   relic forgives it; those waivers expire at the stairs, so the once-a-floor cap is what keeps them from each being
 *   sold for 3 gold: at most 3 gold a floor, for a combo broken on purpose.
 * - **Mend Thread**: once a floor, the first match after a miss (`MEND_THREAD_MISSES` on the floor) gives a life back
 *   (`MEND_THREAD_LIVES`); never past the bank's cap: on a full bank (nothing lost to give back) it waits for the next
 *   match. The roster's "three misses in a row" came about once a run (ever paid in 52-61% of gifted runs, median payback
 *   9-11 floors against R9's 2), two in a row in a median 5, the floor's second miss in 4: a player who remembers
 *   misses on about every other floor (Second Wind, on the first miss, pays in 2). It is not Second Wind: the life comes
 *   back on the match after, so it never saves the miss that would end the run. A miss a relic forgives
 *   (`PoolMissContext.forgiven`: Second Wind, Tide Heart, a held life) does not count: it cost no life, and counting it
 *   let a free miss and a match bank one. The match arms it (`onMatch`); the
 *   miss bank pays it on the same turn (`mendThreadLife`, called by `miss-bank.ts`, which this module cannot import:
 *   `relic-pool-rules.ts` imports this one at load).
 * - **Clean Sweep**: a floor cleared without a miss (`lastLevelResult.perfect`) pays `CLEAN_SWEEP_GOLD`.
 *
 * Gated by `relic-pool-rules.ts` (rules 114, ready, held); never a value import of it from here.
 */

/** Gold a Hot Streak match pays, made with the combo at Fever. */
export const HOT_STREAK_MATCH_GOLD = 1;
/** Gold a Hot Streak miss costs, made with the combo at Fever (never below an empty purse). */
export const HOT_STREAK_MISS_GOLD = 3;
/** Gold a Blood Price miss pays, made breaking a combo. */
export const BLOOD_PRICE_GOLD = 3;
/** Blood Price misses paid a floor: once, so the waivers that expire at the stairs cannot each be sold for gold. */
export const BLOOD_PRICE_PER_FLOOR = 1;
/** Misses on a floor before the Mend Thread's next match gives a life back. */
export const MEND_THREAD_MISSES = 1;
/** Lives the Mend Thread gives back a floor. */
export const MEND_THREAD_LIVES = 1;
/** Gold a floor cleared without a miss pays under the Clean Sweep. */
export const CLEAN_SWEEP_GOLD = 3;

const atFever = (run: RunState): boolean => runChainTier(run) === 'fever';
/** A miss broke a combo: one stood as the turn began, and it fell (a relic that keeps the combo standing, nothing broke). */
export const brokeCombo = (before: RunState, after: RunState): boolean =>
    runNonNegativeInteger(before.stats?.currentStreak) > 0 && runNonNegativeInteger(after.stats?.currentStreak) < runNonNegativeInteger(before.stats?.currentStreak);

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
    maxUsesPerFloor: () => BLOOD_PRICE_PER_FLOOR,
    onMiss: (run, { before }) =>
        brokeCombo(before, run) && relicUsesThisFloor(run, 'blood_price') < BLOOD_PRICE_PER_FLOOR ? countRelicUse(payPoolGold(run, 'blood_price', BLOOD_PRICE_GOLD), 'blood_price') : run
};

// ---- Mend Thread ----

/** The Mend Thread's misses on this floor, and whether a match has armed its life. */
export const mendThreadState = (run: Partial<Pick<RunState, 'relicPoolFloorState'>>): { misses: number; armed: boolean } => {
    const scratch = poolFloorScratch(run, 'mend_thread');
    return { misses: runNonNegativeInteger(scratch.count), armed: scratch.armed === true };
};

const MEND_THREAD: RelicPoolHook = {
    id: 'mend_thread',
    maxUsesPerFloor: () => MEND_THREAD_LIVES,
    // A miss a relic forgives (Second Wind, Tide Heart, a held life) cost no life, so it gives the thread nothing to mend.
    onMiss: (run, { forgiven }) => (forgiven ? run : withPoolFloorScratch(run, 'mend_thread', { count: mendThreadState(run).misses + 1 })),
    onMatch: (run) => {
        const { misses } = mendThreadState(run);
        return misses >= MEND_THREAD_MISSES && relicUsesThisFloor(run, 'mend_thread') < MEND_THREAD_LIVES ? withPoolFloorScratch(run, 'mend_thread', { count: misses, armed: true }) : run;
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
 * back, its use counted and the board told; on a full bank nothing is given and nothing spent, and the next match arms
 * it again. Only a live hook arms it, so this needs no gating of its own; the run as it was when nothing is owed.
 */
export const mendThreadLife = <R extends RunState>(run: R, bank: PoolBank<R>): R => {
    const { misses, armed } = mendThreadState(run);
    if (!armed) return run;
    const settled = withPoolFloorScratch(run, 'mend_thread', { count: misses });
    const left = bank.left(settled);
    if (left == null || left >= bank.cap(settled)) return settled;
    return countRelicUse(recordRelicTrigger(bank.grant(settled), { id: 'mend_thread', effect: 'life', amount: MEND_THREAD_LIVES }), 'mend_thread');
};

// ---- Clean Sweep ----

const CLEAN_SWEEP: RelicPoolHook = {
    id: 'clean_sweep',
    onFloorClear: (run) => (run.lastLevelResult?.perfect === true ? payPoolGold(run, 'clean_sweep', CLEAN_SWEEP_GOLD) : run)
};

/**
 * The relics of this family that ship: shelved from rules 114, their hooks live. Rules 114 ships nine of the pool's twenty.
 * Clean Sweep is built but held back: the R7 flags measured it useless or negative, or it diluted the store's gain. In
 * 200-seed store ablations (store on minus off, in floors, for the informed-average player, at seed bases 31337 / 1000003),
 * all twenty ready gained +3.04 / +3.36 against +4.63 / +4.55 with the price bump alone, and the nine shipped +4.10 / +4.98.
 * `RELIC_POOL_READY` is not version-gated: readying a held-back relic later changes rules-114 shelves, so it needs a
 * rules-version gate of its own.
 */
export const RISK_POOL_READY: readonly RelicId[] = ['hot_streak', 'blood_price', 'mend_thread'];

/** One entry per relic of this family, keyed by its id. */
export const RISK_POOL_HOOKS: readonly RelicPoolHook[] = [HOT_STREAK, BLOOD_PRICE, MEND_THREAD, CLEAN_SWEEP];
