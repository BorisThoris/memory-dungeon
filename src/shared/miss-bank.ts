import { DEPTH_OPENING_MISSES, depthHas } from './depth-rules';
import { snowballBankCapDelta } from './snowball-relic-rules';
import { misersVaultCatches, MISERS_VAULT_GOLD } from './relic-evolution-rules';
import { pairsForFloor } from './pair-curve';
import type { MissBankGrant, RunState } from './contracts';
import { clearResolveState } from './run-timer-rules';
import { runNonNegativeInteger } from './run-number-guards';
import { relicRank, gildedChainGold } from './run-relic-rules';
import { relicMissWaiver } from './relic-decide-rules';
import { applyLongLookMiss, recordDeepPocketsPaid } from './relic-rework-rules';
import { applyFrenzyDialChain, gamblersPurseExtraCost } from './relic-streak-rules';
import { onPoolChainLink, onPoolMiss, poolMissCost, poolMissWaiver } from './relic-pool-rules';
import { kinshipKnotLife } from './relic-pool-loom';
import { mendThreadLife } from './relic-pool-risk';
import { recordRelicTrigger } from './relic-trigger-log';

/**
 * The miss bank: the run's budget for being wrong, counted in misses - and, since 2026-09-24,
 * earned rather than granted, with a shelf life.
 *
 * Gen 183 took the lives out and put the run's ending on a turn ceiling; the ceiling became a
 * turn bank on 2026-09-23, and the same day the pop was capped and a floor started taking twice
 * the turns. Played, the bank read "17 left" on floor 4 - a count that folded the turns a floor
 * needs to be matched at all into the turns a player could waste, and so read as seventeen lives
 * for a floor of nine pairs. The player's verdict: undeserved, too safe, one or two a floor at
 * most. So the budget was denominated in the thing it is actually for: misses, three to open, two
 * a floor, four in hand.
 *
 * The next day the ask was sharper still: a miss should be *won* - by clearing a floor, or by a
 * chain - and what is won should last "the next level plus three levels from that round", not
 * forever. A flat deposit every floor is a subscription; a run that banks four by floor 3 and
 * keeps them to floor 30 has never once been asked to earn its life. So the bank is a ledger of
 * grants, each stamped with the floor it was earned on:
 *
 * - A run opens with `MISS_BANK_OPENING` misses, earned on floor 1.
 * - Clearing a floor earns `MISS_BANK_FLOOR_GRANT`, stamped with the floor cleared.
 * - Every `MISS_BANK_COMBO_RUNG` matches in a row on a floor earns one more, stamped with that
 *   floor and spendable at once - the chain is literally how many things in a row you remembered,
 *   and it is the one skill the game asks for, so it is the one way to buy life mid-floor.
 * - A grant earned on floor N is good through floor N + `MISS_BANK_LIFETIME_FLOORS` and gone on
 *   the floor after. A miss spends from the grant that would go first, so nothing a player earned
 *   is wasted while an older one sits unused.
 * - Never more than `MISS_BANK_CAP` in hand. A grant that would overflow it pushes the oldest out
 *   instead of being lost, so a long chain on a full bank still buys time: it refreshes the shelf.
 *
 * Measured on the scheduled floors with a perfect-memory player over twenty seeds (median floor
 * reached, runs capped at sixty; `yarn sim:survival`):
 *
 *   miss     3 / +2 flat / cap 4 (before)     3 / +1 a floor, +1 per 5-chain, 3-floor shelf
 *   10%      37                               45
 *   15%      21                               17
 *   20%      11                                6
 *   25%       9                                6
 *   35%       5                                4
 *
 * A careful player still goes deep, and now because the chains they hold keep the bank fed; a
 * sloppy one is out by floor eight, because the misses they took on floor 2 stopped being paid
 * for on floor 6. Nothing else about a miss changed: it still costs the chain, still counts a try
 * (rating) and a turn (par).
 *
 * A run built without a bank (a fixture, a census that holds the bank open) has no budget and
 * never ends this way; `missesLeft` reads it as `null`.
 */
export const MISS_BANK_OPENING = 3;
export const MISS_BANK_FLOOR_GRANT = 1;
export const MISS_BANK_COMBO_RUNG = 5;
export const MISS_BANK_LIFETIME_FLOORS = 3;
export const MISS_BANK_CAP = 4;

/**
 * DGE-032, rules 73: the bank grows with the floor. The owner set the bar (2026-10-21): at 15% misses
 * half of runs reach the Warden. A floor of twenty-four pairs costs a 15% player about four misses and
 * paid one back, so the run starved in the Living Dungeon whatever it did. From rules 73 a clear pays
 * one more miss for every `MISS_BANK_GRANT_PAIRS` (seven) pairs the floor held, and the bank holds one more for
 * every `MISS_BANK_CAP_PAIRS` (six). It loosens the opening a little too - a run that dies before floor 13
 * never meets the deep floors, and holding the Gate as tight as it was left the bar at 41% (measured) - while
 * a sloppy player still runs dry (`yarn sim:survival`, BALANCE_NOTES).
 */
export const MISS_BANK_SCALES_FROM = 73;
export const MISS_BANK_GRANT_PAIRS = 7;
export const MISS_BANK_CAP_PAIRS = 6;

// The floor's size on the pair curve, not the board in hand: the curve never falls, so the cap never shrinks
// under a bank built on a bigger floor (a Layers floor, a breather after a boss).
const boardPairs = (run: Partial<Pick<RunState, 'board' | 'runRulesVersion'>>): number =>
    (run.runRulesVersion ?? 0) >= MISS_BANK_SCALES_FROM ? pairsForFloor(Math.max(1, runNonNegativeInteger(run.board?.level ?? 1)), run.runRulesVersion) : 0;

/** What clearing the run's floor pays: one, and from rules 73 one more for every seven pairs the floor held. */
export const missBankFloorGrant = (run: Partial<Pick<RunState, 'board' | 'runRulesVersion'>>): number =>
    MISS_BANK_FLOOR_GRANT + Math.floor(boardPairs(run) / MISS_BANK_GRANT_PAIRS);

/** The cap this run is held to: four, from rules 73 one more for every six pairs on the floor, plus the Deep Pockets rank (`run-relic-rules.ts`). */
export const missBankCap = (run: Pick<RunState, 'relics'> & Partial<Pick<RunState, 'storePurchases' | 'runRulesVersion' | 'board' | 'depth'>>): number =>
    // The Miser's Purse (`run-relic-rules.ts`) takes one slot back for the gold it doubles; Depth 5 (`depth-rules.ts`) one more.
    MISS_BANK_CAP + Math.floor(boardPairs(run) / MISS_BANK_CAP_PAIRS) + relicRank(run, 'deep_pockets') - ((run.relics ?? []).includes('misers_purse') ? 1 : 0) - (depthHas(run, 'bank_cap_down') ? 1 : 0) + snowballBankCapDelta(run);

export type { MissBankGrant };

export type MissBankRun = Pick<RunState, 'missBank' | 'board'>;

const grantFloor = (grant: MissBankGrant): number => Math.max(1, runNonNegativeInteger(grant.floor));

/** The last floor a grant may still be spent on. */
export const missBankGrantLastFloor = (grant: Pick<MissBankGrant, 'floor'>): number =>
    grantFloor(grant as MissBankGrant) + MISS_BANK_LIFETIME_FLOORS;

/** The ledger, tidy: empty grants dropped, same-floor grants merged, soonest to expire first. */
export const normalizeMissBank = (grants: readonly MissBankGrant[]): MissBankGrant[] => {
    const byFloor = new Map<number, number>();
    for (const grant of grants) {
        const misses = runNonNegativeInteger(grant.misses);
        if (misses <= 0) continue;
        const floor = grantFloor(grant);
        byFloor.set(floor, (byFloor.get(floor) ?? 0) + misses);
    }
    return [...byFloor.entries()].sort(([a], [b]) => a - b).map(([floor, misses]) => ({ floor, misses }));
};

const sumMisses = (grants: readonly MissBankGrant[]): number =>
    grants.reduce((sum, grant) => sum + runNonNegativeInteger(grant.misses), 0);

/** Misses the run may still make before one ends it; `null` for a run with no budget at all. */
export const missesLeft = (run: Pick<RunState, 'missBank'>): number | null =>
    run.missBank == null ? null : sumMisses(normalizeMissBank(run.missBank));

/** The grant that goes first, for the pause sheet: how many, and the last floor they last through. */
export const missBankSoonestToGo = (
    run: Pick<RunState, 'missBank'>
): { misses: number; lastFloor: number } | null => {
    const first = run.missBank == null ? undefined : normalizeMissBank(run.missBank)[0];
    return first ? { misses: first.misses, lastFloor: missBankGrantLastFloor(first) } : null;
};

/** What a run carries onto its first floor. */
/** Depth 3 (`depth-rules.ts`) opens the bank with two. */
export const openingMissBank = (depth = 0): MissBankGrant[] => [{ floor: 1, misses: depthHas({ depth }, 'two_to_open') ? DEPTH_OPENING_MISSES : MISS_BANK_OPENING }];

/**
 * A deposit, under the cap. Over it, the grants that would expire first make room: a chain held
 * on a full bank is not wasted, it pushes the shelf forward.
 */
export const grantMisses = (
    grants: readonly MissBankGrant[],
    floor: number,
    misses: number,
    cap: number = MISS_BANK_CAP
): MissBankGrant[] => {
    const next = normalizeMissBank([...grants, { floor, misses }]);
    let over = sumMisses(next) - cap;
    for (const grant of next) {
        if (over <= 0) break;
        const taken = Math.min(over, grant.misses);
        grant.misses -= taken;
        over -= taken;
    }
    return normalizeMissBank(next);
};

/** One miss spent, from the grant that would have gone first. */
export const spendMiss = (grants: readonly MissBankGrant[]): MissBankGrant[] => {
    const next = normalizeMissBank(grants);
    if (next[0]) next[0].misses -= 1;
    return normalizeMissBank(next);
};

/** The grants still good on a floor. */
export const missBankOnFloor = (grants: readonly MissBankGrant[], level: number): MissBankGrant[] =>
    normalizeMissBank(grants).filter((grant) => missBankGrantLastFloor(grant) >= level);

/**
 * What the next floor opens with: what the cleared floor left unspent and not yet expired, plus
 * the clear's own grant, stamped with the floor that earned it.
 */
export const carryMissBank = (run: MissBankRun & Pick<RunState, 'relics'> & Partial<Pick<RunState, 'runRulesVersion'>>, nextLevel: number): MissBankGrant[] | undefined => {
    if (run.missBank == null) return undefined;
    const clearedFloor = Math.max(1, runNonNegativeInteger(run.board?.level ?? nextLevel - 1));
    const kept = missBankOnFloor(run.missBank, nextLevel);
    return grantMisses(kept, clearedFloor, missBankFloorGrant(run), missBankCap(run));
};

/** Misses a chain that climbed from `before` to `after` earns: one per rung crossed. */
export const comboMissesEarned = (before: number, after: number): number => {
    const rungsBefore = Math.floor(runNonNegativeInteger(before) / MISS_BANK_COMBO_RUNG);
    const rungsAfter = Math.floor(runNonNegativeInteger(after) / MISS_BANK_COMBO_RUNG);
    return Math.max(0, rungsAfter - rungsBefore);
};

/**
 * Applied after every resolved turn. A chain that crossed a rung earns into the bank; a miss
 * spends one from it; a miss made with the bank already empty ends the run. A floor that cleared
 * on the same turn has already left `playing`, and still banks what its last chain earned, so the
 * next floor opens with it.
 */
export const applyMissBudget = (before: RunState, turned: RunState): RunState => {
    if (turned.missBank == null) {
        return turned;
    }
    // Rules 114 (`relic-pool-risk.ts`): the life a Mend Thread match owes goes back in the bank first, never past the cap.
    const lifeBank = { left: missesLeft, cap: missBankCap, grant: (run: RunState): RunState => ({ ...run, missBank: grantMisses(run.missBank!, Math.max(1, runNonNegativeInteger(run.board?.level ?? 1)), 1, missBankCap(run)) }) };
    turned = mendThreadLife(turned, lifeBank);
    // Rules 125 (`relic-pool-loom.ts`): the life a Kinship Knot match owes, the same way, after the Mend Thread's.
    turned = kinshipKnotLife(turned, lifeBank);
    const missedTurn = runNonNegativeInteger(turned.stats.mismatches) > runNonNegativeInteger(before.stats.mismatches);
    // Rules 110 (`relic-rework-rules.ts`): Long Look lights where a miss's partners lie, whatever the miss costs.
    const looked = missedTurn ? applyLongLookMiss(before, turned, relicRank(turned, 'long_look')) : turned;
    // Rules 112 (`relic-streak-rules.ts`): the Frenzy Dial holds a life for every third match in a row the turn crossed.
    // Rules 114 (`relic-pool-rules.ts`): the pool's relics answer a chain that grew (Whisper Coin), before the rung pays.
    const after = onPoolChainLink(before, applyFrenzyDialChain(before.stats.currentStreak, looked.stats.currentStreak, looked));
    if (after.missBank == null) {
        return after;
    }
    const level = Math.max(1, runNonNegativeInteger(after.board?.level ?? before.board?.level ?? 1));
    const earned = comboMissesEarned(before.stats.currentStreak, after.stats.currentStreak);
    if (earned > 0) {
        // Gilded Chain (`run-relic-rules.ts`) pays gold on the same rung that earns the miss.
        const gilded = gildedChainGold(after) * earned;
        return {
            ...after,
            missBank: grantMisses(after.missBank, level, earned, missBankCap(after)),
            ...(gilded > 0 ? { gold: runNonNegativeInteger(after.gold ?? 0) + gilded } : {})
        };
    }
    const missed = runNonNegativeInteger(after.stats.mismatches) > runNonNegativeInteger(before.stats.mismatches);
    if (!missed) {
        return after;
    }
    // A miss costs what the turn charged in tries (below); rules 114 (`relic-pool-rules.ts`) lets a pool relic change that
    // (Lead Apron), and the pool's relics answer the miss before a relic forgives it or the bank charges it.
    const chargedBase = Math.max(1, runNonNegativeInteger(after.stats.tries) - runNonNegativeInteger(before.stats.tries));
    const charged = poolMissCost(before, after, chargedBase);
    const struck = onPoolMiss(before, after, { chargedBase, charged, forgiven: missWaiver(before, after) !== null });
    return chargeMiss(before, struck, charged);
};

/** A relic that forgives this miss whole: a pool relic's (`poolMissWaiver`, rules 117's Scout's Cord) first, then the rules-109 relics'. */
const missWaiver = (before: RunState, after: RunState): RunState | null => poolMissWaiver(before, after) ?? relicMissWaiver(before, after);

/** The rest of `applyMissBudget` on a missed turn: forgiven, charged to the bank, or the run's end. */
const chargeMiss = (before: RunState, after: RunState, charged: number): RunState => {
    // Rules 109 (`relic-decide-rules.ts`): a relic that forgives this miss takes it before the bank does, so it
    // saves the run even on an empty bank.
    const forgiven = missWaiver(before, after);
    if (forgiven) {
        return forgiven;
    }
    /*
     * A miss costs what the turn charged in tries: one, or two on a Heavy card or a failed Gambit.
     * Until this read the tries the turn added, every miss cost exactly one, and both of those
     * penalties - printed on the card and in the Gambit's own line - had cost nothing since the
     * bank replaced the try counter. An extra the bank cannot cover is waived: only a miss made
     * with the bank already empty ends the run.
     */
    const left = missesLeft(after) ?? 0;
    if (left > 0) {
        // Rules 112 (`relic-streak-rules.ts`): the Gambler's Purse charges a miss made at Sharp or better a life more, as far as the bank covers it.
        const wager = gamblersPurseExtraCost(before);
        const cost = charged + wager;
        let missBank = after.missBank ?? [];
        for (let spent = 0; spent < Math.min(cost, left); spent += 1) missBank = spendMiss(missBank);
        // Rules 110: a miss paid from the life Deep Pockets adds says so.
        const paid = recordDeepPocketsPaid(after, left, missBankCap(after) - relicRank(after, 'deep_pockets'));
        const lost = Math.min(cost, left) - Math.min(charged, left);
        const told = lost > 0 ? recordRelicTrigger(paid, { id: 'gamblers_purse', effect: 'loss', amount: lost }) : paid;
        return { ...told, missBank, missesSpentThisRun: (before.missesSpentThisRun ?? 0) + Math.min(cost, left) };
    }
    if (after.status !== 'playing') {
        return after;
    }
    // Miser's Vault (`relic-evolution-rules.ts`): once a floor the miss that would end the run is paid in gold.
    if (misersVaultCatches(after)) {
        return { ...after, gold: runNonNegativeInteger(after.gold ?? 0) - MISERS_VAULT_GOLD, misersVaultUsedThisFloor: true };
    }
    return {
        ...after,
        status: 'gameOver',
        runEndReason: 'miss_budget',
        board: after.board ? { ...after.board, flippedTileIds: [] } : after.board,
        timerState: clearResolveState(after)
    };
};
