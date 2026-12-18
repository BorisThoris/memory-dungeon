import { GAME_RULES_VERSION, type RunState } from './contracts';
import { trialShareKey, weeklyWeekKeyToUtcMs, weeklyWeekKeyUtc } from './daily-seed';
import { createRunFromShareKey } from './run-from-share-key';
import { createNewRun } from './run-creation-rules';
import { AUTHORED_CHALLENGES, challengeRunOptions } from './authored-challenges';
import { trialModifiersLine, weeklyTrialModifiers } from './trial-modifiers';

/**
 * The soak's trial runs (`run-soak.ts`, `soakRun`'s `trial`): each seeded week's run and each authored challenge, dealt the
 * way the game deals them (`runStartState.ts`), so the soak's invariants walk whole runs under every set. The seed is the
 * soak's own for a challenge (a fresh board each attempt), and the week's for a week.
 */
export interface SoakTrial {
    readonly label: string;
    readonly start: (seed: number) => RunState;
}

/** `count` consecutive weeks from `firstWeek`, each its own counted run on its own seed. */
export const soakWeeklyTrials = (firstWeek: string, count: number): SoakTrial[] => {
    const monday = weeklyWeekKeyToUtcMs(firstWeek) ?? 0;
    return Array.from({ length: count }, (_unused, index) => {
        const week = weeklyWeekKeyUtc(monday + index * 7 * 86_400_000);
        return {
            label: `${week}: ${trialModifiersLine(weeklyTrialModifiers(week))}`,
            start: () => ({ ...createRunFromShareKey(trialShareKey(week, GAME_RULES_VERSION), 0), dailySeed: { dateKey: week, counted: true } })
        };
    });
};

/** Every authored challenge, on the soak's seed. */
export const soakChallenges = (): SoakTrial[] =>
    AUTHORED_CHALLENGES.map((challenge) => ({
        label: `challenge ${challenge.id}`,
        start: (seed: number) => ({ ...createNewRun(0, { ...challengeRunOptions(challenge), gameMode: 'endless', runSeed: seed }), challengeId: challenge.id })
    }));
