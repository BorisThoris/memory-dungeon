import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { room } from '../../shared/test-hall-kit';
import type { RunState } from '../../shared/contracts';

/** The restless floor's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'restless-floor',
        title: 'The restless floor',
        mechanic: 'Every third turn, hidden cards trade places.',
        graphMechanicIds: ['hazard.restless_floor'],
        tryThis: 'Play three turns and watch two face-down cards trade places on the third.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { mutators: ['restless_floor'] }),
        script: [
            { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'turn one, nothing moves', expect: (r) => (r.restlessDriftsThisFloor ?? 0) === 0 ? null : 'drifted on turn one' },
            { step: { do: 'miss', a: 'c-1', b: 'd-1' }, says: 'turn two, nothing moves', expect: (r) => (r.restlessDriftsThisFloor ?? 0) === 0 ? null : 'drifted on turn two' },
            {
                step: { do: 'miss', a: 'e-1', b: 'f-1' },
                says: 'turn three, hidden cards trade places',
                expect: (r, before) => {
                    if ((r.restlessDriftsThisFloor ?? 0) !== 1) return `drifts ${r.restlessDriftsThisFloor}`;
                    const order = (run: RunState) => (run.board?.tiles ?? []).map((t) => t.id).join(',');
                    return order(r) !== order(before) ? null : 'no card moved';
                }
            }
        ]
    }
];
