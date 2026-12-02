import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { expectAll, isGone, missesAre, room, turnsAre } from '../../shared/test-hall-kit';
import { bombTargetTileId } from '../../shared/board-power-actions';

/** Bomb's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'bomb',
        title: 'The bomb',
        mechanic: 'Flip a card, bomb it: its pair leaves the board with no miss, no turn, no score.',
        graphMechanicIds: ['power.bomb'],
        tryThis: 'Press Bomb, then choose a card. You can also flip a card first and press Bomb.',
        // Uses the normal starting inventory, so this room catches an unreachable starter bomb.
        build: () => room(['a:e b:t', 'c:m a:e', 'b:t c:m']),
        script: [
            { step: { do: 'flip', tileId: 'b-1' }, says: 'one card face up lights the bomb', expect: (r) => (bombTargetTileId(r) === 'b-1' ? null : 'the bomb is not aimed at the flipped card') },
            { step: { do: 'bomb' }, says: 'pair b is gone, nothing else moved', expect: expectAll(isGone('b'), missesAre(3), turnsAre(0), (r) => (r.bombCharges === 0 ? null : `bombs ${r.bombCharges}`)) }
        ]
    }
];
