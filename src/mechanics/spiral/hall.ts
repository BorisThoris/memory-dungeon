import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { realmRun, room, statusIs } from '../../shared/test-hall-kit';

/** The Spiral's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'spiral-ring',
        title: 'The outer ring falls',
        mechanic: 'On a Spiral the board is rings: clear the outer ring and it seals, off the board for the floor, and fresh pairs are dealt into the cleared cells inside it.',
        graphMechanicIds: ['board.spiral'],
        tryThis: 'Match y inside, then the six pairs round the edge: the edge seals, and a fresh pair is dealt where y stood.',
        build: () => room(['a:e b:t c:e d:t', 'e:m y:b z:m f:b', 'f:b z:m y:b e:m', 'd:t c:e b:t a:e'], { level: 44, misses: 6, board: { floorArchetypeId: 'spiral_hall', floorTag: 'normal' }, run: realmRun('storm', 'calm') }),
        script: [
            { step: { do: 'match', pairKey: 'y' }, says: 'an inner pair first', expect: statusIs('playing') },
            // No element twice in a row: nothing primes a reaction, so nothing pops (a calm realm pops only on a reaction).
            ...(['a', 'b', 'c', 'd', 'e'] as const).map((pairKey) => ({ step: { do: 'match' as const, pairKey }, says: `the edge: ${pairKey}`, expect: statusIs('playing') })),
            {
                step: { do: 'match', pairKey: 'f' },
                says: 'the last of the edge seals it, and a fresh pair fills the cleared cells inside',
                expect: (r) => {
                    const sealed = (r.board?.tiles ?? []).filter((tile) => tile.sealed).length;
                    const hidden = (r.board?.tiles ?? []).filter((tile) => tile.state === 'hidden');
                    return r.status === 'playing' && r.board?.spiralRingsSealed === 1 && sealed === 12 && hidden.length === 4 && hidden.some((tile) => tile.pairKey.includes('spiral'))
                        ? null
                        : `status ${r.status}, rings ${String(r.board?.spiralRingsSealed)}, sealed ${sealed}, hidden ${hidden.map((tile) => tile.id).join(',')}`;
                }
            }
        ]
    }
];
