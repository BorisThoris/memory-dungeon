import { describe, expect, it } from 'vitest';

import { gameplayInteractionGraph } from './gameplay-interaction-graph';
import {
    MIN_TEST_HALL_CHECKS,
    TEST_HALL_CHECKED_ELSEWHERE,
    TEST_HALL_RESEEDS,
    TEST_HALL_ROOMS,
    playTestHallStep,
    testHallChecksByMechanic,
    testHallRoom,
    testHallStepRefusal,
    walkTestHallRoom
} from './test-hall-rooms';

/*
 * The test hall (`test-hall-rooms.ts`): every room's walkthrough, played through the game's own
 * functions, on every commit.
 */
describe('the test hall', () => {
    for (const hallRoom of TEST_HALL_ROOMS) {
        it(`${hallRoom.id}: ${hallRoom.mechanic}`, () => {
            expect(walkTestHallRoom(hallRoom).failures).toEqual([]);
        });
        if (!hallRoom.seedPinned) {
            it(`${hallRoom.id} holds at every reseed`, () => {
                for (const runSeed of TEST_HALL_RESEEDS) {
                    expect(walkTestHallRoom(hallRoom, runSeed).failures, `seed ${runSeed}`).toEqual([]);
                }
            });
        }
    }

    it('fails a turn step the rules refuse a card of, and says which card and why, rather than half-playing it', () => {
        // After the cohort room's first miss both water pairs are frozen; the fire card a-2 is free.
        const frozenRoom = testHallRoom('realm-frost-cohort');
        const run = playTestHallStep(frozenRoom.build(), frozenRoom.script[0]!.step)!;
        expect(run.board!.tiles.find((t) => t.id === 'b-2')!.frost).toBe(2);
        const refusedSteps = [
            { do: 'turn', a: 'a-2', b: 'b-2' },
            { do: 'miss', a: 'a-2', b: 'e-1' },
            { do: 'gambit', a: 'a-2', b: 'd-1', third: 'b-2' },
            { do: 'match', pairKey: 'b' }
        ] as const;
        for (const step of refusedSteps) {
            expect(playTestHallStep(run, step), JSON.stringify(step)).toBeNull();
            expect(testHallStepRefusal(run, step), JSON.stringify(step)).toMatch(/is frozen \(2 turns of ice\)$/u);
        }
        // A turn of free cards plays whole: both cards turned, a try counted, nothing left face up.
        const played = playTestHallStep(run, { do: 'turn', a: 'a-2', b: 'd-1' })!;
        expect(played.stats.tries).toBe(run.stats.tries + 1);
        expect(played.board!.flippedTileIds).toEqual([]);
        expect(testHallStepRefusal(run, { do: 'turn', a: 'a-2', b: 'd-1' })).toBeNull();
        // The walk names the refusal in the room's failure.
        const report = walkTestHallRoom({ ...frozenRoom, script: [frozenRoom.script[0]!, { step: { do: 'turn', a: 'a-2', b: 'b-2' }, says: 'a frozen second card', expect: () => null }] });
        expect(report.failures).toEqual([expect.stringContaining('could not be played (the rules refused card b-2: b-2 is frozen')]);
    });

    it('checks every mechanic at least twice, or names where it is checked instead', () => {
        const checks = testHallChecksByMechanic();
        const short = gameplayInteractionGraph.mechanics
            .filter((mechanic) => !(mechanic.id in TEST_HALL_CHECKED_ELSEWHERE))
            .filter((mechanic) => (checks.get(mechanic.id) ?? 0) < MIN_TEST_HALL_CHECKS)
            .map((mechanic) => `${mechanic.id} (${checks.get(mechanic.id) ?? 0})`);
        expect(short).toEqual([]);
        const known = new Set(gameplayInteractionGraph.mechanics.map((mechanic) => mechanic.id));
        for (const [id, where] of Object.entries(TEST_HALL_CHECKED_ELSEWHERE)) {
            expect(known.has(id), id).toBe(true);
            // A room for it retires the exemption.
            expect(checks.get(id) ?? 0, id).toBe(0);
            expect(where.length, id).toBeGreaterThan(40);
            expect(where.endsWith('.'), id).toBe(true);
        }
    });

    it('pins a room to its own seed only with a reason', () => {
        for (const hallRoom of TEST_HALL_ROOMS) {
            if (hallRoom.seedPinned !== undefined) expect(hallRoom.seedPinned.length, hallRoom.id).toBeGreaterThan(40);
        }
        expect(TEST_HALL_ROOMS.filter((hallRoom) => hallRoom.seedPinned).length).toBeLessThanOrEqual(3);
    });

    it('gives every room an id of its own, a title, something to try and a script', () => {
        expect(new Set(TEST_HALL_ROOMS.map((hallRoom) => hallRoom.id)).size).toBe(TEST_HALL_ROOMS.length);
        for (const hallRoom of TEST_HALL_ROOMS) {
            expect(hallRoom.title.trim(), hallRoom.id).not.toBe('');
            expect(hallRoom.tryThis.trim(), hallRoom.id).not.toBe('');
            expect(hallRoom.script.length, hallRoom.id).toBeGreaterThan(0);
        }
    });

    it('names only mechanics the interaction graph has, and at least one each', () => {
        /* Bombs, the store stop and relics shipped with no graph node, and their rooms said so with
           an empty list. A room with nothing to name is a mechanic the graph cannot see. */
        const known = new Set(gameplayInteractionGraph.mechanics.map((mechanic) => mechanic.id));
        for (const hallRoom of TEST_HALL_ROOMS) {
            expect(hallRoom.graphMechanicIds.length, hallRoom.id).toBeGreaterThan(0);
            for (const id of hallRoom.graphMechanicIds) {
                expect(known.has(id), `${hallRoom.id} names ${id}`).toBe(true);
            }
        }
    });
});
