import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { realmRun, room } from '../../shared/test-hall-kit';
import { canRingStillBell } from '../../shared/still-bell-rules';

/** Still Bell Charge Inventory's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'still-bell-quiet',
        title: 'The still bell with nothing held',
        mechanic: 'The still bell only rings when the realm is holding cards: on a free board, or off a realm floor, it stays silent.',
        graphMechanicIds: ['inventory.still_bell_charge'],
        tryThis: 'A frost floor with nothing frozen: the Bell will not ring.',
        build: () => room(['a:e b:t', 'b:t a:e'], { run: realmRun('frost', 'calm', { stillBellCharges: 1 }) }),
        script: [
            { step: { do: 'flip', tileId: 'a-1' }, says: 'nothing held: the bell is silent, with or without a card up', expect: (r) => (canRingStillBell(r) || canRingStillBell({ ...r, board: { ...r.board!, flippedTileIds: [] } }) ? 'the bell would ring over a free board' : null) }
        ]
    }
];
