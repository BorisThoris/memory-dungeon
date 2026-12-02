import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { room, statusIs } from '../../shared/test-hall-kit';

/** Sleepers's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'sleeper-wakes',
        title: 'Sleeper wakes',
        mechanic: 'From the Abyss some pairs are Sleepers: matched on a chain under three, they come back face down four turns later, in other cleared cells.',
        graphMechanicIds: ['board.sleepers'],
        tryThis: 'Match s with no chain behind you, then play four turns: s comes back, face down, somewhere else.',
        build: () => {
            const run = room(['s:e a:t b:m c:b', 'd:e e:t f:m g:b', 's:e a:t b:m c:b', 'd:e e:t f:m g:b'], { level: 41, misses: 6, streak: 0 });
            return { ...run, board: { ...run.board!, tiles: run.board!.tiles.map((tile) => (tile.pairKey === 's' ? { ...tile, sleeper: true } : tile)) } };
        },
        script: [
            { step: { do: 'match', pairKey: 's' }, says: 'a match under the chain of three: the Sleeper sleeps', expect: (r) => ((r.sleepingPairs ?? []).length === 1 ? null : `asleep ${(r.sleepingPairs ?? []).length}`) },
            { step: { do: 'match', pairKey: 'a' }, says: 'one turn', expect: statusIs('playing') },
            { step: { do: 'match', pairKey: 'b' }, says: 'two', expect: statusIs('playing') },
            { step: { do: 'missAny' }, says: 'three', expect: statusIs('playing') },
            {
                step: { do: 'missAny' },
                says: 'the fourth turn wakes it, face down, in other cells',
                expect: (r) => {
                    const cards = (r.board?.tiles ?? []).map((tile, index) => ({ tile, index })).filter(({ tile }) => tile.pairKey === 's');
                    return r.sleepersWokenThisFloor === 1 && cards.every(({ tile }) => tile.state === 'hidden') && cards.every(({ index }) => index !== 0 && index !== 8)
                        ? null
                        : `woken ${String(r.sleepersWokenThisFloor)}, s at ${cards.map(({ index, tile }) => `${index}:${tile.state}`).join(' ')}`;
                }
            }
        ]
    }
];
