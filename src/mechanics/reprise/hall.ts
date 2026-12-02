import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { room, statusIs } from '../../shared/test-hall-kit';

/** Reprise's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'reprise-pays',
        title: 'Reprise pays three matches again',
        mechanic: 'From floor 11, once a floor, Reprise pays the last three turns again: each match its score and a link of the chain. No card moves, and no turn is counted.',
        graphMechanicIds: ['power.reprise'],
        tryThis: 'Match three pairs, then press Reprise: the three matches score again, and the chain climbs three more.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'i:m j:b k:e l:t', 'a:e b:t c:m d:b', 'e:e f:t g:m h:b', 'i:m j:b k:e l:t'], { level: 41, misses: 4 }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'one', expect: statusIs('playing') },
            { step: { do: 'match', pairKey: 'b' }, says: 'two', expect: statusIs('playing') },
            { step: { do: 'match', pairKey: 'c' }, says: 'three', expect: statusIs('playing') },
            {
                step: { do: 'reprise' },
                says: 'Reprise pays the three again, for no turn',
                expect: (r, b) => {
                    const owed = (b.repriseTurns ?? []).slice(-3).reduce((sum, turn) => sum + turn.score, 0);
                    return r.stats.totalScore - b.stats.totalScore === owed && owed > 0 && r.stats.currentStreak === b.stats.currentStreak + 3 && r.turnsThisFloor === b.turnsThisFloor && r.repriseUsedThisFloor
                        ? null
                        : `paid ${r.stats.totalScore - b.stats.totalScore} of ${owed}, chain ${b.stats.currentStreak} -> ${r.stats.currentStreak}, turns ${b.turnsThisFloor} -> ${r.turnsThisFloor}`;
                }
            }
        ]
    }
];
