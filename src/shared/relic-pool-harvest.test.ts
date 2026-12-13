import { describe, expect, it, vi } from 'vitest';
import type { RelicId, RunState } from './contracts';
import { flipTile, resolveBoardTurn } from './game';
import type { RelicPoolHook } from './relic-pool-hooks';
import { poolRelicLive, RELIC_POOL_READY, relicPoolOffered } from './relic-pool-rules';
import { cellsInLine, GLEANERS_BASKET_PER_FLOOR, HARVEST_POOL_FROM, HARVEST_RELIC_IDS, reapTarget, SCYTHE_EVERY, SCYTHE_PER_FLOOR, SICKLE_PER_FLOOR } from './relic-pool-harvest';
import { room } from './test-hall-kit';

/**
 * The harvest relics (rules 126, `relic-pool-harvest.ts`) through the real seams: the flip and the turn. This file readies
 * all three, whatever the shipped ready list says, so the rules stay tested while a relic is held back.
 */
vi.mock('./relic-pool-harvest', async (importOriginal) => {
    const actual = await importOriginal<{ HARVEST_POOL_HOOKS: readonly RelicPoolHook[] }>();
    return { ...actual, HARVEST_POOL_READY: actual.HARVEST_POOL_HOOKS.map((hook) => hook.id) };
});

const turn = (run: RunState, a: string, b: string): RunState => resolveBoardTurn(flipTile(flipTile(run, a), b));
const triggersOf = (run: RunState, id: RelicId) => (run.relicTriggers ?? []).filter((t) => t.id === id);
const stateOf = (run: RunState, id: string) => run.board?.tiles.find((t) => t.id === id)?.state;
const reaped = (run: RunState, id: RelicId): string[] => triggersOf(run, id).map((t) => (t.tileIds ?? [])[0]!.replace(/-\d$/, ''));

/** No two cards of one element side by side or corner to corner, so no match pops a neighbour; no pair lies in one row or column. */
const PLAIN_FLOOR = ['a:e b:t c:m d:b', 'c:m d:b a:e b:t', 'e:e f:t g:m h:b', 'g:m h:b e:e f:t'];
/** The same elements, with the a pair in one column (cells 0 and 8); the b pair is not in line. */
const LINE_FLOOR = ['a:e b:t c:m d:b', 'c:m d:b e:e b:t', 'a:e f:t g:m h:b', 'g:m h:b e:e f:t'];
/** Twelve pairs on a checkerboard of grove and frost (as `EIGHT_PAIRS_GROWN`): a match takes its own pair and nothing else. */
const WIDE_FLOOR = ['a:m b:b c:m d:b e:m f:b', 'f:b e:m b:b a:m d:b c:m', 'g:m h:b i:m j:b k:m l:b', 'l:b k:m h:b g:m j:b i:m'];

const at = (rows: readonly string[], relics: RelicId[], { rules = HARVEST_POOL_FROM, misses = 4 } = {}): RunState =>
    room(rows, { misses, run: { relics, runRulesVersion: rules } });

describe('the harvest relics (rules 126)', () => {
    it('are ready in this file, and act and shelve only from rules 126', () => {
        for (const id of HARVEST_RELIC_IDS) {
            expect(RELIC_POOL_READY.has(id), id).toBe(true);
            expect(relicPoolOffered(id, HARVEST_POOL_FROM), id).toBe(true);
            expect(relicPoolOffered(id, HARVEST_POOL_FROM - 1), id).toBe(false);
            expect(poolRelicLive({ relics: [id], runRulesVersion: HARVEST_POOL_FROM }, id), id).toBe(true);
            expect(poolRelicLive({ relics: [id], runRulesVersion: HARVEST_POOL_FROM - 1 }, id), id).toBe(false);
        }
    });

    describe('the reap', () => {
        it('takes the nearest pair with neither card turned since the study, never a Triples three or the last pair', () => {
            const board = at(PLAIN_FLOOR, []).board!;
            // Nearest the c pair's cells (2, 4), the c pair itself turned, is the a pair (0, 6).
            expect(reapTarget(board, [2, 4], ['c-1', 'c-2'])).toBe('a');
            // With an a card turned since the study too, the b pair (1, 7) ties the d pair (3, 5) and lies first.
            expect(reapTarget(board, [2, 4], ['c-1', 'c-2', 'a-2'])).toBe('b');
            expect(reapTarget(at(['a:e a:e b:t b:t'], []).board!, [0, 1], [])).toBe('a');
            expect(reapTarget(at(['a:e a:e'], []).board!, [0, 1], [])).toBeNull();
            // Three cards to a key is never one pair: the farther b pair is taken instead.
            expect(reapTarget(at(['c:m c:m a:e a:e a:e b:t b:t'], []).board!, [0, 1], ['c-1', 'c-2'])).toBe('b');
        });

        it('pays no score, counts no turn and spends no power', () => {
            let run = at(PLAIN_FLOOR, ['scythe']);
            let plain = at(PLAIN_FLOOR, []);
            for (const [a, b] of ([['a-1', 'a-2'], ['b-1', 'b-2'], ['c-1', 'c-2']] as const).slice(0, SCYTHE_EVERY)) {
                run = turn(run, a, b);
                plain = turn(plain, a, b);
            }
            expect(triggersOf(run, 'scythe')).toHaveLength(1);
            expect(run.stats.totalScore).toBe(plain.stats.totalScore);
            expect(run.turnsThisFloor).toBe(plain.turnsThisFloor);
            expect(run.powersUsedThisRun).toBe(plain.powersUsedThisRun);
            expect(run.board?.matchedPairs).toBe((plain.board?.matchedPairs ?? 0) + 1);
        });

        it('cells share a line in one row or one column', () => {
            expect(cellsInLine(4, 0, 2)).toBe(true);
            expect(cellsInLine(4, 1, 13)).toBe(true);
            expect(cellsInLine(4, 0, 5)).toBe(false);
        });
    });

    describe('Scythe', () => {
        it(`reaps on every match number ${SCYTHE_EVERY} of a floor, at most ${SCYTHE_PER_FLOOR} times a floor`, () => {
            let run = at(WIDE_FLOOR, ['scythe']);
            const pairs = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'];
            const counts: number[] = [];
            for (const key of pairs) {
                if (stateOf(run, `${key}-1`) !== 'hidden') continue;
                run = turn(run, `${key}-1`, `${key}-2`);
                counts.push(triggersOf(run, 'scythe').length);
            }
            // The count after each of the first two beats' matches (the combo's pops thin the board after that).
            expect(counts.slice(0, SCYTHE_EVERY * 2)).toEqual(Array.from({ length: SCYTHE_EVERY * 2 }, (_, index) => Math.floor((index + 1) / SCYTHE_EVERY)));
            const spent = room(PLAIN_FLOOR, { misses: 4, run: { relics: ['scythe'], runRulesVersion: HARVEST_POOL_FROM, relicUsesThisFloor: { scythe: SCYTHE_PER_FLOOR } } });
            const after = turn(turn(turn(spent, 'a-1', 'a-2'), 'b-1', 'b-2'), 'c-1', 'c-2');
            expect(triggersOf(after, 'scythe')).toEqual([]);
        });

        it('does nothing on rules 125', () => {
            const old = turn(turn(turn(at(PLAIN_FLOOR, ['scythe'], { rules: HARVEST_POOL_FROM - 1 }), 'a-1', 'a-2'), 'b-1', 'b-2'), 'c-1', 'c-2');
            expect(triggersOf(old, 'scythe')).toEqual([]);
            expect(stateOf(old, 'd-1')).toBe('hidden');
        });
    });

    describe('Sickle', () => {
        it(`reaps for a match in line and not for one off it, up to ${SICKLE_PER_FLOOR} times a floor`, () => {
            let run = at(LINE_FLOOR, ['sickle']);
            run = turn(run, 'b-1', 'b-2');
            expect(triggersOf(run, 'sickle')).toEqual([]);
            run = turn(run, 'a-1', 'a-2');
            // Nearest the a cells (0, 8): the c pair (2, 4).
            expect(reaped(run, 'sickle')).toEqual(['c']);
            const spent = room(LINE_FLOOR, { misses: 4, run: { relics: ['sickle'], runRulesVersion: HARVEST_POOL_FROM, relicUsesThisFloor: { sickle: SICKLE_PER_FLOOR } } });
            expect(triggersOf(turn(spent, 'a-1', 'a-2'), 'sickle')).toEqual([]);
        });
    });

    describe('Gleaner’s Basket', () => {
        /** The keys of pairs whose two cards are both still face down. */
        const hiddenPairs = (run: RunState): string[] =>
            [...new Set(run.board!.tiles.map((t) => t.pairKey))].filter((key) => run.board!.tiles.filter((t) => t.pairKey === key && t.state === 'hidden').length === 2);

        it(`reaps for a pair neither of whose cards was turned since the study, at most ${GLEANERS_BASKET_PER_FLOOR} times a floor`, () => {
            let run = at(WIDE_FLOOR, ['gleaners_basket']);
            run = turn(run, 'a-1', 'a-2');
            expect(triggersOf(run, 'gleaners_basket')).toHaveLength(1);
            // A miss turns one card of each of two pairs; matched later, neither pair is fresh, so nothing is reaped.
            const [x, y] = hiddenPairs(run);
            run = turn(run, `${x}-1`, `${y}-1`);
            run = turn(turn(run, `${x}-1`, `${x}-2`), `${y}-1`, `${y}-2`);
            expect(triggersOf(run, 'gleaners_basket')).toHaveLength(1);
            // A fresh pair reaps again; the floor's limit then holds.
            const [z] = hiddenPairs(run);
            run = turn(run, `${z}-1`, `${z}-2`);
            expect(triggersOf(run, 'gleaners_basket')).toHaveLength(2);
            for (let more = 0; more < GLEANERS_BASKET_PER_FLOOR; more += 1) {
                const [w] = hiddenPairs(run);
                if (w) run = turn(run, `${w}-1`, `${w}-2`);
            }
            expect(triggersOf(run, 'gleaners_basket')).toHaveLength(GLEANERS_BASKET_PER_FLOOR);
        });
    });
});
