import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { expectAll, isGone, isStanding, missesAre, room, turnsAre } from '../../shared/test-hall-kit';

/** Meteor Charge Inventory's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'meteor-strike',
        title: 'The meteor',
        mechanic: 'A meteor called on a card takes every pair it lands within reach of, partners and all, with no turn, no miss and no score.',
        graphMechanicIds: ['inventory.meteor_charge'],
        tryThis: 'Press Meteor, then choose the top-left card: it and its three neighbours go, and their partners with them.',
        build: () => room(['a:e b:t c:m d:b e:e', 'f:t g:e h:b i:m j:t', 'a:e b:t c:m d:b e:e', 'f:t g:e h:b i:m j:t'], { run: { meteorCharges: 1, meteorArmed: true } }),
        script: [
            {
                step: { do: 'meteor', tileId: 'a-1' },
                says: 'the corner and the three cards touching it go, with their partners across the board',
                expect: expectAll(isGone('a'), isGone('b'), isGone('f'), isGone('g'), isStanding('c'), isStanding('h'), missesAre(3), turnsAre(0), (r) =>
                    r.meteorCharges === 0 && r.board?.matchedPairs === 4 ? null : `meteors ${r.meteorCharges}, matched ${r.board?.matchedPairs}`)
            }
        ]
    }
];
