import { describe, expect, it, vi } from 'vitest';
import type { RelicId, RunState } from './contracts';
import { runChainTier } from './chain-tier-rules';
import { flipTile, resolveBoardTurn } from './game';
import type { RelicPoolHook } from './relic-pool-hooks';
import { poolRelicLive, RELIC_POOL_READY, relicPoolOffered } from './relic-pool-rules';
import { ANVIL_EVERY, ANVIL_PER_FLOOR, anvilOnBeat, chainRungIndex, FLINT_PER_FLOOR, flintStrikes, FORGE_POOL_FROM, FORGE_RELIC_IDS, QUENCH_TONGS_PER_FLOOR, quenchTongsPairs } from './relic-pool-forge';
import { reapTarget } from './relic-pool-harvest';
import { room } from './test-hall-kit';

/**
 * The forge relics (rules 127, `relic-pool-forge.ts`) through the real seams: the flip and the turn. This file readies all
 * three, whatever the shipped ready list says, so the rules stay tested while a relic is held back.
 */
vi.mock('./relic-pool-forge', async (importOriginal) => {
    const actual = await importOriginal<{ FORGE_POOL_HOOKS: readonly RelicPoolHook[] }>();
    return { ...actual, FORGE_POOL_READY: actual.FORGE_POOL_HOOKS.map((hook) => hook.id) };
});

const turn = (run: RunState, a: string, b: string): RunState => resolveBoardTurn(flipTile(flipTile(run, a), b));
const triggersOf = (run: RunState, id: RelicId) => (run.relicTriggers ?? []).filter((t) => t.id === id);
const stateOf = (run: RunState, id: string) => run.board?.tiles.find((t) => t.id === id)?.state;
const struck = (run: RunState, id: RelicId): string[] => triggersOf(run, id).map((t) => (t.tileIds ?? [])[0]!.replace(/-\d$/, ''));

/**
 * Twelve pairs on a checkerboard of grove and frost (as the harvest test's `WIDE_FLOOR`): a match takes its own pair and
 * nothing else at the start of a floor. Six columns: the f pair (cells 5, 6) and the l pair (17, 18) lie six steps apart,
 * the widest; a, c, e, g, i and k four; b, d, h and j two.
 */
const WIDE_FLOOR = ['a:m b:b c:m d:b e:m f:b', 'f:b e:m b:b a:m d:b c:m', 'g:m h:b i:m j:b k:m l:b', 'l:b k:m h:b g:m j:b i:m'];
/** The a pair (cells 0, 4) beside the b pair (1, 5), both of one element: matching a pops b. */
const POP_FLOOR = ['a:e b:e c:t d:m', 'a:e b:e e:m f:t', 'c:t d:m e:m f:t', 'g:b h:m g:b h:m'];

const at = (rows: readonly string[], relics: RelicId[], { rules = FORGE_POOL_FROM, misses = 4, streak = 0, uses = {} as Partial<Record<RelicId, number>> } = {}): RunState =>
    room(rows, { misses, streak, run: { relics, runRulesVersion: rules, ...(Object.keys(uses).length > 0 ? { relicUsesThisFloor: uses } : {}) } });

describe('the forge relics (rules 127)', () => {
    it('are ready in this file, and act and shelve only from rules 127', () => {
        for (const id of FORGE_RELIC_IDS) {
            expect(RELIC_POOL_READY.has(id), id).toBe(true);
            expect(relicPoolOffered(id, FORGE_POOL_FROM), id).toBe(true);
            expect(relicPoolOffered(id, FORGE_POOL_FROM - 1), id).toBe(false);
            expect(poolRelicLive({ relics: [id], runRulesVersion: FORGE_POOL_FROM }, id), id).toBe(true);
            expect(poolRelicLive({ relics: [id], runRulesVersion: FORGE_POOL_FROM - 1 }, id), id).toBe(false);
        }
    });

    describe('the strike', () => {
        it('takes the pair lying farthest apart with neither card turned since the study, ties to the one nearest the match', () => {
            const board = at(WIDE_FLOOR, []).board!;
            // f (5, 6) and l (17, 18) both span six steps; f lies nearer the a cells (0, 9).
            expect(reapTarget(board, [0, 9], ['a-1', 'a-2'], undefined, 'widest')).toBe('f');
            expect(reapTarget(board, [0, 9], ['a-1', 'a-2', 'f-1'], undefined, 'widest')).toBe('l');
            // The harvest's own rule is unchanged: nearest the a cells is the b pair (1, 8).
            expect(reapTarget(board, [0, 9], ['a-1', 'a-2'])).toBe('b');
            expect(reapTarget(at(['a:e a:e'], []).board!, [0, 1], [], undefined, 'widest')).toBeNull();
        });

        it('pays no score, counts no turn and spends no power', () => {
            const run = turn(at(WIDE_FLOOR, ['flint']), 'a-1', 'a-2');
            const plain = turn(at(WIDE_FLOOR, []), 'a-1', 'a-2');
            expect(struck(run, 'flint')).toEqual(['f']);
            expect(stateOf(run, 'f-1')).toBe('removed');
            expect(run.stats.totalScore).toBe(plain.stats.totalScore);
            expect(run.turnsThisFloor).toBe(plain.turnsThisFloor);
            expect(run.powersUsedThisRun).toBe(plain.powersUsedThisRun);
            expect(run.board?.matchedPairs).toBe((plain.board?.matchedPairs ?? 0) + 1);
        });

        it('never takes a card turned since the study', () => {
            let run = at(WIDE_FLOOR, ['flint']);
            // A miss turns f-1 and l-1, so neither six-step pair may be struck.
            run = turn(run, 'f-1', 'l-1');
            run = turn(run, 'a-1', 'a-2');
            const [key] = struck(run, 'flint');
            expect(key).toBeDefined();
            expect(['f', 'l']).not.toContain(key);
        });
    });

    describe('Flint', () => {
        it('strikes for a match whose pop took nothing, not for one whose pop took a pair', () => {
            expect(flintStrikes({ popPairs: 0 })).toBe(true);
            expect(flintStrikes({})).toBe(true);
            expect(flintStrikes({ popPairs: 1 })).toBe(false);
            const popped = turn(at(POP_FLOOR, ['flint']), 'a-1', 'a-2');
            expect(stateOf(popped, 'b-1')).not.toBe('hidden');
            expect(triggersOf(popped, 'flint')).toEqual([]);
        });

        it(`strikes at most ${FLINT_PER_FLOOR} times a floor`, () => {
            let run = at(WIDE_FLOOR, ['flint']);
            run = turn(run, 'a-1', 'a-2');
            run = turn(run, 'b-1', 'b-2');
            expect(struck(run, 'flint')).toEqual(['f', 'l']);
            const spent = turn(at(WIDE_FLOOR, ['flint'], { uses: { flint: FLINT_PER_FLOOR } }), 'a-1', 'a-2');
            expect(triggersOf(spent, 'flint')).toEqual([]);
        });

        it('does nothing on rules 126', () => {
            const old = turn(at(WIDE_FLOOR, ['flint'], { rules: FORGE_POOL_FROM - 1 }), 'a-1', 'a-2');
            expect(triggersOf(old, 'flint')).toEqual([]);
            expect(stateOf(old, 'f-1')).toBe('hidden');
        });
    });

    describe('Anvil', () => {
        it(`strikes on every link ${ANVIL_EVERY} of an unbroken chain, a carried chain counting`, () => {
            expect([0, 1, 2, 3, 4, 6].map(anvilOnBeat)).toEqual([false, false, true, false, true, true]);
            let run = at(WIDE_FLOOR, ['anvil']);
            run = turn(run, 'a-1', 'a-2');
            expect(triggersOf(run, 'anvil')).toEqual([]);
            run = turn(run, 'b-1', 'b-2');
            expect(struck(run, 'anvil')).toEqual(['f']);
            // A chain of one carried over the stairs: the floor's first match is its second link.
            const carried = turn(at(WIDE_FLOOR, ['anvil'], { streak: 1 }), 'a-1', 'a-2');
            expect(struck(carried, 'anvil')).toEqual(['f']);
        });

        it(`starts the count again after a miss, and strikes at most ${ANVIL_PER_FLOOR} times a floor`, () => {
            let run = at(WIDE_FLOOR, ['anvil'], { streak: 1 });
            run = turn(run, 'b-1', 'd-1');
            run = turn(run, 'a-1', 'a-2');
            expect(triggersOf(run, 'anvil')).toEqual([]);
            const spent = turn(at(WIDE_FLOOR, ['anvil'], { streak: 1, uses: { anvil: ANVIL_PER_FLOOR } }), 'a-1', 'a-2');
            expect(triggersOf(spent, 'anvil')).toEqual([]);
        });
    });

    describe('Quench Tongs', () => {
        it('strike one pair more than the rung the chain climbs onto, none when it stays', () => {
            expect(quenchTongsPairs('none', 'clean')).toBe(2);
            expect(quenchTongsPairs('clean', 'sharp')).toBe(3);
            expect(quenchTongsPairs('none', 'fever')).toBe(3);
            expect(quenchTongsPairs('clean', 'clean')).toBe(0);
            expect(quenchTongsPairs('sharp', 'clean')).toBe(0);
            expect(chainRungIndex('fever')).toBe(3);
        });

        it(`strike through the real turn when the chain reaches Clean, at most ${QUENCH_TONGS_PER_FLOOR} pairs a floor`, () => {
            const start = at(WIDE_FLOOR, ['quench_tongs'], { streak: 2 });
            expect(runChainTier(start)).toBe('none');
            const run = turn(start, 'a-1', 'a-2');
            expect(runChainTier(run)).toBe('clean');
            expect(struck(run, 'quench_tongs')).toEqual(['f', 'l']);
            const spent = turn(at(WIDE_FLOOR, ['quench_tongs'], { streak: 2, uses: { quench_tongs: QUENCH_TONGS_PER_FLOOR } }), 'a-1', 'a-2');
            expect(triggersOf(spent, 'quench_tongs')).toEqual([]);
            const nearlySpent = turn(at(WIDE_FLOOR, ['quench_tongs'], { streak: 2, uses: { quench_tongs: QUENCH_TONGS_PER_FLOOR - 1 } }), 'a-1', 'a-2');
            expect(triggersOf(nearlySpent, 'quench_tongs')).toHaveLength(1);
        });
    });
});
