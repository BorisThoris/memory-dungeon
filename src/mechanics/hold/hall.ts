import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { room } from '../../shared/test-hall-kit';
import { verbArrivingOn } from '../../shared/verb-staircase-rules';
import { heldPairCount } from '../../shared/hold-rules';

/** The Hold's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'verb-staircase-hold',
        title: 'The Hold on floor 5',
        mechanic: 'From rules 89 the Hold comes on floor 5, Carve on floor 7 and Reprise on floor 11: the deep verbs climb the Gate, and each is named on the floor it arrives.',
        graphMechanicIds: ['power.hold'],
        tryThis: 'On floor 5, with six links, Hold and match the fire pair a: Release breaks the fire beside it.',
        build: () => room(['a:e b:e c:e d:t', 'a:e b:e c:e d:t', 'e:m f:b g:m h:b', 'e:m f:b g:m h:b'], { level: 5, misses: 4, streak: 6, run: { holdLinks: 6 } }),
        script: [
            { step: { do: 'hold' }, says: 'floor 5 has the Hold, and six links arm it', expect: (r) => (r.holding && verbArrivingOn(r) === 'hold' ? null : `holding ${String(r.holding)}, arriving ${String(verbArrivingOn(r))}`) },
            { step: { do: 'match', pairKey: 'a' }, says: 'a held match', expect: (r) => (heldPairCount(r) === 1 ? null : `held ${heldPairCount(r)}`) },
            {
                step: { do: 'release' },
                says: 'the release breaks what the held pair reaches',
                expect: (r, b) => (r.board!.matchedPairs - b.board!.matchedPairs >= 1 && !r.holding ? null : `popped ${r.board!.matchedPairs - b.board!.matchedPairs}`)
            }
        ]
    },
    {
        id: 'hold-miss-halves',
        title: 'A miss halves the hold',
        mechanic: 'A miss while holding drops the oldest half of the held pairs; the stack never empties.',
        graphMechanicIds: ['power.hold'],
        tryThis: 'Hold, match a and d, then miss: one held pair is left, the newest.',
        build: () => room(['a:e b:e c:e d:t', 'a:e b:e c:e d:t', 'e:m f:b g:m h:b', 'e:m f:b g:m h:b'], { level: 13, misses: 4, streak: 6, run: { holdLinks: 6 } }),
        script: [
            { step: { do: 'hold' }, says: 'the Hold starts', expect: (r) => (r.holding ? null : 'the Hold did not start') },
            { step: { do: 'match', pairKey: 'a' }, says: 'one held', expect: (r) => (heldPairCount(r) === 1 ? null : `held ${heldPairCount(r)}`) },
            { step: { do: 'match', pairKey: 'd' }, says: 'two held', expect: (r) => (heldPairCount(r) === 2 ? null : `held ${heldPairCount(r)}`) },
            {
                step: { do: 'missAny' },
                says: 'the miss drops the oldest half: d is left, still held',
                expect: (r) => {
                    const left = r.heldSeedIds ?? [];
                    return r.holding && left.length === 2 && left.every((id) => id.startsWith('d-')) ? null : `held ${left.join(',')}`;
                }
            }
        ]
    }
];
