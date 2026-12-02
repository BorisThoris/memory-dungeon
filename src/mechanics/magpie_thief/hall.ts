import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { isGone, room, standing } from '../../shared/test-hall-kit';

/** The magpie's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'magpie',
        title: 'The magpie',
        mechanic: 'Every third miss of the run, the magpie takes a matched pair back.',
        graphMechanicIds: ['hazard.magpie_thief'],
        tryThis: 'Match a, then miss three times: the bird puts a pair back face down.',
        build: () => room(['a:e b:t c:m d:b', 'a:e b:t c:m d:b'], { mutators: ['magpie_thief'], misses: 4 }),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'a is matched', expect: isGone('a') },
            { step: { do: 'miss', a: 'b-1', b: 'c-1' }, says: 'miss one', expect: (r) => (r.magpieTheftsThisFloor === 0 ? null : 'stole on miss one') },
            { step: { do: 'miss', a: 'b-1', b: 'd-1' }, says: 'miss two', expect: (r) => (r.magpieTheftsThisFloor === 0 ? null : 'stole on miss two') },
            { step: { do: 'miss', a: 'c-1', b: 'd-1' }, says: 'miss three: the bird takes a back', expect: (r) => (r.magpieTheftsThisFloor === 1 && standing(r, 'a') ? null : `thefts ${r.magpieTheftsThisFloor}, a standing ${standing(r, 'a')}`) }
        ]
    }
];
