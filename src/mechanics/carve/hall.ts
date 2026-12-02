import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { carvedGone, room } from '../../shared/test-hall-kit';

/** Carve's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'carve-right',
        title: 'Carve right',
        mechanic: 'From floor 7, Carve spends two links of the chain to aim the next pop: it takes the cards on the carved side first and walks one further along it.',
        graphMechanicIds: ['power.carve'],
        tryThis: 'Carve right and match m: the pop takes b, to the right, where it would have taken a.',
        build: () => room(['a:e a:e m:e m:e b:e b:e', 'c:t d:m c:t d:m e:b e:b', 'x:e y:e x:e y:e z:t z:t'], { level: 25, misses: 4, streak: 3, run: { holdLinks: 4 } }),
        script: [
            { step: { do: 'carve', direction: 'right' }, says: 'two links aim the pop right', expect: (r) => (r.carveDirection === 'right' && r.holdLinks === 2 && r.turnsThisFloor === 0 ? null : `carve ${String(r.carveDirection)}, links ${String(r.holdLinks)}, turns ${r.turnsThisFloor}`) },
            {
                step: { do: 'match', pairKey: 'm' },
                says: 'the pop takes the pair to the right, and the carve is spent',
                expect: (r) => (carvedGone(r, 'b') && !carvedGone(r, 'a') && r.carveDirection == null ? null : `a gone ${carvedGone(r, 'a')}, b gone ${carvedGone(r, 'b')}, carve ${String(r.carveDirection)}`)
            }
        ]
    },
    {
        id: 'carve-no-target',
        title: 'Carve has no target',
        mechanic: 'A carve with nothing on its side still spends its links: the pop falls back to its plain order, and the carve is gone.',
        graphMechanicIds: ['power.carve'],
        tryThis: 'Carve up from the top row and match m: the pop takes a as it always would.',
        build: () => room(['a:e a:e m:e m:e b:e b:e', 'c:t d:m c:t d:m e:b e:b', 'x:e y:e x:e y:e z:t z:t'], { level: 25, misses: 4, streak: 3, run: { holdLinks: 4 } }),
        script: [
            { step: { do: 'carve', direction: 'up' }, says: 'the carve points off the board', expect: (r) => (r.carveDirection === 'up' ? null : `carve ${String(r.carveDirection)}`) },
            {
                step: { do: 'match', pairKey: 'm' },
                says: 'the plain pop takes a, and the carve is spent all the same',
                expect: (r) => (carvedGone(r, 'a') && !carvedGone(r, 'b') && r.carveDirection == null && r.carvesSpentThisFloor === 1 ? null : `a gone ${carvedGone(r, 'a')}, b gone ${carvedGone(r, 'b')}, carve ${String(r.carveDirection)}`)
            }
        ]
    }
];
