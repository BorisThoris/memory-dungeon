import type { TestHallRoom } from '../../shared/test-hall-rooms';
import { missesAre, room } from '../../shared/test-hall-kit';

/** Featured Objective Streak's rooms in the test hall, moved out of test-hall-rooms.ts by `yarn mechanics:migrate`. */
export const rooms: readonly TestHallRoom[] = [
    {
        id: 'featured-streak-miss',
        title: 'The objective streak, missed',
        mechanic: 'Clearing a floor without its featured objective takes two off the objective streak.',
        graphMechanicIds: ['objective.featured_streak'],
        tryThis: 'Your streak is three and the floor features Flip par. Miss three times, then clear: over par, the streak drops to one.',
        build: () => room(['a:e b:t c:m d:b', 'e:e f:t a:e b:t', 'c:m d:b e:e f:t'], { run: { featuredObjectiveStreak: 3 }, board: { featuredObjectiveId: 'flip_par' } }),
        script: [
            { step: { do: 'miss', a: 'a-1', b: 'b-1' }, says: 'a miss', expect: missesAre(2) },
            { step: { do: 'miss', a: 'c-1', b: 'd-1' }, says: 'a miss', expect: missesAre(1) },
            { step: { do: 'miss', a: 'e-1', b: 'f-1' }, says: 'a miss', expect: missesAre(0) },
            {
                step: { do: 'clear' },
                says: 'over par: no objective, no kicker, the streak falls by two',
                expect: (r) => {
                    const result = r.lastLevelResult;
                    if (r.status !== 'levelComplete' || !result) return `status ${r.status}`;
                    if ((result.turnsTaken ?? 0) <= (result.parTurns ?? 0)) return `took ${result.turnsTaken}, inside a par of ${result.parTurns}`;
                    return r.featuredObjectiveStreak === 1 && !result.featuredObjectiveCompleted && !result.objectiveBonusScore && !result.featuredObjectiveStreakBonus
                        ? null
                        : `streak ${r.featuredObjectiveStreak}, objective ${result.objectiveBonusScore}, kicker ${result.featuredObjectiveStreakBonus}`;
                }
            }
        ]
    }
];
