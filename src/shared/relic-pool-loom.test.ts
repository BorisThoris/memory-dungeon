import { describe, expect, it, vi } from 'vitest';
import type { RelicId, RunState } from './contracts';
import { flipTile, resolveBoardTurn } from './game';
import type { RelicPoolHook } from './relic-pool-hooks';
import { poolRelicLive, RELIC_POOL_READY, relicPoolOffered } from './relic-pool-rules';
import { missBankCap, missesLeft } from './miss-bank';
import { KINSHIP_KNOT_PER_FLOOR, LOOM_POOL_FROM, LOOM_RETIED_FROM, PENDULUM_EVERY, PENDULUM_PER_FLOOR, SURVEYORS_CHAIN_CARDS, surveyorsChainLights } from './relic-pool-loom';
import { room } from './test-hall-kit';

/**
 * The loom relics (rules 123, built as 121; the Knot and the Chain redesigned at rules 125; `relic-pool-loom.ts`) through the real seams: the turn and the flip. This file readies all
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

/** Three Ember pairs (a, b, c) and Tide pairs (x, w, q) among Moss and Bone ones. */
const KNOT_FLOOR = ['a:e x:t y:m z:b b:e', 'x:t y:m z:b w:t v:m', 'c:e w:t v:m u:b q:t', 'b:e q:t u:b c:e a:e'];
/** One pair to a suit per row, so no match pops a neighbour. */
const MIXED_FLOOR = ['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'b:t a:e d:b c:m', 'f:t e:e h:b g:m'];
/** A row with the a pair at its two ends and four other cards between; the b pair side by side in one column; the h pair out of line. */
const CHAIN_FLOOR = ['a:e c:t d:m e:b f:t a:e', 'b:m g:b h:e i:t j:b k:e', 'b:m c:t d:m e:b f:t g:b', 'h:e i:t j:b k:e l:m l:m'];

const at = (rows: readonly string[], relics: RelicId[], { rules = LOOM_RETIED_FROM, misses = 4, board = {} as Partial<NonNullable<RunState['board']>> } = {}): RunState =>
    room(rows, { misses, board, run: { relics, runRulesVersion: rules } });

describe('the loom relics (rules 123, built as 121; the Knot and the Chain from rules 125)', () => {
    it('are ready in this file, and act and shelve only from their rules: 123 for the Pendulum, 125 for the Knot and the Chain', () => {
        for (const id of IDS) {
            const from = id === 'pendulum' ? LOOM_POOL_FROM : LOOM_RETIED_FROM;
            expect(RELIC_POOL_READY.has(id), id).toBe(true);
            expect(relicPoolOffered(id, from), id).toBe(true);
            expect(relicPoolOffered(id, from - 1), id).toBe(false);
            expect(poolRelicLive({ relics: [id], runRulesVersion: from }, id), id).toBe(true);
            expect(poolRelicLive({ relics: [id], runRulesVersion: from - 1 }, id), id).toBe(false);
        }
    });

    describe('Kinship Knot', () => {
        it('puts a spent miss back for two matches in a row of one element, once a floor', () => {
            const missed = turn(at(KNOT_FLOOR, ['kinship_knot']), 'x-1', 'y-1');
            const first = turn(missed, 'a-1', 'a-2');
            expect(missesLeft(first)).toBe(missesLeft(missed));
            expect(triggersOf(first, 'kinship_knot')).toEqual([]);
            const tied = turn(first, 'b-1', 'b-2');
            expect(missesLeft(tied)).toBe(missesLeft(first)! + 1);
            expect(triggersOf(tied, 'kinship_knot')).toEqual([expect.objectContaining({ effect: 'life', amount: 1 })]);
            // Once a floor: a third Ember match in the row gives nothing more.
            const spentAgain = turn(tied, 'x-1', 'y-1');
            const third = turn(turn(spentAgain, 'w-1', 'w-2'), 'q-1', 'q-2');
            expect(missesLeft(third)).toBe(missesLeft(spentAgain));
            expect(triggersOf(third, 'kinship_knot')).toHaveLength(KINSHIP_KNOT_PER_FLOOR);
        });

        it('needs the two matches in a row: a match of another element or a miss between starts the row again', () => {
            const spent = turn(at(KNOT_FLOOR, ['kinship_knot']), 'x-1', 'y-1');
            const broken = turn(turn(turn(spent, 'a-1', 'a-2'), 'x-1', 'x-2'), 'b-1', 'b-2');
            expect(triggersOf(broken, 'kinship_knot')).toEqual([]);
            const missedBetween = turn(turn(turn(spent, 'a-1', 'a-2'), 'w-1', 'y-1'), 'b-1', 'b-2');
            expect(triggersOf(missedBetween, 'kinship_knot')).toEqual([]);
        });

        it('on a full bank holds, and forgives the floor’s next miss whole', () => {
            const full = at(KNOT_FLOOR, ['kinship_knot'], { misses: 5 });
            expect(missesLeft(full)).toBe(missBankCap(full));
            const held = turn(turn(full, 'a-1', 'a-2'), 'b-1', 'b-2');
            // Nothing to put back: the knot holds, told when it forgives.
            expect(missesLeft(held)).toBe(missesLeft(full));
            expect(triggersOf(held, 'kinship_knot')).toEqual([]);
            // The Tide match pops the x pair beside it; y and z are a Moss and a Bone card.
            const forgiven = turn(turn(held, 'w-1', 'w-2'), 'y-1', 'z-1');
            expect(missesLeft(forgiven)).toBe(missesLeft(full));
            expect(triggersOf(forgiven, 'kinship_knot')).toEqual([expect.objectContaining({ effect: 'free_miss', amount: 1 })]);
            const charged = turn(forgiven, 'y-1', 'z-1');
            expect(missesLeft(charged)).toBe(missesLeft(full)! - 1);
            expect(triggersOf(charged, 'kinship_knot')).toHaveLength(1);
        });

        it('gives nothing on rules 124, or for a run that does not hold it', () => {
            for (const run of [at(KNOT_FLOOR, ['kinship_knot'], { rules: LOOM_RETIED_FROM - 1 }), at(KNOT_FLOOR, [])]) {
                const next = turn(turn(turn(run, 'x-1', 'y-1'), 'a-1', 'a-2'), 'b-1', 'b-2');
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
        it('picks the nearest face-down cards in the matched cards’ rows and columns, skipping the turned ones', () => {
            const board = at(CHAIN_FLOOR, []).board!;
            // Nearest first (row-and-column steps to the nearer matched card), ties to the one first on the board.
            expect(surveyorsChainLights(board, [0, 5], [])).toEqual(['c-1', 'f-1', 'b-1', 'k-1'].slice(0, SURVEYORS_CHAIN_CARDS));
            expect(surveyorsChainLights(board, [0, 5], ['c-1'])).toEqual(['f-1', 'b-1', 'k-1'].slice(0, SURVEYORS_CHAIN_CARDS));
            expect(surveyorsChainLights(board, [0, 5], ['c-1', 'f-1', 'b-1', 'k-1'])).toEqual(['d-1', 'e-1', 'b-2'].slice(0, SURVEYORS_CHAIN_CARDS));
            expect(surveyorsChainLights(board, [0, 5], [])).toHaveLength(SURVEYORS_CHAIN_CARDS);
        });

        it('lights them on a match, not the cards turned since the study', () => {
            const plain = turn(at(CHAIN_FLOOR, ['surveyors_chain']), 'a-1', 'a-2');
            expect([...(plain.lanternLitTileIds ?? [])].sort()).toEqual(['c-1', 'f-1'].slice(0, SURVEYORS_CHAIN_CARDS).sort());
            expect(triggersOf(plain, 'surveyors_chain')).toEqual([expect.objectContaining({ effect: 'light', amount: SURVEYORS_CHAIN_CARDS })]);
            const afterMiss = turn(turn(at(CHAIN_FLOOR, ['surveyors_chain']), 'c-1', 'd-1'), 'a-1', 'a-2');
            expect([...(afterMiss.lanternLitTileIds ?? [])].sort()).toEqual(['f-1', 'b-1'].slice(0, SURVEYORS_CHAIN_CARDS).sort());
        });

        it('lights nothing on rules 124, or for a run that does not hold it', () => {
            for (const run of [at(CHAIN_FLOOR, ['surveyors_chain'], { rules: LOOM_RETIED_FROM - 1 }), at(CHAIN_FLOOR, [])]) {
                const next = turn(run, 'a-1', 'a-2');
                expect(triggersOf(next, 'surveyors_chain')).toEqual([]);
            }
        });
    });
});
