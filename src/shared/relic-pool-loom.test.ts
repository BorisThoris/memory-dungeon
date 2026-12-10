import { describe, expect, it, vi } from 'vitest';
import type { RelicId, RunState } from './contracts';
import { flipTile, resolveBoardTurn } from './game';
import type { RelicPoolHook } from './relic-pool-hooks';
import { poolRelicLive, RELIC_POOL_READY, relicPoolOffered } from './relic-pool-rules';
import { cellsBetween, KINSHIP_KNOT_PER_FLOOR, LOOM_POOL_FROM, PENDULUM_EVERY, PENDULUM_PER_FLOOR } from './relic-pool-loom';
import { room } from './test-hall-kit';

/**
 * The loom relics (rules 123, built as 121; `relic-pool-loom.ts`) through the real seams: the turn and the flip. This file readies all
 * three, whatever the shipped ready list says, so the rules stay tested while a relic is held back.
 */
vi.mock('./relic-pool-loom', async (importOriginal) => {
    const actual = await importOriginal<{ LOOM_POOL_HOOKS: readonly RelicPoolHook[] }>();
    return { ...actual, LOOM_POOL_READY: actual.LOOM_POOL_HOOKS.map((hook) => hook.id) };
});

const IDS = ['kinship_knot', 'pendulum', 'surveyors_chain'] as const;
const turn = (run: RunState, a: string, b: string): RunState => resolveBoardTurn(flipTile(flipTile(run, a), b));
const triggersOf = (run: RunState, id: RelicId) => (run.relicTriggers ?? []).filter((t) => t.id === id);
const tileOf = (run: RunState, id: string) => run.board?.tiles.find((t) => t.id === id);

/**
 * Three Ember pairs (a, b, c), the a and b cards apart from every other Ember card (corners too), so no match pops a
 * neighbour, and a third Ember pair so the two the Knot leaves are not the element's last; x and w are two Tide pairs.
 */
const KNOT_FLOOR = ['a:e x:t y:m z:b b:e', 'x:t y:m z:b w:t v:m', 'c:e w:t v:m u:b q:t', 'b:e q:t u:b c:e a:e'];
/** One pair to a suit per row, so no match pops a neighbour. */
const MIXED_FLOOR = ['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'b:t a:e d:b c:m', 'f:t e:e h:b g:m'];
/** A row with the a pair at its two ends and four other cards between; the b pair side by side in one column; the h pair out of line. */
const CHAIN_FLOOR = ['a:e c:t d:m e:b f:t a:e', 'b:m g:b h:e i:t j:b k:e', 'b:m c:t d:m e:b f:t g:b', 'h:e i:t j:b k:e l:m l:m'];

const at = (rows: readonly string[], relics: RelicId[], { rules = LOOM_POOL_FROM, misses = 4, board = {} as Partial<NonNullable<RunState['board']>> } = {}): RunState =>
    room(rows, { misses, board, run: { relics, runRulesVersion: rules } });

describe('the loom relics (rules 123, built as 121)', () => {
    it('are ready in this file, and act and shelve only from rules 123', () => {
        for (const id of IDS) {
            expect(RELIC_POOL_READY.has(id), id).toBe(true);
            expect(relicPoolOffered(id, LOOM_POOL_FROM), id).toBe(true);
            expect(relicPoolOffered(id, LOOM_POOL_FROM - 1), id).toBe(false);
            expect(poolRelicLive({ relics: [id], runRulesVersion: LOOM_POOL_FROM }, id), id).toBe(true);
            expect(poolRelicLive({ relics: [id], runRulesVersion: LOOM_POOL_FROM - 1 }, id), id).toBe(false);
        }
    });

    describe('Kinship Knot', () => {
        it('matches two cards of one element once a floor, and lights the two it leaves as a pair', () => {
            const run = turn(at(KNOT_FLOOR, ['kinship_knot']), 'a-1', 'b-1');
            expect(tileOf(run, 'a-1')?.state).not.toBe('hidden');
            expect(tileOf(run, 'b-1')?.state).not.toBe('hidden');
            expect(run.board?.matchedPairs).toBe(1);
            expect(run.stats.mismatches ?? 0).toBe(0);
            // The old partners are one pair now, and lit.
            expect(tileOf(run, 'a-2')?.pairKey).toBe(tileOf(run, 'b-2')?.pairKey);
            expect([...(run.lanternLitTileIds ?? [])].sort()).toEqual(['a-2', 'b-2']);
            expect(triggersOf(run, 'kinship_knot')).toEqual([expect.objectContaining({ effect: 'reveal', amount: 2, tileIds: expect.arrayContaining(['a-2', 'b-2']) })]);
            // Every pair is still two cards, and the two left behind match each other.
            const counts = new Map<string, number>();
            for (const tile of run.board!.tiles) counts.set(tile.pairKey, (counts.get(tile.pairKey) ?? 0) + 1);
            expect([...counts.values()].every((n) => n === 2)).toBe(true);
            const next = turn(run, 'a-2', 'b-2');
            expect(next.stats.mismatches ?? 0).toBe(0);
            for (const id of ['a-2', 'b-2']) expect(tileOf(next, id)?.state, id).not.toBe('hidden');
            // The tie is spent for the floor: two Tide cards of different pairs now miss.
            const missed = turn(next, 'x-1', 'w-1');
            expect(missed.board?.matchedPairs).toBe(next.board?.matchedPairs);
            expect(missed.stats.mismatches).toBe(1);
            expect(triggersOf(missed, 'kinship_knot')).toHaveLength(KINSHIP_KNOT_PER_FLOOR);
        });

        it('does not tie cards of two elements, on a floor with a match rule, on rules 122, or for a run that does not hold it', () => {
            expect(turn(at(KNOT_FLOOR, ['kinship_knot']), 'a-1', 'x-1').stats.mismatches).toBe(1);
            for (const run of [at(KNOT_FLOOR, ['kinship_knot'], { board: { matchRule: 'opposites' } }), at(KNOT_FLOOR, ['kinship_knot'], { rules: LOOM_POOL_FROM - 1 }), at(KNOT_FLOOR, [])]) {
                const next = turn(run, 'a-1', 'b-1');
                expect(next.stats.mismatches).toBe(1);
                expect(triggersOf(next, 'kinship_knot')).toEqual([]);
            }
        });
    });

    describe('Pendulum', () => {
        it(`lights the partner of every ${PENDULUM_EVERY}rd card turned, up to ${PENDULUM_PER_FLOOR} times a floor`, () => {
            let run = at(MIXED_FLOOR, ['pendulum'], { misses: 12 });
            const lit: string[] = [];
            // Misses only, so every card turned stays on the board: a-1 b-1, c-1 d-1, ... and then the -2 halves.
            const order = ['a-1', 'b-1', 'c-1', 'd-1', 'e-1', 'f-1', 'g-1', 'h-1', 'b-2', 'a-2', 'd-2', 'c-2', 'f-2', 'e-2', 'h-2', 'g-2'];
            for (let index = 0; index + 1 < order.length; index += 2) {
                for (const id of [order[index]!, order[index + 1]!]) {
                    const before = run;
                    run = flipTile(run, id);
                    const fresh = (run.lanternLitTileIds ?? []).filter((tile) => !(before.lanternLitTileIds ?? []).includes(tile) || before === run);
                    if (triggersOf(run, 'pendulum').length > triggersOf(before, 'pendulum').length) lit.push(`${id}>${fresh.join(',')}`);
                }
                run = resolveBoardTurn(run);
            }
            // Beats on the 3rd, 6th, 9th and 12th cards: c-1, f-1, b-2 (whose partner b-1 is face down again) and c-2's turn.
            expect(lit).toHaveLength(PENDULUM_PER_FLOOR);
            expect(lit[0]).toBe('c-1>c-2');
            expect(lit[1]).toBe('f-1>f-2');
            expect(triggersOf(run, 'pendulum')).toHaveLength(PENDULUM_PER_FLOOR);
        });

        it('does nothing on rules 122, or for a run that does not hold it', () => {
            for (const start of [at(MIXED_FLOOR, ['pendulum'], { rules: LOOM_POOL_FROM - 1 }), at(MIXED_FLOOR, [])]) {
                const run = flipTile(resolveBoardTurn(flipTile(flipTile(start, 'a-1'), 'b-1')), 'c-1');
                expect(run.lanternLitTileIds ?? []).toEqual([]);
                expect(triggersOf(run, 'pendulum')).toEqual([]);
            }
        });
    });

    describe('Surveyor’s Chain', () => {
        it('counts the cells between two cells of one row or column, and none otherwise', () => {
            expect(cellsBetween(6, 0, 5)).toEqual([1, 2, 3, 4]);
            expect(cellsBetween(6, 6, 18)).toEqual([12]);
            expect(cellsBetween(6, 0, 1)).toEqual([]);
            expect(cellsBetween(6, 0, 7)).toEqual([]);
        });

        it('lights the face-down cards between a match in line', () => {
            const row = turn(at(CHAIN_FLOOR, ['surveyors_chain']), 'a-1', 'a-2');
            expect([...(row.lanternLitTileIds ?? [])].sort()).toEqual(['c-1', 'd-1', 'e-1', 'f-1']);
            expect(triggersOf(row, 'surveyors_chain')).toEqual([expect.objectContaining({ effect: 'light', amount: 4 })]);
            const column = turn(at(CHAIN_FLOOR, ['surveyors_chain']), 'b-1', 'b-2');
            expect(column.lanternLitTileIds ?? []).toEqual([]);
        });

        it('lights nothing for a match out of line, on rules 122, or for a run that does not hold it', () => {
            expect(turn(at(CHAIN_FLOOR, ['surveyors_chain']), 'h-1', 'h-2').lanternLitTileIds ?? []).toEqual([]);
            for (const run of [at(CHAIN_FLOOR, ['surveyors_chain'], { rules: LOOM_POOL_FROM - 1 }), at(CHAIN_FLOOR, [])]) {
                const next = turn(run, 'a-1', 'a-2');
                expect(triggersOf(next, 'surveyors_chain')).toEqual([]);
            }
        });
    });
});
