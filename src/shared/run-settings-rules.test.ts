import { describe, expect, it } from 'vitest';
import type { Settings } from './contracts';
import { createNewRun } from './game-core';
import { createDefaultSaveData } from './save-data';
import { applyRunSettings } from './run-settings-rules';

describe('applyRunSettings', () => {
    it('copies player settings that affect run behavior without changing run identity', () => {
        const run = createNewRun(0, { runSeed: 123 });
        const settings: Settings = {
            ...createDefaultSaveData().settings,
            weakerShuffleMode: 'rows_only',
            shuffleScoreTaxEnabled: false,
            resolveDelayMultiplier: 0.5,
            echoFeedbackEnabled: false
        };

        const patched = applyRunSettings(run, settings);

        expect(patched).toMatchObject({
            runSeed: run.runSeed,
            weakerShuffleMode: 'rows_only',
            shuffleScoreTaxActive: false,
            resolveDelayMultiplier: 0.5,
            echoFeedbackEnabled: false
        });
    });

    it('waits on a miss when the setting asks, and always on a run that asked for it (Calm)', () => {
        const settings = createDefaultSaveData().settings;
        const run = createNewRun(0, { runSeed: 123 });
        expect(applyRunSettings(run, settings).waitOnMiss).toBe(false);
        expect(applyRunSettings(run, { ...settings, waitOnMiss: true }).waitOnMiss).toBe(true);
        const calm = createNewRun(0, { runSeed: 123, resolveDelayMultiplier: 1.35, waitOnMiss: true });
        expect(applyRunSettings(calm, { ...settings, waitOnMiss: false }).waitOnMiss).toBe(true);
    });
});
