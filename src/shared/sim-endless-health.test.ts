import { describe, expect, it } from 'vitest';
import { analyzeEndlessSimulationHealth } from '../../scripts/sim-endless';
import { getFindableSpawnWeightRows } from './findables';
// The sixty-floor numbering the content was written for (`descent-length-rules.ts`), as in `sim-endless-output.test.ts`.
import { CLASSIC_DESCENT_RULES } from './descent-length-rules';
import { censusTimeout } from '../test/censusTimeout';

/*
 * The two-hundred-floor health report, split from `sim-endless-output.test.ts`: at two minutes it was most
 * of that file, and on a core of its own in vitest's census project (`vitest.config.mts`) it no longer
 * waits behind the rest of it.
 */
describe('sim-endless health over two hundred floors', () => {
    it('turns endless route, reward, and trait health into a gateable report', () => {
        // Two hundred floors, as the gate runs it: past that a board is thousands of pairs (the deep
        // floor in `sim-endless-output.test.ts` covers those sizes).
        const health = analyzeEndlessSimulationHealth({
            floors: 200,
            runSeed: 42_001,
            rulesVersion: CLASSIC_DESCENT_RULES
        });

        expect(health.ok).toBe(true);
        expect(health.issues).toEqual([]);
        expect(health.metrics).toMatchObject({
            deadTraitFloors: 0,
            fairnessIssueCodes: [],
            fairnessIssueFloors: 0,
            fairnessIssueTypes: 0,
            playableFailureDetails: [],
            playableIssueFloors: 0,
            playableIssueReasons: [],
            rewardKinds: getFindableSpawnWeightRows().length
        });
        expect(health.metrics.playableCheckedFloors).toBeGreaterThan(80);
        expect(health.metrics.mechanicsUnderPlayed).toEqual([]);
        expect(health.metrics.routeKinds).toBeGreaterThanOrEqual(8);
        expect(health.metrics.traitFloorShare).toBeGreaterThanOrEqual(0.8);
        expect(health.metrics.traitMatchRouteFloorShare).toBeGreaterThanOrEqual(0.95);
        expect(health.metrics.traitRewardFloorShare).toBeGreaterThanOrEqual(0.8);
        expect(health.metrics.traitBoardPowerInteractionFloorShare).toBeGreaterThanOrEqual(0.7);
        expect(health.metrics.traitSwapSetupFloorShare).toBeGreaterThanOrEqual(0.1);
    }, censusTimeout(300_000));
});
