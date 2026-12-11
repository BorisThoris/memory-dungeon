import { describe, expect, it } from 'vitest';
import { type RunState } from './contracts';
import { buildBoard } from './board-generation';
import { createNewRun, finishMemorizePhase } from './game';
import { finalizeLevel } from './floor-clear-transition';
import { playerVisibleBoard } from './player-visible-board';
import { applySleeperTurn, dealSleepers, SLEEPER_FROM_FLOOR, SLEEPER_RULES_FROM, SLEEPER_STOLEN_LEAVES_LIST_FROM, SLEEPER_WAKE_TURNS, SLEEPER_WAKES_CLEAN_FROM, sleepersAfterTheft, sleepersForFloor, wakeSleeper } from './sleeper-rules';
import { TEST_HALL_RESEEDS, testHallRoom, walkTestHallRoom } from './test-hall-rooms';
// These tests name the floors the content was written for: the sixty-floor numbering (`descent-length-rules.ts`).
import { CLASSIC_DESCENT_RULES } from './descent-length-rules';

const abyssBoard = (seed = 7777) => buildBoard(SLEEPER_FROM_FLOOR, { runSeed: seed, runRulesVersion: CLASSIC_DESCENT_RULES, gameMode: 'endless', activeMutators: [] });

const abyssRun = (extra: Partial<RunState> = {}): RunState => {
    const base = finishMemorizePhase(createNewRun(0, { runSeed: 7777, gameMode: 'endless' }));
    const board = dealSleepers(abyssBoard(), { runSeed: 7777, rulesVersion: CLASSIC_DESCENT_RULES });
    return { ...base, status: 'playing', runRulesVersion: CLASSIC_DESCENT_RULES, board: { ...board, flippedTileIds: [] }, turnsThisFloor: 5, ...extra };
};

/** The run after a turn that matched the pair `pairKey`, at this chain. */
const matched = (run: RunState, pairKey: string, chain: number): RunState => ({
    ...run,
    turnsThisFloor: run.turnsThisFloor + 1,
    stats: { ...run.stats, currentStreak: chain },
    board: { ...run.board!, matchedPairs: run.board!.matchedPairs + 1, tiles: run.board!.tiles.map((tile) => (tile.pairKey === pairKey ? { ...tile, state: 'matched' as const } : tile)) }
});

describe('Sleepers (DGE-020)', () => {
    it('deals two Sleeper pairs a floor from 41, three from 51, and the screen never sees which', () => {
        expect(sleepersForFloor(SLEEPER_FROM_FLOOR - 1)).toBe(0);
        expect(sleepersForFloor(SLEEPER_FROM_FLOOR)).toBe(2);
        expect(sleepersForFloor(55)).toBe(3);
        const board = dealSleepers(abyssBoard(), { runSeed: 7777, rulesVersion: CLASSIC_DESCENT_RULES });
        expect(new Set(board.tiles.filter((tile) => tile.sleeper).map((tile) => tile.pairKey)).size).toBe(2);
        expect(playerVisibleBoard(board).tiles.some((tile) => tile.state === 'hidden' && tile.sleeper)).toBe(false);
        expect(dealSleepers(abyssBoard(), { runSeed: 7777, rulesVersion: SLEEPER_RULES_FROM - 1 }).tiles.some((tile) => tile.sleeper)).toBe(false);
    });

    it('a chain of three keeps a Sleeper down; less, and it sleeps', () => {
        const run = abyssRun();
        const pairKey = run.board!.tiles.find((tile) => tile.sleeper)!.pairKey;
        const held = applySleeperTurn(run, matched(run, pairKey, 3));
        expect(held.sleepingPairs ?? []).toEqual([]);
        expect(held.sleepersKeptDownThisFloor).toBe(1);
        const slept = applySleeperTurn(run, matched(run, pairKey, 2));
        expect(slept.sleepingPairs).toEqual([{ pairKey, wakeTurn: run.turnsThisFloor + 1 + SLEEPER_WAKE_TURNS }]);
    });

    it('wakes four turns later, face down, in two other cleared cells', () => {
        const run = abyssRun();
        const sleeperKey = run.board!.tiles.find((tile) => tile.sleeper)!.pairKey;
        const others = [...new Set(run.board!.tiles.filter((tile) => !tile.sleeper).map((tile) => tile.pairKey))].slice(0, 3);
        let current = applySleeperTurn(run, matched(run, sleeperKey, 1));
        const cellsBefore = current.board!.tiles.flatMap((tile, index) => (tile.pairKey === sleeperKey ? [index] : []));
        for (const key of others) current = applySleeperTurn(current, matched(current, key, 1));
        expect(current.sleepingPairs).toHaveLength(1);
        current = applySleeperTurn(current, { ...current, turnsThisFloor: current.turnsThisFloor + 1 });
        expect(current.sleepingPairs).toEqual([]);
        expect(current.sleepersWokenThisFloor).toBe(1);
        const cellsAfter = current.board!.tiles.flatMap((tile, index) => (tile.pairKey === sleeperKey ? [index] : []));
        expect(current.board!.tiles.filter((tile) => tile.pairKey === sleeperKey).every((tile) => tile.state === 'hidden')).toBe(true);
        expect(cellsAfter.some((cell) => cellsBefore.includes(cell))).toBe(false);
    });

    it('a held Sleeper wakes out of the Hold', () => {
        const run = abyssRun();
        const sleeperKey = run.board!.tiles.find((tile) => tile.sleeper)!.pairKey;
        const ids = run.board!.tiles.filter((tile) => tile.pairKey === sleeperKey).map((tile) => tile.id);
        let current = applySleeperTurn(run, { ...matched(run, sleeperKey, 1), holding: true, heldSeedIds: ids });
        for (let i = 0; i < 4; i += 1) current = applySleeperTurn(current, { ...current, turnsThisFloor: current.turnsThisFloor + 1 });
        expect(current.sleepersWokenThisFloor).toBe(1);
        expect(current.heldSeedIds).toEqual([]);
    });

    it('a board cleared with a Sleeper asleep wakes it, and the floor goes on', () => {
        const run = abyssRun();
        const sleeperKey = run.board!.tiles.find((tile) => tile.sleeper)!.pairKey;
        const cleared = { ...run.board!, matchedPairs: run.board!.pairCount, tiles: run.board!.tiles.map((tile) => ({ ...tile, state: 'matched' as const })) };
        const next = finalizeLevel({ ...run, board: cleared, sleepingPairs: [{ pairKey: sleeperKey, wakeTurn: 99 }] }, cleared);
        expect(next.status).toBe('playing');
        expect(next.board!.tiles.filter((tile) => tile.pairKey === sleeperKey).every((tile) => tile.state === 'hidden')).toBe(true);
        expect(wakeSleeper(cleared, sleeperKey, 'x').matchedPairs).toBe(cleared.matchedPairs - 1);
    });

    it('from rules 122 a Sleeper taken with vines or ice on it wakes free of them (soak, 2026-12-10)', () => {
        const run = abyssRun();
        const sleeperKey = run.board!.tiles.find((tile) => tile.sleeper)!.pairKey;
        // A pop took the Sleeper's cards with the realm's marks still on them; the rest of the board is cleared.
        const board = {
            ...run.board!,
            tiles: run.board!.tiles.map((tile) =>
                tile.pairKey === sleeperKey ? { ...tile, state: 'removed' as const, vined: true, bloom: true, frost: 2, fuse: 3, snowed: true } : { ...tile, state: 'matched' as const }
            )
        };
        const woken = (rulesVersion: number) => wakeSleeper(board, sleeperKey, 'x', new Set(), rulesVersion).tiles.filter((tile) => tile.pairKey === sleeperKey);
        for (const card of woken(SLEEPER_WAKES_CLEAN_FROM)) {
            expect(card.state).toBe('hidden');
            expect([card.vined, card.bloom, card.frost, card.fuse, card.snowed]).toEqual([undefined, undefined, undefined, undefined, undefined]);
        }
        // Older rules replay as they were: the marks come back with the card.
        expect(woken(SLEEPER_WAKES_CLEAN_FROM - 1).every((card) => card.state === 'hidden' && card.vined === true && card.frost === 2)).toBe(true);
    });

    it('a board cleared with a Sleeper that has nowhere to wake ends the floor (soak, 2026-11-27)', () => {
        const run = abyssRun();
        const sleeperKey = run.board!.tiles.find((tile) => tile.sleeper)!.pairKey;
        // The Sleeper's cards were taken off the board (a chain break spends them): nothing can wake.
        const cleared = {
            ...run.board!,
            matchedPairs: run.board!.pairCount,
            tiles: run.board!.tiles.filter((tile) => tile.pairKey !== sleeperKey).map((tile) => ({ ...tile, state: 'matched' as const })),
            spent: run.board!.tiles.filter((tile) => tile.pairKey === sleeperKey).map((tile) => ({ ...tile, state: 'removed' as const }))
        };
        expect(wakeSleeper(cleared, sleeperKey, 'x')).toBe(cleared);
        const next = finalizeLevel({ ...run, board: cleared, sleepingPairs: [{ pairKey: sleeperKey, wakeTurn: 99 }] }, cleared);
        expect(next.status).toBe('levelComplete');
        expect(next.sleepingPairs ?? []).toEqual([]);
    });

    it('a Sleeper the magpie takes back leaves the sleeping list from rules 124 (the owner\u2019s ruling, 2026-12-11)', () => {
        const asleep = [{ pairKey: 's', wakeTurn: 7 }, { pairKey: 't', wakeTurn: 9 }];
        expect(sleepersAfterTheft(asleep, 's', SLEEPER_STOLEN_LEAVES_LIST_FROM)).toEqual([{ pairKey: 't', wakeTurn: 9 }]);
        // Nothing to change: an older rules version, or a pair that was not asleep.
        expect(sleepersAfterTheft(asleep, 's', SLEEPER_STOLEN_LEAVES_LIST_FROM - 1)).toBeNull();
        expect(sleepersAfterTheft(asleep, 'u', SLEEPER_STOLEN_LEAVES_LIST_FROM)).toBeNull();
        expect(sleepersAfterTheft(undefined, 's', SLEEPER_STOLEN_LEAVES_LIST_FROM)).toBeNull();
    });

    it('the stolen-Sleeper rooms pass at rules 124 and fail at 123 on every walk', () => {
        for (const id of ['magpie-stolen-sleeper', 'magpie-stolen-sleeper-popped'] as const) {
            const hallRoom = testHallRoom(id);
            const at = (rulesVersion: number) => ({ ...hallRoom, build: () => ({ ...hallRoom.build(), runRulesVersion: rulesVersion }) });
            for (const runSeed of [null, ...TEST_HALL_RESEEDS]) {
                expect(walkTestHallRoom(at(SLEEPER_STOLEN_LEAVES_LIST_FROM), runSeed).failures, `${id} at ${String(runSeed)}`).toEqual([]);
                // At 123 the stolen pair stays asleep: it is counted kept down while face down, or wakes after the pop.
                const old = walkTestHallRoom(at(SLEEPER_STOLEN_LEAVES_LIST_FROM - 1), runSeed).failures;
                expect(old.some((failure) => failure.startsWith('step 4') && failure.includes('still asleep')), `${id} at ${String(runSeed)}: ${old.join(' | ')}`).toBe(true);
                expect(old.some((failure) => failure.includes(id === 'magpie-stolen-sleeper' ? 'kept down 1' : 'woken 1')), `${id} at ${String(runSeed)}: ${old.join(' | ')}`).toBe(true);
            }
        }
    });
});
