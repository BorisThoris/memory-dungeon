import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { room } from '../../shared/test-hall-kit';
import { endlessRentForFloor } from '../../shared/endless-rent-rules';

/** Endless Rent's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'endless-rent-unpaid',
        title: 'Endless: a floor that does not pay its rent',
        mechanic: "Past the Warden every floor owes a score; a clear that pays less than the floor's rent ends the run there.",
        graphMechanicIds: ['hazard.endless_rent'],
        tryThis: 'Clear this two-pair Endless floor with no chain behind you: it cannot pay floor 61\u2019s rent, and the run ends.',
        build: () => room(['a:e b:t', 'b:t a:e'], { level: 61, run: { endless: true, wardenOutcome: 'cleared' } }),
        script: [
            {
                step: { do: 'clear' },
                says: 'the clear pays less than the rent, and the depths collect',
                expect: (r) => {
                    const paid = r.lastLevelResult?.scoreGained ?? 0;
                    const rent = endlessRentForFloor(61, r.runRulesVersion);
                    if (paid >= rent) return `the floor paid ${paid} of a ${rent} rent`;
                    return r.status === 'gameOver' && r.runEndReason === 'rent_unpaid' ? null : `status ${r.status}, reason ${String(r.runEndReason)}`;
                }
            }
        ]
    }
];
