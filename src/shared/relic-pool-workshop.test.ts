import { describe, expect, it, vi } from 'vitest';
import type { RelicId, RunState } from './contracts';
import { applyPeek } from './board-power-actions';
import { flipTile, resolveBoardTurn } from './game';
import type { RelicPoolHook } from './relic-pool-hooks';
import { poolRelicLive, RELIC_POOL_READY, relicPoolOffered } from './relic-pool-rules';
import { ALMANAC_PER_FLOOR, GRAVEDIGGERS_SPADE_PER_FLOOR, JEWELERS_LOUPE_PER_FLOOR, spadeTarget, WORKSHOP_POOL_FROM } from './relic-pool-workshop';
import { room } from './test-hall-kit';

/**
 * The workshop relics (rules 120, `relic-pool-workshop.ts`) through the real seams: the peek, the turn and the flip. This
 * file readies all three, whatever the shipped ready list says, so the rules stay tested while a relic is held back.
 */
vi.mock('./relic-pool-workshop', async (importOriginal) => {
    const actual = await importOriginal<{ WORKSHOP_POOL_HOOKS: readonly RelicPoolHook[] }>();
    return { ...actual, WORKSHOP_POOL_READY: actual.WORKSHOP_POOL_HOOKS.map((hook) => hook.id) };
});

const IDS = ['jewelers_loupe', 'gravediggers_spade', 'almanac'] as const;
const turn = (run: RunState, a: string, b: string): RunState => resolveBoardTurn(flipTile(flipTile(run, a), b));
const triggersOf = (run: RunState, id: RelicId) => (run.relicTriggers ?? []).filter((t) => t.id === id);
const stateOf = (run: RunState, id: string) => run.board?.tiles.find((t) => t.id === id)?.state;

/** Mixed elements, one pair to a suit per row so no match pops a neighbour. */
const LOUPE_FLOOR = ['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'b:t a:e d:b c:m', 'f:t e:e h:b g:m'];
/**
 * The Spade's floor: four Ember pairs (a, b, c, d), each kept apart from the others by cards of other elements (corners
 * too), so no match's pop reaches another; d lies nearer the b pair than c does.
 */
const SPADE_FLOOR = ['a:e a:e x:t c:e c:e', 'y:m z:b x:t w:b v:m', 'b:e b:e y:m z:b w:b', 'v:m u:t u:t d:e d:e'];

const at = (rows: readonly string[], relics: RelicId[], { rules = WORKSHOP_POOL_FROM, misses = 4, board = {} as Partial<NonNullable<RunState['board']>> } = {}): RunState =>
    room(rows, { misses, board, run: { relics, runRulesVersion: rules, peekCharges: 5 } });

describe('the workshop relics (rules 120)', () => {
    it('are ready in this file, and act and shelve only from rules 120', () => {
        for (const id of IDS) {
            expect(RELIC_POOL_READY.has(id), id).toBe(true);
            expect(relicPoolOffered(id, WORKSHOP_POOL_FROM), id).toBe(true);
            expect(relicPoolOffered(id, WORKSHOP_POOL_FROM - 1), id).toBe(false);
            expect(poolRelicLive({ relics: [id], runRulesVersion: WORKSHOP_POOL_FROM }, id), id).toBe(true);
            expect(poolRelicLive({ relics: [id], runRulesVersion: WORKSHOP_POOL_FROM - 1 }, id), id).toBe(false);
        }
    });

    describe('Jeweler’s Loupe', () => {
        it('shows the peeked card’s partner, for the first peeks of a floor', () => {
            let run = at(LOUPE_FLOOR, ['jewelers_loupe']);
            const ids = ['a-1', 'b-1', 'c-1'];
            for (const [index, id] of ids.entries()) {
                const before = run;
                run = applyPeek(run, id);
                expect(run.peekRevealedTileIds).toContain(id);
                const partner = id.replace('-1', '-2');
                const fired = triggersOf(run, 'jewelers_loupe').length - triggersOf(before, 'jewelers_loupe').length;
                if (index < JEWELERS_LOUPE_PER_FLOOR) {
                    expect(run.lanternLitTileIds, id).toContain(partner);
                    expect(fired, id).toBe(1);
                } else {
                    expect(run.lanternLitTileIds ?? [], id).not.toContain(partner);
                    expect(fired, id).toBe(0);
                }
            }
        });

        it('does nothing on rules 119, or for a run that does not hold it', () => {
            for (const run of [at(LOUPE_FLOOR, ['jewelers_loupe'], { rules: WORKSHOP_POOL_FROM - 1 }), at(LOUPE_FLOOR, [])]) {
                const next = applyPeek(run, 'a-1');
                expect(next.lanternLitTileIds ?? []).toEqual([]);
                expect(triggersOf(next, 'jewelers_loupe')).toEqual([]);
            }
        });
    });

    describe('Gravedigger’s Spade', () => {
        it('takes the nearest face-down pair of the element after two matches of it in a row', () => {
            let run = at(SPADE_FLOOR, ['gravediggers_spade']);
            run = turn(run, 'a-1', 'a-2');
            expect(triggersOf(run, 'gravediggers_spade')).toEqual([]);
            run = turn(run, 'b-1', 'b-2');
            const fired = triggersOf(run, 'gravediggers_spade');
            expect(fired).toHaveLength(1);
            expect(fired[0]).toMatchObject({ effect: 'pop', amount: 1, tileIds: ['d-1', 'd-2'] });
            expect(stateOf(run, 'd-1')).toBe('removed');
            expect(stateOf(run, 'd-2')).toBe('removed');
            expect(stateOf(run, 'c-1')).toBe('hidden');
            expect(run.board?.matchedPairs).toBe(3);
            // The dig pays no score and counts no turn: the same two turns without the Spade score and count the same.
            const plain = turn(turn(at(SPADE_FLOOR, []), 'a-1', 'a-2'), 'b-1', 'b-2');
            expect(run.stats.totalScore).toBe(plain.stats.totalScore);
            expect(run.turnsThisFloor).toBe(plain.turnsThisFloor);
        });

        it('starts the row again after a miss, and after its own dig', () => {
            const missed = turn(turn(turn(at(SPADE_FLOOR, ['gravediggers_spade']), 'a-1', 'a-2'), 'x-1', 'y-1'), 'b-1', 'b-2');
            expect(triggersOf(missed, 'gravediggers_spade')).toEqual([]);
            expect(stateOf(missed, 'd-1')).toBe('hidden');
            const dug = turn(turn(at(SPADE_FLOOR, ['gravediggers_spade']), 'a-1', 'a-2'), 'b-1', 'b-2');
            expect(triggersOf(dug, 'gravediggers_spade')).toHaveLength(1);
            // The next Ember match starts a new row: no second dig on it.
            const next = turn(dug, 'c-1', 'c-2');
            expect(triggersOf(next, 'gravediggers_spade')).toHaveLength(1);
        });

        it('never takes a pair of another element, a pair with a card face up, or the floor’s last pair', () => {
            // The a and b pairs already taken, as after the two matches.
            const run = room(SPADE_FLOOR, { tiles: (tiles) => tiles.map((tile) => (tile.pairKey === 'a' || tile.pairKey === 'b' ? { ...tile, state: 'matched' as const } : tile)) });
            expect(spadeTarget(run.board!, 'tide', [0, 1])).toBe('x');
            expect(spadeTarget(run.board!, 'ember', [10, 11])).toBe('d');
            const up = flipTile(run, 'd-1');
            expect(spadeTarget(up.board!, 'ember', [10, 11])).toBe('c');
            expect(spadeTarget(at(['a:e a:e b:e b:e'], []).board!, 'ember', [0, 1])).toBe('a');
            expect(spadeTarget(at(['a:e a:e'], []).board!, 'ember', [0, 1])).toBeNull();
        });

        it('counts as no power spent, and takes the match’s own light off the pair it digs', () => {
            const lit = room(SPADE_FLOOR, { misses: 4, run: { relics: ['gravediggers_spade'], runRulesVersion: WORKSHOP_POOL_FROM, powersUsedThisRun: false } });
            const run = turn(turn(lit, 'a-1', 'a-2'), 'b-1', 'b-2');
            expect(triggersOf(run, 'gravediggers_spade')).toHaveLength(1);
            expect(run.powersUsedThisRun).toBe(false);
            for (const id of ['d-1', 'd-2']) expect(run.lanternLitTileIds ?? []).not.toContain(id);
        });

        it('on a Fold floor digs only in the match’s room, and never a card the turn itself dealt', () => {
            // The a and b pairs matched; the wall stands after column 1 with its door on row 0 (cells 1 and 2). The c pair
            // (cells 3, 4) and the d pair (18, 19) lie right of it.
            const board = room(SPADE_FLOOR, { tiles: (tiles) => tiles.map((tile) => (tile.pairKey === 'a' || tile.pairKey === 'b' ? { ...tile, state: 'matched' as const } : tile)) }).board!;
            const walled = { ...board, fold: { afterColumn: 1, doorRows: [0] } };
            // A match left of the wall, away from the door, reaches neither; one in the doorway reaches through it.
            expect(spadeTarget(walled, 'ember', [10, 11], walled)).toBeNull();
            expect(spadeTarget(walled, 'ember', [0, 1], walled)).toBe('c');
            // A match right of the wall takes the nearer d pair.
            expect(spadeTarget(walled, 'ember', [13], walled)).toBe('d');
            // The d pair dealt by the turn itself (not face down on the board the turn began on): passed over.
            const lay = { ...walled, tiles: walled.tiles.map((tile) => (tile.pairKey === 'd' ? { ...tile, state: 'removed' as const } : tile)) };
            expect(spadeTarget(walled, 'ember', [13], lay)).toBe('c');
        });

        it(`digs at most ${GRAVEDIGGERS_SPADE_PER_FLOOR} times a floor, and not on rules 119`, () => {
            const spent = room(SPADE_FLOOR, { misses: 4, run: { relics: ['gravediggers_spade'], runRulesVersion: WORKSHOP_POOL_FROM, relicUsesThisFloor: { gravediggers_spade: GRAVEDIGGERS_SPADE_PER_FLOOR } } });
            const after = turn(turn(spent, 'a-1', 'a-2'), 'b-1', 'b-2');
            expect(triggersOf(after, 'gravediggers_spade')).toEqual([]);
            expect(stateOf(after, 'd-1')).toBe('hidden');
            const old = turn(turn(at(SPADE_FLOOR, ['gravediggers_spade'], { rules: WORKSHOP_POOL_FROM - 1 }), 'a-1', 'a-2'), 'b-1', 'b-2');
            expect(triggersOf(old, 'gravediggers_spade')).toEqual([]);
            expect(stateOf(old, 'd-1')).toBe('hidden');
        });
    });

    describe('Almanac', () => {
        it('on a match-rule floor, lights the first card’s partner, a few times a floor', () => {
            let run = at(LOUPE_FLOOR, ['almanac'], { board: { matchRule: 'opposites' } });
            const opened: string[] = [];
            for (const [a, b] of [['a-1', 'b-1'], ['c-1', 'd-1'], ['e-1', 'f-1'], ['g-1', 'h-1']] as const) {
                const flipped = flipTile(run, a);
                opened.push((flipped.lanternLitTileIds ?? []).includes(a.replace('-1', '-2')) ? a : '-');
                run = resolveBoardTurn(flipTile(flipped, b));
            }
            expect(opened).toEqual(['a-1', 'c-1', 'e-1', 'g-1'].map((id, index) => (index < ALMANAC_PER_FLOOR ? id : '-')));
            expect(triggersOf(run, 'almanac')).toHaveLength(ALMANAC_PER_FLOOR);
        });

        it('lights nothing on a plain floor, or on rules 119', () => {
            for (const run of [at(LOUPE_FLOOR, ['almanac']), at(LOUPE_FLOOR, ['almanac'], { rules: WORKSHOP_POOL_FROM - 1, board: { matchRule: 'opposites' } })]) {
                const flipped = flipTile(run, 'a-1');
                expect(flipped.lanternLitTileIds ?? []).toEqual([]);
                expect(triggersOf(flipped, 'almanac')).toEqual([]);
            }
        });
    });
});
