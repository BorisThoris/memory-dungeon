import { describe, expect, it, vi } from 'vitest';
import type { RelicId, RunState, Tile } from './contracts';
import { createNewRun, finishMemorizePhase, flipTile, resolveBoardTurn } from './game';
import { missesLeft } from './miss-bank';
import type { RelicPoolHook } from './relic-pool-hooks';
import { poolFloorLimits, poolRelicLive, RELIC_POOL_READY, relicPoolOffered } from './relic-pool-rules';
import { compassPartners, SCOUTS_CORD_FREE_MISSES, scoutsCordOpen, shareRowOrColumn, WAYFINDING_POOL_FROM } from './relic-pool-wayfinding';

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
