import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { expectAll, finishable, FOLD_HALL, leftStanding, room, takenFrom } from '../../shared/test-hall-kit';

/** The Fold's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'fold-blocked',
        title: 'Blocked at the doorway',
        mechanic: 'A match anywhere but the doorway keeps its pop on its own side of the wall, even when the pop reaches the doorway itself.',
        graphMechanicIds: ['board.fold'],
        tryThis: 'Match the fire pair a on the top row: the fire beside it goes, right up to the doorway, and stops. Nothing in the far room moves.',
        build: () =>
            room(['x:t a:e a:e c:e c:e y:t', 'k:e k:e k2:e d:e d:e v:t', 'g:e g:e k2:e h:e h:e v:t', 'x:t q:b q:b z:m z:m y:t'], {
                level: 16,
                misses: 4,
                streak: 30,
                board: { fold: FOLD_HALL }
            }),
        script: [{ step: { do: 'match', pairKey: 'a' }, says: 'the pop reaches the doorway and stops at the wall', expect: expectAll(takenFrom(['k2']), leftStanding(['c', 'd', 'h']), finishable) }]
    }
];
