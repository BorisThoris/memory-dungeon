import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { room } from '../../shared/test-hall-kit';
import { dreadForRun, dreadTier } from '../../shared/dread-rules';

/** Dread's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'dread-stirs',
        title: 'Dread stirs',
        mechanic: 'Dread rises with every floor and never falls; floor 2 is always Quiet and the third floor of every run is Stirring.',
        graphMechanicIds: ['progression.dread'],
        tryThis: 'Clear floor 2 and descend: the run bar beside the floor turns from Quiet to Stirring, and named Stirring before it came.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 2 }),
        script: [
            {
                step: { do: 'clear' },
                says: 'floor 2 clears, still Quiet, with Stirring named as the next tier',
                expect: (r) => {
                    const reading = dreadTier(dreadForRun(r));
                    return reading.tier.id === 'quiet' && reading.next.id === 'stirring' ? null : `floor 2 reads ${reading.tier.name}, next ${reading.next.name}`;
                }
            },
            {
                step: { do: 'advance' },
                says: 'floor 3 opens Stirring, and Dread rose',
                expect: (r, b) => {
                    if (r.board?.level !== 3) return `descended to ${r.board?.level}`;
                    if (dreadForRun(r) <= dreadForRun(b)) return `Dread ${dreadForRun(b)} -> ${dreadForRun(r)}`;
                    return dreadTier(dreadForRun(r)).tier.id === 'stirring' ? null : `floor 3 reads ${dreadTier(dreadForRun(r)).tier.name}`;
                }
            }
        ]
    }
];
