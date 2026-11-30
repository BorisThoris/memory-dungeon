import { describe, expect, it } from 'vitest';
// The family module first: it must load without the seam that imports it (no cycle back through `relic-pool-rules.ts`).
import {
    BLOOD_PRICE_GOLD,
    BLOOD_PRICE_PER_FLOOR,
    CLEAN_SWEEP_GOLD,
    HOT_STREAK_MATCH_GOLD,
    HOT_STREAK_MISS_GOLD,
    hotStreakLoss,
    MEND_THREAD_LIVES,
    MEND_THREAD_MISSES,
    mendThreadLife,
    mendThreadState,
    RISK_POOL_HOOKS,
    RISK_POOL_READY
} from './relic-pool-risk';
import type { RelicId, RunState, Tile } from './contracts';
import { chainTierRungs, runChainTier } from './chain-tier-rules';
import { createNewRun, finishMemorizePhase } from './game';
import { createRelicPoolDispatch, POOL_RELICS, RELIC_POOL_FROM, RELIC_POOL_READY } from './relic-pool-rules';
import { relicDesign } from './relic-design-rules';

const ready = new Set<RelicId>(RISK_POOL_READY);
const dispatch = createRelicPoolDispatch(RISK_POOL_HOOKS, ready);

/** A rules-114 run holding `relics`, with `gold` and the combo at `streak` on its dealt board. */
const riskRun = (relics: RelicId[], { gold = 5, streak = 0 } = {}): RunState => {
    const run = finishMemorizePhase(createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless', runSeed: 114_303 }));
    return { ...run, runRulesVersion: RELIC_POOL_FROM, relics, gold, stats: { ...run.stats, currentStreak: streak }, chunkPairsThisChain: 0, skipMomentumThisChain: 0 };
};
const pairs = (run: RunState): number => run.board!.pairCount;
const tiles = (run: RunState): readonly [Tile, Tile] => [run.board!.tiles[0]!, run.board!.tiles[1]!];

describe('the relic pool risk family (rules 114)', () => {
    it('ships all four, each with one hook entry, and joins the seam’s ready list', () => {
        expect([...RISK_POOL_READY].sort()).toEqual(['blood_price', 'clean_sweep', 'hot_streak', 'mend_thread']);
        expect(RISK_POOL_HOOKS.map((hook) => hook.id).sort()).toEqual([...RISK_POOL_READY].sort());
        for (const id of RISK_POOL_READY) expect(RELIC_POOL_READY.has(id), id).toBe(true);
    });

    it('says its own numbers in its one clause', () => {
        const body = (id: RelicId): string => POOL_RELICS.find((relic) => relic.id === id)!.body;
        expect(body('hot_streak')).toContain(`pays ${HOT_STREAK_MATCH_GOLD} gold`);
        expect(body('hot_streak')).toContain(`costs ${HOT_STREAK_MISS_GOLD} gold`);
        expect(body('blood_price')).toContain(`pays ${BLOOD_PRICE_GOLD} gold`);
        expect(body('clean_sweep')).toContain(`pays ${CLEAN_SWEEP_GOLD} gold`);
        expect(MEND_THREAD_MISSES).toBe(1);
        expect(MEND_THREAD_LIVES).toBe(1);
        expect(body('mend_thread')).toMatch(/Once a floor.*first match after a miss.*a spent miss back/);
        expect(body('blood_price')).toMatch(/^Once a floor, a miss that breaks your combo/);
        expect(BLOOD_PRICE_PER_FLOOR).toBe(1);
    });

    it('prices Hot Streak as a gamble offered on a streak, at least 3:1 (R10)', () => {
        const design = relicDesign('hot_streak', RELIC_POOL_FROM)!;
        expect(design.downside).toBe('gamble');
        expect(design.gamble?.offeredOnStreak).toBe(true);
        expect(design.gamble?.winPerLoss).toBeGreaterThanOrEqual(3);
    });

    it('Hot Streak: a match begun at Fever pays, a miss begun at Fever costs, never below 0, and nothing below Fever', () => {
        const base = riskRun(['hot_streak']);
        const fever = { ...base, stats: { ...base.stats, currentStreak: chainTierRungs(pairs(base)).fever } };
        expect(runChainTier(fever)).toBe('fever');
        const paid = dispatch.onPoolMatch(fever, fever, { tiles: tiles(fever), clears: false, extraLinks: 0 });
        expect(paid.gold).toBe(5 + HOT_STREAK_MATCH_GOLD);
        expect(paid.relicTriggers?.at(-1)).toMatchObject({ id: 'hot_streak', effect: 'gold', amount: HOT_STREAK_MATCH_GOLD });
        const lost = dispatch.onPoolMiss(fever, fever, { chargedBase: 1, charged: 1 });
        expect(lost.gold).toBe(5 - HOT_STREAK_MISS_GOLD);
        expect(lost.relicTriggers?.at(-1)).toMatchObject({ id: 'hot_streak', effect: 'loss', amount: HOT_STREAK_MISS_GOLD });
        const broke = { ...fever, gold: 0 };
        expect(dispatch.onPoolMiss(broke, broke, { chargedBase: 1, charged: 1 })).toBe(broke);
        expect(hotStreakLoss({ gold: 0 })).toEqual({ gold: 0 });
        // A purse holding less than the loss gives what it holds, and the chip says how much.
        const thin = hotStreakLoss<Pick<RunState, 'gold' | 'relicTriggers'>>({ gold: HOT_STREAK_MISS_GOLD - 1, relicTriggers: [] });
        expect(thin.gold).toBe(0);
        expect(thin.relicTriggers?.at(-1)).toMatchObject({ effect: 'loss', amount: HOT_STREAK_MISS_GOLD - 1 });
        expect(dispatch.onPoolMatch(base, base, { tiles: tiles(base), clears: false, extraLinks: 0 })).toBe(base);
        expect(dispatch.onPoolMiss(base, base, { chargedBase: 1, charged: 1 })).toBe(base);
    });

    it('Blood Price: a miss that breaks a combo pays, whatever its size; nothing with none standing or with it kept', () => {
        const base = riskRun(['blood_price']);
        const rungs = chainTierRungs(pairs(base));
        const withStreak = (streak: number): RunState => ({ ...base, stats: { ...base.stats, currentStreak: streak } });
        for (const streak of [1, rungs.clean, rungs.sharp, rungs.fever]) {
            const paid = dispatch.onPoolMiss(withStreak(streak), withStreak(0), { chargedBase: 1, charged: 1 });
            expect(paid.gold).toBe(5 + BLOOD_PRICE_GOLD);
            expect(paid.relicTriggers?.at(-1)).toMatchObject({ id: 'blood_price', effect: 'gold', amount: BLOOD_PRICE_GOLD });
        }
        const none = withStreak(0);
        expect(dispatch.onPoolMiss(none, none, { chargedBase: 1, charged: 1 })).toBe(none);
        // Once a floor: the second broken combo pays nothing, and the soak's allowance reads the cap.
        const once = dispatch.onPoolMiss(withStreak(3), withStreak(0), { chargedBase: 1, charged: 1 });
        expect(once.relicUsesThisFloor?.blood_price).toBe(BLOOD_PRICE_PER_FLOOR);
        const again = { ...once, stats: { ...once.stats, currentStreak: 3 } };
        const after = { ...once, stats: { ...once.stats, currentStreak: 0 } };
        expect(dispatch.onPoolMiss(again, after, { chargedBase: 1, charged: 1 })).toBe(after);
        expect(dispatch.poolFloorLimits(once)).toEqual({ blood_price: BLOOD_PRICE_PER_FLOOR });
        // A relic that keeps the combo through the miss (Echo Drum): nothing broke, nothing paid.
        const kept = withStreak(4);
        expect(dispatch.onPoolMiss(kept, kept, { chargedBase: 1, charged: 1 })).toBe(kept);
        expect(dispatch.onPoolMatch(kept, kept, { tiles: tiles(kept), clears: false, extraLinks: 0 })).toBe(kept);
    });

    it('Mend Thread: counts the floor’s misses, the first match after one arms one life, the bank pays it once a floor and never past the cap', () => {
        const miss = (from: RunState): RunState => dispatch.onPoolMiss(from, from, { chargedBase: 1, charged: 1 });
        const match = (from: RunState): RunState => dispatch.onPoolMatch(from, from, { tiles: tiles(from), clears: false, extraLinks: 0 });
        let run = riskRun(['mend_thread']);
        // A match before any miss arms nothing.
        const early = match(run);
        expect(early).toBe(run);
        run = miss(early);
        expect(mendThreadState(run)).toEqual({ misses: MEND_THREAD_MISSES, armed: false });
        const armed = match(run);
        expect(mendThreadState(armed)).toEqual({ misses: MEND_THREAD_MISSES, armed: true });
        // The bank lends its rules: below the cap a life is granted and the use counted; full, nothing is, and it waits.
        const bank = (left: number, cap: number) => ({ left: () => left, cap: () => cap, grant: (next: RunState) => ({ ...next, turnsThisFloor: 77 }) });
        const mended = mendThreadLife(armed, bank(2, 4));
        expect(mended.turnsThisFloor).toBe(77);
        expect(mended.relicUsesThisFloor?.mend_thread).toBe(MEND_THREAD_LIVES);
        expect(mended.relicTriggers?.at(-1)).toMatchObject({ id: 'mend_thread', effect: 'life', amount: MEND_THREAD_LIVES });
        expect(mendThreadState(mended).armed).toBe(false);
        const full = mendThreadLife(armed, bank(4, 4));
        expect(full.turnsThisFloor).not.toBe(77);
        expect(full.relicUsesThisFloor?.mend_thread ?? 0).toBe(0);
        expect(mendThreadState(full).armed).toBe(false);
        expect(mendThreadState(match(full)).armed).toBe(true);
        expect(mendThreadLife(early, bank(0, 4))).toBe(early);
        // Spent for the floor: more misses and a match arm nothing.
        const spent = miss(miss(mended));
        expect(match(spent)).toBe(spent);
        expect(dispatch.poolFloorLimits(spent)).toEqual({ mend_thread: MEND_THREAD_LIVES });
    });

    it('Clean Sweep: a perfect clear pays, any other clear does not', () => {
        const base = riskRun(['clean_sweep']);
        const clear = (perfect: boolean): RunState => ({ ...base, status: 'levelComplete', lastLevelResult: { ...(base.lastLevelResult ?? ({} as NonNullable<RunState['lastLevelResult']>)), perfect } });
        const paid = dispatch.onPoolFloorClear(base, clear(true));
        expect(paid.gold).toBe(5 + CLEAN_SWEEP_GOLD);
        expect(paid.relicTriggers?.at(-1)).toMatchObject({ id: 'clean_sweep', effect: 'gold', amount: CLEAN_SWEEP_GOLD });
        const missed = clear(false);
        expect(dispatch.onPoolFloorClear(base, missed)).toBe(missed);
    });

    it('acts on nothing before rules 114 or when not held', () => {
        const rungs = chainTierRungs(pairs(riskRun([])));
        const old = { ...riskRun(['hot_streak', 'blood_price', 'mend_thread', 'clean_sweep'], { streak: rungs.fever }), runRulesVersion: RELIC_POOL_FROM - 1 };
        expect(dispatch.onPoolMiss(old, old, { chargedBase: 1, charged: 1 })).toBe(old);
        const none = riskRun([], { streak: rungs.fever });
        expect(dispatch.onPoolMiss(none, none, { chargedBase: 1, charged: 1 })).toBe(none);
    });
});
