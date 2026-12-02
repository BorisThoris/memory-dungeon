import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { journaledOneTurn, room } from '../../shared/test-hall-kit';

/** Deterministic Gameplay Command Core's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'journal',
        title: 'The command journal',
        mechanic: 'Every turn is journaled as one command, match or miss, so a run can be replayed.',
        graphMechanicIds: ['core.gameplay_commands'],
        tryThis: 'Match a pair, then miss: each turn adds one line to the journal.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t']),
        script: [
            { step: { do: 'match', pairKey: 'a' }, says: 'the match is one journaled turn', expect: (r, b) => journaledOneTurn(r, b) },
            { step: { do: 'miss', a: 'b-1', b: 'c-1' }, says: 'the miss is one more', expect: (r, b) => journaledOneTurn(r, b) }
        ]
    }
];
