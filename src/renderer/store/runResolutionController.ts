import { runDepth } from '../../shared/depth-rules';
import { descentActForLevel } from '../../shared/floor-mutator-schedule';
import { recordFeats } from '../../shared/feat-unlocks';
import { recordDescent, runFelledWarden } from '../../shared/descent-record';
import { recordKitMark } from '../../shared/kit-marks-rules';
import { evaluateAchievementUnlocks, mergeStartingKitCleared } from '../../shared/achievements';
import type {
    AchievementId,
    AchievementUnlockResult,
    RunState,
    SaveData,
    Settings,
    ViewState
} from '../../shared/contracts';
import { createValidatedGameOverRunSummary } from '../../shared/run-summary-rules';
import { mergeHonorUnlockTags } from '../../shared/honorUnlocks';
import { runArrayCount } from '../../shared/run-array-guards';
import { appendRunHistory, buildRunHistoryRecord } from '../../shared/run-history-log';
import { mergeRunsFinished } from '../../shared/save-data';
import {
    mergeBestFloorNoPowers,
    mergeChainFloorStats,
    mergeEncoreFromRun,
    normalizeSaveData
} from '../../shared/save-data';
import {
    deactivateDebugRevealThroughGameplayCore,
    releaseRejectedBoardTurn,
    resolveBoardTurnThroughGameplayCore
} from '../../shared/gameplay-core-adapters';
import type { GameplayEvent } from '../../shared/gameplay-core-contracts';
import { trackEvent } from '../../shared/telemetry';
import { playDeepGameSfx, playFloorClearSfx, playMatchPayoffSfx, playResolveSfx, resumeAudioContext } from '../audio/gameSfx';
import { ACHIEVEMENT_SYNC_FAILURE_NOTICE } from './achievementPersistence';
import { runPersistenceInBackground } from './backgroundPersistence';
import {
    BOARD_FLOATER_POP_CLEAR,
    buildMatchScorePopPayload,
    buildMismatchScorePopPayload,
    type MatchScorePop,
    type MismatchScorePop
} from './matchScorePop';
import { projectPassAndPlayTurn } from './passAndPlayProjection';
import { isPassAndPlayRun } from '../../shared/pass-and-play-rules';
import { getChainTier } from '../../shared/chain-tier-rules';
import { runNonNegativeInteger } from '../../shared/run-number-guards';
import { withRunAssist } from './runAssist';
import { isCountedTrialRun, recordDailyAttemptEnd } from '../../shared/daily-seed';
import { recordChallengeCompleted } from '../../shared/authored-challenges';
import { withPlaytestRun, withReplayRunEnd } from './replayRecordHooks';
import { heldRelicIds } from '../../shared/run-relic-rules';
import type { PlaytestRunEnd } from './playtestState';

interface RunResolutionState {
    run: RunState | null;
    runStartSaveData: SaveData | null;
    saveData: SaveData;
}

type RunResolutionPatch = Partial<{
    achievementBridgeNotice: string | null;
    boardPinMode: boolean;
    matchScorePop: MatchScorePop | null;
    mismatchScorePop: MismatchScorePop | null;
    newlyUnlockedAchievements: AchievementId[];
    peekModeArmed: boolean;
    run: RunState | null;
    runStartSaveData: SaveData | null;
    saveData: SaveData;
    settings: Settings;
    tileSwapArmed: boolean;
    tileSwapFirstTileId: string | null;
    view: ViewState;
    /** The self-guided playtest's R8 and ST-8 questions are about this run end (`playtestStoreSlice.ts`). */
    playtestLastRunEnd: PlaytestRunEnd | null;
}>;

interface RunResolutionControllerOptions {
    getSfxGain: () => number;
    getState: () => RunResolutionState;
    persistSaveData: (saveData: SaveData) => Promise<SaveData>;
    persistSaveDataThenUnlockAchievements: (
        saveData: SaveData,
        achievements: AchievementId[]
    ) => Promise<{ failures: { id: AchievementId; result: AchievementUnlockResult }[] }>;
    /** Steam stats from the profile after a recorded run ends (SR-B4, `steamRunStats.ts`); fire and forget. */
    publishRunStats?: (saveData: SaveData) => void;
    /** The run offered to the Steam leaderboards once it ends recorded (SR-B5, `steamRunStats.ts`); fire and forget. */
    publishLeaderboardRun?: (run: RunState) => void;
    /** The day's counted attempt offered to its own Steam board (`daily-seed.ts`); fire and forget. */
    publishDailyRun?: (run: RunState) => void;
    runSurfaceReset: RunResolutionPatch;
    setState: (patch: RunResolutionPatch) => void;
}

interface RunResolutionController {
    applyImmediateGameOverFromTilePress: (resolvedRun: RunState) => void;
    applyResolveBoardTurn: (run: RunState) => void;
    applyResolvedRun: (resolvedRun: RunState) => void;
}

export const createRunResolutionController = ({
    getSfxGain,
    getState,
    persistSaveData,
    persistSaveDataThenUnlockAchievements,
    publishRunStats,
    publishLeaderboardRun,
    publishDailyRun,
    runSurfaceReset,
    setState
}: RunResolutionControllerOptions): RunResolutionController => {
    const applyResolvedRun = (resolvedRun: RunState): void => {
        const state = getState();
        const prevStatus = state.run?.status;
        if (resolvedRun.status === 'levelComplete' && prevStatus !== 'levelComplete') {
            void resumeAudioContext();
            playFloorClearSfx(getSfxGain());
        }
        // The deep game's cues (DGE-030): what the bosses, the families, the Hold and the Dread did.
        playDeepGameSfx(state.run, resolvedRun, getSfxGain());
        let nextRun =
            resolvedRun.status === 'playing' || !resolvedRun.debugPeekActive
                ? resolvedRun
                : deactivateDebugRevealThroughGameplayCore(
                      resolvedRun,
                      'phase_ended',
                      `debug-reveal-deactivate:${resolvedRun.runSeed}:${Array.isArray(resolvedRun.gameplayCommandJournal) ? resolvedRun.gameplayCommandJournal.length : 0}:phase_ended`
                  ).run;

        let saveForAchievements = state.saveData;
        if (nextRun.status === 'gameOver') {
            let projected = mergeEncoreFromRun(state.saveData, nextRun.matchedPairKeysThisRun);
            if (!nextRun.powersUsedThisRun) {
                projected = mergeBestFloorNoPowers(projected, nextRun.stats.highestLevel);
            }
            saveForAchievements = projected;
        }

        const unlockedAchievements = evaluateAchievementUnlocks(nextRun, saveForAchievements);
        /*
         * A shared game does not belong to this save. Two people took turns on one board, so there
         * is no honest way to write the number on screen into one person's personal best or their
         * run history — and the mode's own card says so before anyone starts. Achievements are
         * already off (the run is created with them disabled, like practice); this is the rest of it.
         */
        const sharedTable = isPassAndPlayRun(nextRun.passAndPlay);
        // A test-pace run (`descent-pace-rules.ts`) jumped its depth: like a shared table, it writes no record.
        const unrecorded = sharedTable || nextRun.descentPace === 'fast';
        let nextSave = normalizeSaveData({
            ...state.saveData,
            bestScore: unrecorded
                ? state.saveData.bestScore
                : Math.max(state.saveData.bestScore, nextRun.stats.bestScore)
        });

        if (nextRun.status === 'levelComplete' && !nextSave.onboardingDismissed) {
            nextSave = normalizeSaveData({
                ...nextSave,
                onboardingDismissed: true
            });
        }

        // The starting kit a floor was cleared with (`ACH_KIT_EVERY`): a run that counts achievements only, kept across runs.
        nextSave = mergeStartingKitCleared(nextSave, nextRun);

        // The cleared floor's chain record, once per clear and never from a shared table: a Sharp
        // or Fever floor is the profile's, and the chain quest counts them.
        if (nextRun.status === 'levelComplete' && prevStatus !== 'levelComplete' && !unrecorded) {
            nextSave = mergeChainFloorStats(
                nextSave,
                // The rung the floor clear recorded, the same one the run's Sharp-floor count took.
                nextRun.lastLevelResult?.chainTier ??
                    getChainTier(runNonNegativeInteger(nextRun.lastLevelResult?.bestChain), nextRun.board?.pairCount ?? null)
            );
        }

        if (unlockedAchievements.length > 0) {
            const unlockTags = unlockedAchievements.map((id) => `achievement:${id}`);
            nextSave = normalizeSaveData({
                ...nextSave,
                achievements: {
                    ...nextSave.achievements,
                    ...Object.fromEntries(unlockedAchievements.map((achievementId) => [achievementId, true]))
                },
                unlocks: [...new Set([...(nextSave.unlocks ?? []), ...unlockTags])]
            });
        }

        // Feats (`feat-unlocks.ts`, DGE-024): read off the run as it plays, kept on the profile.
        if (!unrecorded) nextSave = normalizeSaveData(recordFeats(nextSave, nextRun));

        if (nextRun.status === 'gameOver') {
            // The summary is built either way: the results screen reads it, and a shared game still
            // has to show the table what happened. Only the writes to the save are skipped.
            nextRun = createValidatedGameOverRunSummary(withRunAssist(nextRun), unlockedAchievements);
            let playtestLastRunEnd: PlaytestRunEnd | null = null;
            if (!unrecorded) {
                // Counted before the unlocks are evaluated, so the run that reaches a rung is the
                // run that unlocks it. The history cannot do this job: it is capped at twenty.
                nextSave = mergeRunsFinished(nextSave);
                // Voluntary replay (R13, `replay-record.ts`): the end waits to see whether another run follows it.
                // One instant for both records, so the playtest report joins a run to its replay entry exactly.
                const endedAtMs = Date.now();
                nextSave = withReplayRunEnd(nextSave, endedAtMs);
                // The playtest's per-run record (ST-8, `playtest-run-log.ts`): relics and their triggers by floor, kept past the run.
                nextSave = withPlaytestRun(nextSave, nextRun, endedAtMs);
                // The self-guided playtest asks about this run once the player has moved on (`playtestStoreSlice.ts`).
                playtestLastRunEnd = { endedAtMs, relicIds: heldRelicIds(nextRun) };
                // The Descent's record (DGE-031): depth, Dread, Warden clears and the Endless unlock.
                nextSave = normalizeSaveData(recordDescent(nextSave, nextRun));
                // Kit marks (`kit-marks-rules.ts`): the deepest Depth the Warden fell at with this run's start.
                nextSave = normalizeSaveData(recordKitMark(nextSave, nextRun));
                // Authored challenges (`authored-challenges.ts`): the Warden felled under a challenge completes it.
                nextSave = normalizeSaveData(recordChallengeCompleted(nextSave, nextRun));
                nextSave = mergeEncoreFromRun(nextSave, nextRun.matchedPairKeysThisRun);
                if (!nextRun.powersUsedThisRun) {
                    nextSave = mergeBestFloorNoPowers(nextSave, nextRun.stats.highestLevel);
                }
                nextSave = normalizeSaveData({
                    ...nextSave,
                    onboardingDismissed: true,
                    lastRunSummary: nextRun.lastRunSummary,
                    // Appended before normalization so the cap and the schema are applied in one place.
                    runHistory: appendRunHistory(nextSave, buildRunHistoryRecord(nextRun, new Date().toISOString()))
                });
                // A seeded trial (`daily-seed.ts`, the day's or the week's): the counted attempt writes how it went, and posts.
                const daily = nextRun.dailySeed;
                if (daily && isCountedTrialRun(nextRun)) {
                    nextSave = recordDailyAttemptEnd(nextSave, daily.dateKey, {
                        score: nextRun.lastRunSummary?.totalScore ?? nextRun.stats.totalScore,
                        floor: nextRun.lastRunSummary?.highestLevel ?? nextRun.stats.highestLevel,
                        assisted: nextRun.lastRunSummary?.assisted === true || nextRun.assisted === true,
                        wardenFelled: runFelledWarden(nextRun)
                    });
                }
                nextSave = mergeHonorUnlockTags(nextSave);
                // Only a recorded run: test pace and a shared table send Steam nothing.
                publishRunStats?.(nextSave);
                publishLeaderboardRun?.(nextRun);
                if (daily && isCountedTrialRun(nextRun)) publishDailyRun?.(nextRun);
            }

            const summary = nextRun.lastRunSummary;
            if (summary) {
                trackEvent('run_complete', {
                    mode: summary.gameMode ?? 'endless',
                    practice: nextRun.practiceMode,
                    highestLevel: summary.highestLevel,
                    totalScore: summary.totalScore,
                    mutatorCount: runArrayCount(summary.activeMutators),
                    // The reach curve (DGE-028): where the run got and how it ended, never who played it.
                    act: descentActForLevel(Math.max(1, summary.highestLevel), nextRun.runRulesVersion).id,
                    outcome: summary.runEndReason ?? 'unknown',
                    wardenFelled: nextRun.wardenOutcome === 'cleared',
                    endless: nextRun.endless === true,
                    depth: runDepth(nextRun)
                });
            }

            setState({
                run: nextRun,
                runStartSaveData: state.runStartSaveData,
                view: 'gameOver',
                saveData: nextSave,
                settings: nextSave.settings,
                newlyUnlockedAchievements: unlockedAchievements,
                playtestLastRunEnd,
                ...runSurfaceReset
            });
        } else {
            nextSave = mergeHonorUnlockTags(nextSave);
            setState({
                run: nextRun,
                view: 'playing',
                saveData: nextSave,
                settings: nextSave.settings,
                newlyUnlockedAchievements: unlockedAchievements
            });
        }

        if (unlockedAchievements.length > 0) {
            runPersistenceInBackground(() =>
                persistSaveDataThenUnlockAchievements(nextSave, unlockedAchievements).then(({ failures }) => {
                    if (failures.length > 0) {
                        setState({
                            achievementBridgeNotice: ACHIEVEMENT_SYNC_FAILURE_NOTICE
                        });
                    }
                })
            );
        } else {
            runPersistenceInBackground(() => persistSaveData(nextSave));
        }
    };

    const applyResolveBoardTurn = (run: RunState): void => {
        const { saveData } = getState();
        const encore = saveData.playerStats?.encorePairKeysLastRun ?? [];
        const resolution = resolveBoardTurnThroughGameplayCore(run, encore);
        const next = resolution.migrated ? resolution.run : releaseRejectedBoardTurn(resolution.run);
        const event = [...resolution.events].reverse().find(
            (item): item is Extract<GameplayEvent, { type: 'board.turn_resolved' }> =>
                item.type === 'board.turn_resolved'
        ) ?? null;
        // Projected from the typed event alone. The renderer does not re-derive what
        // happened by diffing board snapshots; the core already decided, and said so.
        const pop = event ? buildMatchScorePopPayload(event) : null;
        const missPop = event ? buildMismatchScorePopPayload(event) : null;
        if (pop) {
            setState({ ...BOARD_FLOATER_POP_CLEAR, matchScorePop: pop });
        } else if (missPop) {
            setState({ ...BOARD_FLOATER_POP_CLEAR, mismatchScorePop: missPop });
        } else {
            setState({ ...BOARD_FLOATER_POP_CLEAR });
        }
        void resumeAudioContext();
        const gain = getSfxGain();
        playResolveSfx(run, next, gain);
        if (pop) {
            playMatchPayoffSfx(gain, pop);
        }
        // Same boundary as the floaters: the seats advance from the typed event, not from a diff
        // of the run, so nothing about multiplayer reaches the command journal.
        applyResolvedRun({ ...next, passAndPlay: projectPassAndPlayTurn(run.passAndPlay, event) });
    };

    const applyImmediateGameOverFromTilePress = (resolvedRun: RunState): void => {
        applyResolvedRun(resolvedRun);
        setState({
            ...runSurfaceReset
        });
    };

    return {
        applyImmediateGameOverFromTilePress,
        applyResolveBoardTurn,
        applyResolvedRun
    };
};
