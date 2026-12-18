import { describe, expect, it } from 'vitest';
import type { RunState } from './contracts';
import {
    AUTHORED_CHALLENGES,
    allChallengesCompleted,
    challengeCompletedBy,
    challengeRunOptions,
    challengesCompleted,
    normalizeChallengesCompleted,
    recordChallengeCompleted
} from './authored-challenges';
import { createNewRun } from './run-creation-rules';
import { createDefaultSaveData, normalizeSaveData } from './save-data';
import { COSMETIC_CATALOG, getOwnedCosmeticIds } from './cosmetics';

const felled = (id: string): RunState => ({ ...createNewRun(0, { ...challengeRunOptions(AUTHORED_CHALLENGES.find((c) => c.id === id)!), runSeed: 7 }), challengeId: id, runEndReason: 'warden_cleared' });

describe('the authored challenges', () => {
    it('lists eight to twelve, each named, with a premise and a setup that is not the plain descent', () => {
        expect(AUTHORED_CHALLENGES.length).toBeGreaterThanOrEqual(8);
        expect(AUTHORED_CHALLENGES.length).toBeLessThanOrEqual(12);
        expect(new Set(AUTHORED_CHALLENGES.map((c) => c.id)).size).toBe(AUTHORED_CHALLENGES.length);
        for (const challenge of AUTHORED_CHALLENGES) {
            expect(challenge.name.length).toBeGreaterThan(0);
            expect(challenge.premise.endsWith('.')).toBe(true);
            expect(Object.keys(challengeRunOptions(challenge)).length).toBeGreaterThan(0);
            // Variety only: no challenge is calm, unrecorded or a study of mutators.
            expect(challenge.setup.pacing).toBe('standard');
            expect(challenge.setup.unrecorded).toBe(false);
        }
    });

    it('deals its setup: Every Vow is Wild under both vows', () => {
        const run = createNewRun(0, challengeRunOptions(AUTHORED_CHALLENGES.find((c) => c.id === 'every_vow')!));
        expect(run.wildMenuRun).toBe(true);
        expect(run.activeContract).toMatchObject({ noShuffle: true, maxPinsTotalRun: 10 });
    });

    it('is completed only by felling the Warden under it, recorded, and the mark is kept', () => {
        const run = felled('scholars_road');
        expect(challengeCompletedBy({ ...run, runEndReason: 'miss_budget' })).toBeNull();
        expect(challengeCompletedBy({ ...run, practiceMode: true })).toBeNull();
        expect(challengeCompletedBy({ ...run, descentPace: 'fast' })).toBeNull();
        const save = recordChallengeCompleted(createDefaultSaveData(), run);
        expect(challengesCompleted(save)).toEqual(['scholars_road']);
        expect(recordChallengeCompleted(save, run)).toBe(save);
        const reloaded = normalizeSaveData(JSON.parse(JSON.stringify(save)));
        expect(reloaded.playerStats?.challengesCompleted).toEqual(['scholars_road']);
        expect(normalizeChallengesCompleted(['nope', 'twin_vows', 'twin_vows', 3])).toEqual(['twin_vows']);
    });

    it('rewards a title at most, read off the list', () => {
        const rewards = Object.values(COSMETIC_CATALOG).filter((def) => def.earnedByChallenge !== undefined);
        expect(rewards.every((def) => def.slot === 'title' && def.gameplayAffecting === false)).toBe(true);
        let save = createDefaultSaveData();
        expect(getOwnedCosmeticIds(save)).not.toContain('title_vowbound');
        save = recordChallengeCompleted(save, felled('every_vow'));
        expect(getOwnedCosmeticIds(save)).toContain('title_vowbound');
        expect(getOwnedCosmeticIds(save)).not.toContain('title_trialmaster');
        for (const challenge of AUTHORED_CHALLENGES) save = recordChallengeCompleted(save, felled(challenge.id));
        expect(allChallengesCompleted(save)).toBe(true);
        expect(getOwnedCosmeticIds(save)).toEqual(expect.arrayContaining(['title_vowbound', 'title_lightless', 'title_trialmaster']));
    });
});
