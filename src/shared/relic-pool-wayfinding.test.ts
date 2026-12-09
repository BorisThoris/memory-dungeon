import { describe, expect, it, vi } from 'vitest';
import type { RelicId, RunState, Tile } from './contracts';
import { createNewRun, finishMemorizePhase, flipTile, resolveBoardTurn } from './game';
import { missesLeft } from './miss-bank';
import type { RelicPoolHook } from './relic-pool-hooks';
import { poolFloorLimits, poolRelicLive, RELIC_POOL_READY, relicPoolOffered } from './relic-pool-rules';
import {
    COMPASS_NEEDLE_ZONE_GUARD_FROM,
    compassPartners,
    LODESTONE_PER_FLOOR,
    lodestoneArmed,
    PLUMB_LINE_FREE_MISSES,
    plumbLineOpen,
    SCOUTS_CORD_FREE_MISSES,
    scoutsCordOpen,
    shareRowOrColumn,
    squareCorners,
    WAYFINDING_118_FROM,
    WAYFINDING_POOL_FROM
} from './relic-pool-wayfinding';
import { igniteZone, zoneFlipTile } from './zone-rules';

/**
 * The wayfinding relics (rules 117, `relic-pool-wayfinding.ts`) through the real turn seams. This file readies both,
 * whatever the shipped ready list says, so the rules stay tested while a relic is held back.
 */
vi.mock('./relic-pool-wayfinding', async (importOriginal) => {
    const actual = await importOriginal<{ WAYFINDING_POOL_HOOKS: readonly RelicPoolHook[] }>();
    return { ...actual, WAYFINDING_POOL_READY: actual.WAYFINDING_POOL_HOOKS.map((hook) => hook.id) };
});

/**
 * A 4x4 board on rules 117: pairs `g` and `h` share a column (cells 6 and 10, 7 and 11); every other pair lies on no
 * line with its partner.
 */
const ROWS = ['a b c d', 'e f g h', 'b a g h', 'c d e f'];
const wayRun = (relics: RelicId[], { misses = 4, rules = WAYFINDING_POOL_FROM } = {}): RunState => {
    const base = finishMemorizePhase(createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless', runSeed: 117_117, realm: null }));
    const seen = new Map<string, number>();
    const tiles: Tile[] = ROWS.flatMap((row, rowIndex) =>
        row.split(' ').map((pairKey, col) => {
            const half = (seen.get(pairKey) ?? 0) + 1;
            seen.set(pairKey, half);
            return { id: `${pairKey}-${half}`, pairKey, symbol: pairKey, label: pairKey, state: 'hidden', suit: (rowIndex + col) % 2 === 0 ? 'ember' : 'tide' } as Tile;
        })
    );
    return {
        ...base,
        runRulesVersion: rules,
        runSeed: 117_117,
        status: 'playing',
        activeMutators: [],
        relics,
        gold: 0,
        missBank: [{ floor: 4, misses }],
        turnsThisFloor: 0,
        chunkPairsThisChain: 0,
        skipMomentumThisChain: 0,
        relicUsesThisFloor: {},
        lanternLitTileIds: [],
        board: { ...base.board!, level: 4, columns: 4, rows: 4, pairCount: 8, matchedPairs: 0, flippedTileIds: [], cursedPairKey: null, wardPairKey: null, bountyPairKey: null, featuredObjectiveId: null, tiles },
        stats: { ...base.stats, currentStreak: 0, highestLevel: 4 }
    };
};
const turn = (run: RunState, a: string, b: string): RunState => resolveBoardTurn(flipTile(flipTile(run, a), b));
const triggersOf = (run: RunState, id: RelicId) => (run.relicTriggers ?? []).filter((t) => t.id === id);

describe('the wayfinding relics (rules 117)', () => {
    it('are ready in this file, and act and shelve only from rules 117', () => {
        for (const id of ['compass_needle', 'scouts_cord'] as const) {
            expect(RELIC_POOL_READY.has(id), id).toBe(true);
            expect(relicPoolOffered(id, WAYFINDING_POOL_FROM), id).toBe(true);
            expect(relicPoolOffered(id, WAYFINDING_POOL_FROM - 1), id).toBe(false);
            expect(poolRelicLive(wayRun([id]), id)).toBe(true);
            expect(poolRelicLive(wayRun([id], { rules: WAYFINDING_POOL_FROM - 1 }), id)).toBe(false);
        }
        const old = wayRun(['compass_needle', 'scouts_cord'], { rules: WAYFINDING_POOL_FROM - 1 });
        expect(flipTile(old, 'g-1').lanternLitTileIds).toEqual([]);
        expect(missesLeft(turn(old, 'a-1', 'b-1'))).toBe(3);
    });

    it('reads rows and columns off the board', () => {
        const { board } = wayRun([]);
        expect(shareRowOrColumn(board!, 0, 3)).toBe(true);
        expect(shareRowOrColumn(board!, 0, 12)).toBe(true);
        expect(shareRowOrColumn(board!, 0, 5)).toBe(false);
        expect(compassPartners(board!, 6)).toEqual(['g-2']);
        expect(compassPartners(board!, 0)).toEqual([]);
    });

    it('Compass Needle lights a turn’s first card’s partner on its row or column, on every turn', () => {
        let run = flipTile(wayRun(['compass_needle']), 'g-1');
        expect(run.lanternLitTileIds).toEqual(['g-2']);
        expect(triggersOf(run, 'compass_needle').map((t) => [t.effect, t.amount, t.tileIds])).toEqual([['reveal', 1, ['g-2']]]);
        // The turn's second card ends the light, and lights nothing of its own.
        run = resolveBoardTurn(flipTile(run, 'g-2'));
        expect(run.lanternLitTileIds).toEqual([]);
        // A first card with no partner on its lines: nothing shown, the same run.
        const offLine = flipTile(run, 'a-1');
        expect(offLine.lanternLitTileIds).toEqual([]);
        expect(triggersOf(offLine, 'compass_needle')).toHaveLength(1);
        // A second card on its partner's line lights nothing: only a turn's first card does.
        const second = flipTile(flipTile(run, 'a-1'), 'h-1');
        expect(second.lanternLitTileIds).toEqual([]);
        // No floor limit: the next aligned first card lights its partner too.
        expect(flipTile(run, 'h-1').lanternLitTileIds).toEqual(['h-2']);
        expect(poolFloorLimits(run)).toEqual({});
    });

    it('Scout’s Cord forgives misses before the floor’s first match, twice, and none after', () => {
        let run = wayRun(['scouts_cord']);
        expect(scoutsCordOpen(run)).toBe(true);
        run = turn(run, 'a-1', 'b-1');
        expect(missesLeft(run)).toBe(4);
        expect(triggersOf(run, 'scouts_cord').map((t) => [t.effect, t.amount])).toEqual([['free_miss', 1]]);
        run = turn(run, 'c-1', 'd-1');
        expect(missesLeft(run)).toBe(4);
        expect(run.relicUsesThisFloor?.scouts_cord).toBe(SCOUTS_CORD_FREE_MISSES);
        expect(scoutsCordOpen(run)).toBe(false);
        // Spent: the third miss is charged.
        expect(missesLeft(turn(run, 'e-1', 'f-1'))).toBe(3);
        // A match closes it at once: a miss after the floor's first match is charged with a free miss still left.
        const matched = turn(turn(wayRun(['scouts_cord']), 'a-1', 'b-1'), 'g-1', 'g-2');
        expect(scoutsCordOpen(matched)).toBe(false);
        const after = turn(matched, 'c-1', 'd-1');
        expect(missesLeft(after)).toBe(3);
        expect(triggersOf(after, 'scouts_cord')).toHaveLength(1);
        // A pair grabbed in the study (the Flurry: matched while the study's clock runs) leaves it open.
        const studying = wayRun(['scouts_cord']);
        const grabbed = turn({ ...studying, timerState: { ...studying.timerState, memorizeRemainingMs: 1_500 } }, 'g-1', 'g-2');
        expect(grabbed.board?.matchedPairs).toBe(1);
        expect(scoutsCordOpen(grabbed)).toBe(true);
        expect(missesLeft(turn({ ...grabbed, timerState: studying.timerState }, 'a-1', 'b-1'))).toBe(4);
    });

    it('Scout’s Cord spends before Second Wind, and saves a run on an empty bank', () => {
        const both = turn(wayRun(['scouts_cord', 'second_wind']), 'a-1', 'b-1');
        expect(triggersOf(both, 'scouts_cord')).toHaveLength(1);
        expect(triggersOf(both, 'second_wind')).toHaveLength(0);
        const empty = turn(wayRun(['scouts_cord'], { misses: 0 }), 'a-1', 'b-1');
        expect(empty.status).toBe('playing');
        expect(missesLeft(empty)).toBe(0);
    });
});

describe('the wayfinding relics of rules 118', () => {
    const at118 = (relics: RelicId[], options: { misses?: number } = {}) => wayRun(relics, { ...options, rules: WAYFINDING_118_FROM });

    it('act and shelve only from rules 118', () => {
        for (const id of ['plumb_line', 'masons_square', 'lodestone'] as const) {
            expect(relicPoolOffered(id, WAYFINDING_118_FROM), id).toBe(true);
            expect(relicPoolOffered(id, WAYFINDING_118_FROM - 1), id).toBe(false);
            expect(poolRelicLive(at118([id]), id)).toBe(true);
            expect(poolRelicLive(wayRun([id]), id)).toBe(false);
        }
        // On rules 117 none of them answers a miss or a match.
        const old = wayRun(['plumb_line', 'masons_square', 'lodestone']);
        expect(missesLeft(turn(old, 'a-1', 'b-1'))).toBe(3);
        expect(turn(old, 'a-1', 'a-2').lanternLitTileIds).toEqual([]);
    });

    it('Compass Needle lights on a Zone’s replayed turns on rules 117, and not from rules 118', () => {
        const zoned = (rules: number): RunState => {
            const start = wayRun(['compass_needle'], { rules });
            let run = igniteZone({ ...start, stats: { ...start.stats, currentStreak: 16 } });
            expect(run.zone?.pairs).toBeGreaterThanOrEqual(2);
            // The Zone takes g and h, each pair on one column, and closes on the last card it allows.
            for (const id of ['g-1', 'g-2', 'h-1', 'h-2', 'a-1', 'b-1'].slice(0, run.zone!.pairs * 2)) run = zoneFlipTile(run, id);
            expect(run.zone).toBeNull();
            expect(run.zoneReplaying).toBeUndefined();
            return run;
        };
        expect(COMPASS_NEEDLE_ZONE_GUARD_FROM).toBe(118);
        expect(triggersOf(zoned(WAYFINDING_POOL_FROM), 'compass_needle').length).toBeGreaterThan(0);
        const guarded = zoned(COMPASS_NEEDLE_ZONE_GUARD_FROM);
        expect(triggersOf(guarded, 'compass_needle')).toEqual([]);
        expect(guarded.board?.matchedPairs).toBeGreaterThanOrEqual(2);
        // Outside a Zone the Needle still lights on rules 118.
        expect(flipTile(wayRun(['compass_needle'], { rules: COMPASS_NEEDLE_ZONE_GUARD_FROM }), 'g-1').lanternLitTileIds).toEqual(['g-2']);
    });

    it('Plumb Line forgives a miss whose two cards share a row or a column, twice a floor', () => {
        let run = at118(['plumb_line']);
        // a-1 (cell 0) and f-1 (cell 5) are on no line: charged.
        run = turn(run, 'a-1', 'f-1');
        expect(missesLeft(run)).toBe(3);
        expect(triggersOf(run, 'plumb_line')).toEqual([]);
        // a-1 and b-1 share the top row: free.
        run = turn(run, 'a-1', 'b-1');
        expect(missesLeft(run)).toBe(3);
        expect(triggersOf(run, 'plumb_line').map((t) => [t.effect, t.amount, t.tileIds])).toEqual([['free_miss', 1, ['a-1', 'b-1']]]);
        // a-1 and e-1 share the first column: free, and the second spends it.
        run = turn(run, 'a-1', 'e-1');
        expect(missesLeft(run)).toBe(3);
        expect(run.relicUsesThisFloor?.plumb_line).toBe(PLUMB_LINE_FREE_MISSES);
        expect(plumbLineOpen(run)).toBe(false);
        expect(missesLeft(turn(run, 'c-1', 'd-1'))).toBe(2);
        expect(poolFloorLimits(run)).toEqual({ plumb_line: PLUMB_LINE_FREE_MISSES });
        // On an empty bank a lined miss is forgiven whole, and the run goes on.
        const empty = turn(at118(['plumb_line'], { misses: 0 }), 'a-1', 'b-1');
        expect(empty.status).toBe('playing');
    });

    it('Mason’s Square lights the other two corners of a match’s rectangle', () => {
        expect(squareCorners({ columns: 4 }, 0, 9)).toEqual([1, 8]);
        expect(squareCorners({ columns: 4 }, 6, 10)).toEqual([]);
        expect(squareCorners({ columns: 4 }, 0, 3)).toEqual([]);
        // a-1 (row 0, column 0) and a-2 (row 2, column 1): the corners are b-1 (row 0, column 1) and b-2 (row 2, column 0).
        const run = turn(at118(['masons_square']), 'a-1', 'a-2');
        expect(run.board?.matchedPairs).toBe(1);
        expect([...run.lanternLitTileIds].sort()).toEqual(['b-1', 'b-2']);
        expect(triggersOf(run, 'masons_square').map((t) => [t.effect, t.amount])).toEqual([['light', 2]]);
        // A pair on one column makes no rectangle: nothing lights.
        const lined = turn(at118(['masons_square']), 'g-1', 'g-2');
        expect(lined.lanternLitTileIds).toEqual([]);
        expect(triggersOf(lined, 'masons_square')).toEqual([]);
        // The next flip puts the light out; no floor limit, so the next match lights again.
        const next = flipTile(run, 'c-1');
        expect(next.lanternLitTileIds).toEqual([]);
        expect(poolFloorLimits(run)).toEqual({});
    });

    it('Lodestone: once a floor, after a miss, the next turn’s first card lights its partner wherever it lies', () => {
        let run = at118(['lodestone']);
        // Unarmed: a first card lights nothing.
        expect(flipTile(run, 'c-1').lanternLitTileIds).toEqual([]);
        run = turn(run, 'a-1', 'f-1');
        expect(lodestoneArmed(run)).toBe(true);
        // c-1 (cell 2) and c-2 (cell 12) share no line: the Lodestone lights it anyway.
        const lit = flipTile(run, 'c-1');
        expect(lit.lanternLitTileIds).toEqual(['c-2']);
        expect(triggersOf(lit, 'lodestone').map((t) => [t.effect, t.amount, t.tileIds])).toEqual([['reveal', 1, ['c-2']]]);
        expect(lodestoneArmed(lit)).toBe(false);
        expect(lit.relicUsesThisFloor?.lodestone).toBe(LODESTONE_PER_FLOOR);
        // Spent for the floor: another miss does not arm it again.
        const again = turn(resolveBoardTurn(flipTile(lit, 'c-2')), 'a-1', 'f-1');
        expect(lodestoneArmed(again)).toBe(false);
        expect(flipTile(again, 'd-1').lanternLitTileIds).toEqual([]);
        expect(poolFloorLimits(lit)).toEqual({ lodestone: LODESTONE_PER_FLOOR });
        // A miss costs what it costs: the Lodestone forgives nothing.
        expect(missesLeft(run)).toBe(3);
    });
});
