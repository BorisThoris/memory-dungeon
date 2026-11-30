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
import { createNewRun, finishMemorizePhase, flipTile, resolveBoardTurn } from './game';
import { missesLeft } from './miss-bank';
import { createRelicPoolDispatch, POOL_RELICS, RELIC_POOL_FROM, RELIC_POOL_READY } from './relic-pool-rules';
import { relicDesign } from './relic-design-rules';

// Every risk relic readied, the held-back Clean Sweep too, so its code stays tested; the shipped set is the seam's.
const dispatch = createRelicPoolDispatch(RISK_POOL_HOOKS, new Set<RelicId>(RISK_POOL_HOOKS.map((hook) => hook.id)));

/** A rules-114 run holding `relics`, with `gold` and the combo at `streak` on its dealt board. */
const riskRun = (relics: RelicId[], { gold = 5, streak = 0 } = {}): RunState => {
    const run = finishMemorizePhase(createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless', runSeed: 114_303 }));
    return { ...run, runRulesVersion: RELIC_POOL_FROM, relics, gold, stats: { ...run.stats, currentStreak: streak }, chunkPairsThisChain: 0, skipMomentumThisChain: 0 };
};
const pairs = (run: RunState): number => run.board!.pairCount;
const tiles = (run: RunState): readonly [Tile, Tile] => [run.board!.tiles[0]!, run.board!.tiles[1]!];

/** A rules-114 run on a checkerboard of two elements (no match pops a neighbour), `misses` in the bank, below its cap. */
const boardRun = (relics: RelicId[], misses: number): RunState => {
    const base = finishMemorizePhase(createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless', runSeed: 114_304, realm: null }));
    const rows = ['a:e b:t c:e d:t', 'e:t f:e g:t h:e', 'a:e b:t c:e d:t', 'e:t f:e g:t h:e'];
    const seen = new Map<string, number>();
    const dealt: Tile[] = rows.flatMap((row) =>
        row.split(' ').map((cell) => {
            const [pairKey, suit] = cell.split(':') as [string, string];
            const half = (seen.get(pairKey) ?? 0) + 1;
            seen.set(pairKey, half);
            return { id: `${pairKey}-${half}`, pairKey, symbol: pairKey, label: pairKey, state: 'hidden', suit: suit === 'e' ? 'ember' : 'tide' } as Tile;
        })
    );
    return {
        ...base,
        runRulesVersion: RELIC_POOL_FROM,
        status: 'playing',
        activeMutators: [],
        relics,
        gold: 0,
        missBank: [{ floor: 4, misses }],
        turnsThisFloor: 0,
        chunkPairsThisChain: 0,
        skipMomentumThisChain: 0,
        board: { ...base.board!, level: 4, columns: 4, rows: 4, pairCount: 8, matchedPairs: 0, flippedTileIds: [], cursedPairKey: null, wardPairKey: null, bountyPairKey: null, featuredObjectiveId: null, tiles: dealt },
        stats: { ...base.stats, currentStreak: 0, highestLevel: 4 }
    };
};
const playTurn = (run: RunState, a: string, b: string): RunState => resolveBoardTurn(flipTile(flipTile(run, a), b));

describe('the relic pool risk family (rules 114)', () => {
    it('builds all four, each with one hook entry, and ships three in the seam’s ready list (Clean Sweep held back)', () => {
        expect([...RISK_POOL_READY].sort()).toEqual(['blood_price', 'hot_streak', 'mend_thread']);
        expect(RISK_POOL_HOOKS.map((hook) => hook.id).sort()).toEqual(['blood_price', 'clean_sweep', 'hot_streak', 'mend_thread']);
        for (const id of RISK_POOL_READY) expect(RELIC_POOL_READY.has(id), id).toBe(true);
        expect(RELIC_POOL_READY.has('clean_sweep')).toBe(false);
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

    it('Mend Thread: a miss a relic forgave counts for nothing, so a free miss and a match never bank a life', () => {
        const run = riskRun(['mend_thread']);
        const forgiven = dispatch.onPoolMiss(run, run, { chargedBase: 1, charged: 1, forgiven: true });
        expect(forgiven).toBe(run);
        expect(dispatch.onPoolMatch(forgiven, forgiven, { tiles: tiles(forgiven), clears: false, extraLinks: 0 })).toBe(forgiven);
        // Through the real turn seams: Second Wind forgives the floor's first miss, so the match after it mends nothing;
        // the next miss is paid from the bank, and the match after that gives the life back.
        const start = boardRun(['second_wind', 'mend_thread'], 2);
        const free = playTurn(start, 'a-1', 'b-1');
        expect(missesLeft(free)).toBe(2);
        expect(free.relicTriggers?.at(-1)).toMatchObject({ id: 'second_wind', effect: 'free_miss' });
        expect(mendThreadState(free).misses).toBe(0);
        const unmended = playTurn(free, 'c-1', 'c-2');
        expect(missesLeft(unmended)).toBe(2);
        expect((unmended.relicTriggers ?? []).filter((entry) => entry.id === 'mend_thread')).toEqual([]);
        const paid = playTurn(unmended, 'a-1', 'b-1');
        expect(missesLeft(paid)).toBe(1);
        const mended = playTurn(paid, 'd-1', 'd-2');
        expect(missesLeft(mended)).toBe(2);
        expect(mended.relicTriggers?.at(-1)).toMatchObject({ id: 'mend_thread', effect: 'life', amount: MEND_THREAD_LIVES });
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
