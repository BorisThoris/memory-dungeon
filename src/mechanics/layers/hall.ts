import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { expectAll, finishable, isGone, layeredRoom, risenAt, statusIs } from '../../shared/test-hall-kit';

/** Layers's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'layers-rise',
        title: 'A pair reveals two beneath',
        mechanic: 'In the Deep some cells hide a second card. When the card on top leaves, the card beneath rises into its cell, face down, and the floor is not done until nothing is left beneath.',
        graphMechanicIds: ['board.layers'],
        tryThis: 'Match the fire pair a: the two bone cards x rise into its cells, face down. Match them, then the rest, and the floor clears.',
        build: () => layeredRoom(['a:e b:t c:m', 'a:e b:t c:m'], ['x:b . .', 'x:b . .'], { level: 25, misses: 4 }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'the cards beneath rise into the cells a left', expect: expectAll(risenAt(0, 'x-1'), risenAt(3, 'x-2'), finishable) },
            { step: { do: 'match', pairKey: 'x' }, says: 'the risen pair is a pair like any other', expect: expectAll(isGone('x'), finishable) },
            { step: { do: 'match', pairKey: 'b' }, says: 'one more pair', expect: statusIs('playing') },
            { step: { do: 'match', pairKey: 'c' }, says: 'nothing waits beneath, so the floor clears', expect: statusIs('levelComplete') }
        ]
    }
];
