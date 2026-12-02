import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { costsNothing, expectAll, finishable, isGone, oddRoom, statusIs, suitIs } from '../../shared/test-hall-kit';

/** Turncoat pair's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'turncoat',
        title: 'Turncoat (runs before rules 108): the pair that changes element',
        mechanic: 'A Turncoat pair turns to its next element every turn, match or miss, both halves together. Its back shows what it is; its badge shows what it will be. It counts as what it is when it is matched.',
        graphMechanicIds: ['board.turncoat_pair'],
        tryThis: 'Pair a is a Turncoat: fire now, water next. Miss anything and watch both of its backs turn to water; match anything and they turn back.',
        build: () => oddRoom((t) => ({ ...t, turncoat: 'tide' as const })),
        script: [
            { step: { do: 'miss', a: 'c-1', b: 'd-1' }, says: 'a miss is a turn: both halves are water now, and promise fire', expect: expectAll(suitIs('a', 'tide', 'ember'), (r) => (r.turncoatTurnsThisFloor === 1 ? null : `turns counted ${r.turncoatTurnsThisFloor}`), finishable) },
            { step: { do: 'match', pairKey: 'h' }, says: 'a match is a turn too: it is fire again', expect: expectAll(suitIs('a', 'ember', 'tide'), finishable) },
            { step: { do: 'peek', tileId: 'b-1' }, says: 'a peek is not a turn, and it does not turn', expect: expectAll(suitIs('a', 'ember', 'tide'), costsNothing) },
            { step: { do: 'match', pairKey: 'a' }, says: 'matched, it is a pair like any other and leaves its mark behind', expect: expectAll(isGone('a'), (r) => (r.board!.tiles.some((t) => t.turncoat != null) ? 'a gone card is still a Turncoat' : null)) },
            { step: { do: 'clear' }, says: 'the floor still clears', expect: statusIs('levelComplete') }
        ]
    }
];
