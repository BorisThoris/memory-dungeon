import { describe, expect, it } from 'vitest';
import { GAME_RULES_VERSION } from '../../shared/contracts';
import { dailySeedForDateKey, weeklyShareKey } from '../../shared/daily-seed';
import { createRunFromShareKey } from '../../shared/run-from-share-key';
import { recordDescent } from '../../shared/descent-record';
import { descentLengthFor } from '../../shared/descent-length-rules';
import { evaluateAchievementUnlocks } from '../../shared/achievements';
import { createNewRun, createWildRun } from '../../shared/game-core';
import { createDefaultSaveData } from '../../shared/save-data';
import { applyRunSettings } from '../../shared/run-settings-rules';
import { buildClassicRunOptions, DEFAULT_CLASSIC_RUN_SETUP } from '../../shared/classic-run-setup';
import {
    createRestartRun,
    createRunStartPlan,
    createRunStartStatePatch,
    createRunStartTelemetryPayload
} from './runStartState';

describe('runStartState', () => {
    it('creates the standard playing-state patch for a new run', () => {
        const saveData = createDefaultSaveData();
        const run = createNewRun(saveData.bestScore);

        expect(createRunStartStatePatch(run, saveData)).toMatchObject({
            boardPinMode: false,
            matchScorePop: null,
            mismatchScorePop: null,
            newlyUnlockedAchievements: [],
            peekModeArmed: false,
            run,
            runStartSaveData: saveData,
            tileSwapArmed: false,
            tileSwapFirstTileId: null,
            view: 'playing'
        });
    });

    it('deals today\'s descent the same for every profile: the day\'s seed, today\'s rules, nothing of the save', () => {
        const fresh = createDefaultSaveData();
        const veteran = {
            ...fresh,
            bestScore: 50_000,
            onboardingDismissed: false,
            relicBans: ['deep_pockets' as const],
            playerStats: { ...fresh.playerStats!, runsFinished: 400 }
        };
        const request = { counted: true, dateKey: '20261211', kind: 'dailySeed' as const };
        const odd = { ...fresh.settings, weakerShuffleMode: 'rows_only' as const, shuffleScoreTaxEnabled: true, resolveDelayMultiplier: 1.5 };
        const a = createRunStartPlan({ request, saveData: fresh, settings: fresh.settings })!.run;
        const b = createRunStartPlan({ request, saveData: veteran, settings: odd })!.run;

        expect(a.runSeed).toBe(dailySeedForDateKey('20261211'));
        expect(a.runRulesVersion).toBe(GAME_RULES_VERSION);
        expect(a.dailySeed).toEqual({ dateKey: '20261211', counted: true });
        expect(b.board?.tiles.map((tile) => tile.pairKey)).toEqual(a.board?.tiles.map((tile) => tile.pairKey));
        expect(b.activeMutators).toEqual(a.activeMutators);
        expect(b.relicBans ?? []).toEqual([]);
        // The shuffle settings that change the rules are pinned; the player's pacing stays theirs.
        expect(b).toMatchObject({ weakerShuffleMode: 'full', shuffleScoreTaxActive: false, resolveDelayMultiplier: 1.5 });
        expect(createRunStartPlan({ request: { ...request, counted: false }, saveData: fresh, settings: fresh.settings })!.run.dailySeed).toEqual({
            dateKey: '20261211',
            counted: false
        });
    });

    it('starts the day\'s counted attempt with achievements on, so a cleared floor earns Today\'s Mark and a replay does not', () => {
        const fresh = createDefaultSaveData();
        const start = (counted: boolean) =>
            createRunStartPlan({ request: { counted, dateKey: '20261212', kind: 'dailySeed' }, saveData: fresh, settings: fresh.settings })!.run;
        const cleared = (run: ReturnType<typeof start>) => ({ ...run, stats: { ...run.stats, levelsCleared: 1, highestLevel: 2 } });
        expect(start(true).achievementsEnabled).toBe(true);
        expect(evaluateAchievementUnlocks(cleared(start(true)), fresh)).toContain('ACH_DAILY_CLEAR');
        expect(evaluateAchievementUnlocks(cleared(start(false)), fresh)).not.toContain('ACH_DAILY_CLEAR');
    });

    it('builds common run-start telemetry payloads with mode-specific extras', () => {
        const run = createNewRun(0, { practiceMode: true });

        expect(createRunStartTelemetryPayload(run, { scholar: true })).toEqual({
            mode: 'endless',
            practice: true,
            scholar: true
        });
    });

    it('creates patched start plans for standard run modes', () => {
        const saveData = createDefaultSaveData();
        const settings = { ...saveData.settings, resolveDelayMultiplier: 1.5 };

        expect(createRunStartPlan({ request: { kind: 'endless' }, saveData, settings })).toMatchObject({
            patch: { view: 'playing' },
            run: { gameMode: 'endless', resolveDelayMultiplier: 1.5 },
            telemetry: { mode: 'endless', practice: false }
        });
        // The joker is a Classic setup option now, not its own start request.
        expect(
            createRunStartPlan({
                request: { kind: 'endless', setup: { ...DEFAULT_CLASSIC_RUN_SETUP, chaos: true } },
                saveData,
                settings
            })?.run.activeMutators
        ).toContain('sticky_fingers');
    });

    it('creates start plans with setup-specific telemetry extras', () => {
        const saveData = createDefaultSaveData();
        const settings = saveData.settings;

        expect(
            createRunStartPlan({
                request: {
                    kind: 'endless',
                    setup: { ...DEFAULT_CLASSIC_RUN_SETUP, focusMutators: ['wide_recall', 'n_back_anchor'] }
                },
                saveData,
                settings
            })?.run.activeMutators
        ).toEqual(['wide_recall', 'n_back_anchor']);
    });

    it('keeps the selected calm pace when applying global settings and restarting', () => {
        const saveData = createDefaultSaveData();
        const plan = createRunStartPlan({
            request: { kind: 'endless', setup: { ...DEFAULT_CLASSIC_RUN_SETUP, pacing: 'calm' } },
            saveData,
            settings: saveData.settings
        });
        expect(plan?.run.resolveDelayMultiplier).toBe(1.35);
        expect(applyRunSettings(createRestartRun(plan!.run, saveData), saveData.settings).resolveDelayMultiplier).toBe(1.35);
    });



    it('restarts a setup-sheet run from the previous run type', () => {
        const saveData = createDefaultSaveData();

        // A setup-sheet run: the pace and both vows all come back, not only the vow.
        const chosen = createNewRun(0, buildClassicRunOptions({ ...DEFAULT_CLASSIC_RUN_SETUP, pacing: 'calm', vows: ['scholar', 'pin_vow'] }));
        expect(createRestartRun(chosen, saveData)).toMatchObject({
            gameMode: 'endless',
            resolveDelayMultiplier: 1.35,
            activeContract: { noShuffle: true, maxPinsTotalRun: 10 }
        });
    });

    it('restarts wild and practice runs with their setup preserved', () => {
        const saveData = createDefaultSaveData();

        // The chaos set survives the restart; from rules 65 the floor's own scheduled mutator joins it.
        expect(createRestartRun(createWildRun(0), saveData)).toMatchObject({
            wildMenuRun: true,
            activeMutators: expect.arrayContaining(['sticky_fingers', 'short_memorize', 'findables_floor'])
        });
        expect(createRestartRun(createNewRun(0, { practiceMode: true }), saveData).practiceMode).toBe(true);
    });

    it('preserves restart contracts and applies onboarding-safe first floor for plain endless restarts', () => {
        const saveData = {
            ...createDefaultSaveData(),
            onboardingDismissed: false
        };
        const pinVow = createNewRun(0, {
            activeContract: { noShuffle: false, maxMismatches: null, maxPinsTotalRun: 10 }
        });
        const scholar = createNewRun(0, {
            activeContract: { noShuffle: true, maxMismatches: null }
        });

        expect(createRestartRun(pinVow, saveData).activeContract).toEqual(pinVow.activeContract);
        expect(createRestartRun(scholar, saveData).activeContract).toEqual(scholar.activeContract);

        const endless = createRestartRun(createNewRun(0), saveData);
        expect(endless.gameMode).toBe('endless');
        expect(endless.activeContract).toBeNull();
        expect(endless.wildMenuRun).toBe(false);
    });


    it("a trial's Play again keeps the profile's Depth ladder: the trial's Depth past it is not handed to a plain run", () => {
        // 2026-W52 deals the Seer's Satchel under the Pin vow at Depth 3; a fresh profile has no Depth open.
        const saveData = createDefaultSaveData();
        const trial = { ...createRunFromShareKey(weeklyShareKey('2026W52', GAME_RULES_VERSION), 0), dailySeed: { dateKey: '2026W52', counted: true } };
        expect(trial.depth).toBe(3);
        const again = createRestartRun(trial, saveData);
        expect(again.dailySeed ?? null).toBeNull();
        expect(again.depth ?? 0).toBe(0);
        // The rest of the setup comes back on a fresh seed, as any setup's restart does.
        expect(again.startingKit).toBe('seer');
        expect(again.activeContract?.maxPinsTotalRun).toBe(10);
        // Felled there, the restarted run opens one rung, as the trial itself would have.
        const floor = descentLengthFor(again.runRulesVersion);
        const won = { ...again, status: 'gameOver' as const, runEndReason: 'warden_cleared' as const, wardenOutcome: 'cleared' as const, stats: { ...again.stats, highestLevel: floor } };
        expect(recordDescent(saveData, won).playerStats?.descent?.bestDepth).toBe(1);
        // A profile with Depth 3 open keeps it on the restart.
        const deep = { ...saveData, playerStats: { ...saveData.playerStats!, descent: { ...saveData.playerStats!.descent!, bestDepth: 3 } } };
        expect(createRestartRun(trial, deep as typeof saveData).depth).toBe(3);
    });
});
