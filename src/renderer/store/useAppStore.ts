import { applyMissBudget } from '../../shared/miss-bank';
import { toggleRelicBan as toggleRelicBanRule } from '../../shared/relic-ban-rules';
import { equipCosmetic as equipCosmeticRule } from '../../shared/cosmetics';
import { GAME_RULES_VERSION } from '../../shared/contracts';
import { getActiveContentLock } from '../../shared/content-lock-state';
import { applyEvolution } from '../../shared/relic-evolution-rules';
import { applyFusion } from '../../shared/snowball-relic-rules';
import { canReprise, reprise as repriseRule } from '../../shared/reprise-rules';
import { canCarve, carve as carveRule } from '../../shared/carve-rules';
import { reflowRunBoard } from '../../shared/board-layout-rules';
import { createGameplayFinalPairRevealCommand } from '../../shared/gameplay-core-contracts';
import { BOARD_FLOATER_POP_CLEAR } from './matchScorePop';
import { createGameplayReflowCommand } from '../../shared/gameplay-core-contracts';
import { buyStoreItem, isStoreStopFloor, rerollStopShelf, sellRelic, setAsideRelic } from '../../shared/run-store-rules';
import { canAimMeteor } from '../../shared/meteor-rules';
import { createGameplayMeteorCommand } from '../../shared/gameplay-core-contracts';
import { chooseRealmDoor } from '../../shared/realm-rules';
import { awaitsWardenChoice, descendIntoEndless } from '../../shared/warden-rules';
import { bombTargetTileId } from '../../shared/board-power-actions';
import { canStartHold, releaseHold as releaseHoldRule, startHold as startHoldRule } from '../../shared/hold-rules';
import { canCashIn, cashInCombo as cashInComboRule } from '../../shared/combo-cash-in-rules';
import { canIgniteZone, igniteZone as igniteZoneRule, isZoneActive, resolveZone as resolveZoneRule, zoneFlipTile } from '../../shared/zone-rules';
import { canFlurryGrab, flurryPress, returnFlurryHeld } from '../../shared/flurry-rules';
import { createGameplayBombCommand, createGameplayInscribeCommand, createGameplaySweepCommand, createGameplayCrucibleCommand, createGameplayStillBellCommand, createGameplayStormGlassCommand, createGameplayTakeRelicCommand } from '../../shared/gameplay-core-contracts';
import { canTakeMisersPurse } from '../../shared/misers-purse-rules';
import { canRingStillBell } from '../../shared/still-bell-rules';
import { canBreakStormGlass } from '../../shared/storm-glass-rules';
import { crucibleTargetTileId } from '../../shared/crucible-rules';
import { runNonNegativeInteger } from '../../shared/run-number-guards';
import { reduceGameplayCommand } from '../../shared/gameplay-core';
import { appendGameplayJournal } from '../../shared/gameplay-journal';
import { create } from 'zustand/react';
import { acknowledgePassAndPlayHandoff, PASS_AND_PLAY_MIN_SEATS } from '../../shared/pass-and-play-rules';
import type {
    AchievementId,
    AchievementUnlockResult,
    RunState,
    SaveData,
    SubscreenReturnView
} from '../../shared/contracts';
import { parseRunShareKey } from '../../shared/run-share-key';
import { trackEvent } from '../../shared/telemetry';
import { executeRunStartRequest } from './runStartExecutor';
import type { RunStartRequest } from './runStartState';
import {
    type MetaOverlayReturnPointer
} from './metaOverlayState';
import {
    executeMetaOverlayClose,
    executeMetaOverlayOpen
} from './metaOverlayExecutor';
import { desktopClient } from '../desktop-client';
import { createSaveFileWatch, SAVE_RELOADED_NOTICE, startSaveFileWatch } from './saveFileWatch';
import { createDefaultSaveData, normalizeSaveData, normalizeUnknownSaveDataOrThrow } from '../../shared/save-data';
import { createRunResolutionController } from './runResolutionController';
import { createRunTimerController } from './runTimerController';
import { publishSteamDailyRun, publishSteamLeaderboardRun, publishSteamRunStats } from './steamRunStats';
import { dailyAttemptUsed, dailyDateKeyUtc, recordDailyAttemptStart, recordDailyRank, weeklyWeekKeyUtc } from '../../shared/daily-seed';
import { comboCashInRequested, fastDescentRequested } from '../testPace';
import {
    ACHIEVEMENT_SYNC_FAILURE_NOTICE,
    persistSaveDataThenUnlockAchievements,
    syncPersistedAchievements
} from './achievementPersistence';
import {
    persistSaveData,
    persistSaveSettings,
    noteSaveRevision,
    persistenceNoticeForConsecutiveFailures,
    registerPersistenceWriteFailureHandler,
    registerSaveWrittenHandler
} from './persistBridge';
import {
    createBoardPinModeToggleResult,
    createFlashPairSurfaceResult,
    createGreetCurioSurfaceResult,
    createGambitThirdPickPressResult,
    createPeekModeToggleResult,
    createRegionShuffleArmToggleSurfaceResult,
    createRunSurfaceReset,
    createShuffleBoardSurfaceResult,
    createTileSwapToggleResult,
    createUndoResolvingSurfaceResult,
    createRunWithPeekDisarmedPatch
} from './runSurfaceState';
import { createPlayingTilePressSurfaceResult } from './tilePressController';
import { playTilePressAudioCues } from './tilePressAudioCues';
import {
    applyPlayingTilePressSurfaceResult
} from './playingTilePressResultApplier';
import {
    executePauseRun,
    executeResumeRun
} from './pauseResumeExecutor';
import {
    executeMemoryHelpNoteDismiss,
    executeMetaProgressionRewardClaim,
    executePowersFtueDismiss,
    executeSettingsUpdate
} from './savePreferenceExecutor';
import {
    executeContinueToNextLevel
} from './levelCompleteContinuationExecutor';
import { createMenuSurfacePatch } from './menuSurfaceState';
import { runChainMeter, type ChainMeter } from '../../shared/chain-tier-rules';
import { projectGameplayFeedback } from './gameplayFeedbackAdapter';
import {
    playFlipSfx,
    playGambitCommitSfx,
    playItemEffectSfx,
    playPeekPowerSfx,
    playPowerArmSfx,
    resumeAudioContext,
    sfxGainFromSettings
} from '../audio/gameSfx';
import {
    playPauseOpenSfx,
    playPauseResumeSfx,
    playRunStartSfx,
    resumeUiSfxContext
} from '../audio/uiSfx';
import type { StoreNavigationAction } from './navigationModel';
import { runPersistenceInBackground } from './backgroundPersistence';
import { mergeHonorUnlockTags } from '../../shared/honorUnlocks';
import { withReplayRunStart } from './replayRecordHooks';
import { createPlaytestStoreSlice, playtestPendingRunEndAsk, playtestRunEndAskAfterLeaving } from './playtestStoreSlice';
import { createHydratedAppStatePatch, SAVE_RECOVERY_FAILED_NOTICE } from './hydrationController';
import { createRunLifecycleController } from './runLifecycleController';
import { createAppStoreInitialState } from './appStoreInitialState';
import { createRunStartStatePatch } from './runStartState';
import { clearSuspendedRun, isSuspendableRun, markSuspendedRunContinued, readSuspendedRun, summarizeSuspendedRun, writeSuspendedRun } from './suspendedRun';

import { assistSettingsOn, trackRunAssist } from './runAssist';
import { trackSeenCards } from './seenCards';

/** Set by Save and leave for the one store update that takes the run off the board. */
let keepSuspendedRunOnLeave = false;
import { enqueueItemDrops, itemDropsBetween } from './itemDropFeed';
import type { AppState } from './appStoreTypes';
import { publishItemEffects, verbItemEffect, type ItemEffect } from '../components/itemEffects';

const RUN_SURFACE_RESET = createRunSurfaceReset();

const sfxGainFromStore = (): number => {
    const { settings } = useAppStore.getState();
    return sfxGainFromSettings(settings.masterVolume, settings.sfxVolume);
};

/**
 * A verb the rules apply outside the gameplay journal (Reprise, Carve, the Hold, the Zone) plays
 * its effect the way an item does: on the board through the effect channel, with its own sound
 * (`itemEffects.ts`). Before this each made the arming click and nothing else.
 */
const playVerbEffect = (effect: ItemEffect): void => {
    void resumeAudioContext();
    publishItemEffects([effect]);
    playItemEffectSfx(sfxGainFromStore(), effect.kind);
};

/**
 * The chain meter the gameplay cues are voiced against (`audio/comboVoicing.ts`).
 *
 * Read off the store at cue time rather than threaded through the press result: the press
 * result describes what the press did, and how loud or how high the room is at that moment is
 * not part of that. Null outside a run, which the cues treat as a cold meter.
 */
const comboMeterFromStore = (): ChainMeter | null => {
    const { run } = useAppStore.getState();
    return run ? runChainMeter(run) : null;
};

const playRunStartUiSfxFromStore = (): void => {
    void resumeUiSfxContext();
    playRunStartSfx(sfxGainFromStore());
};

const persistSaveDataSafely = async (saveData: SaveData): Promise<SaveData> => {
    if (useAppStore.getState().saveWritesBlockedByReadFailure) {
        return saveData;
    }
    return persistSaveData(saveData);
};

const persistSaveDataThenUnlockAchievementsSafely = async (
    saveData: SaveData,
    achievements: AchievementId[]
): Promise<{ failures: { id: AchievementId; result: AchievementUnlockResult }[] }> => {
    if (useAppStore.getState().saveWritesBlockedByReadFailure) {
        return { failures: [] };
    }
    return persistSaveDataThenUnlockAchievements(saveData, achievements);
};

const runResolutionController = createRunResolutionController({
    getSfxGain: sfxGainFromStore,
    getState: () => useAppStore.getState(),
    persistSaveData: persistSaveDataSafely,
    persistSaveDataThenUnlockAchievements: persistSaveDataThenUnlockAchievementsSafely,
    publishRunStats: publishSteamRunStats,
    publishLeaderboardRun: publishSteamLeaderboardRun,
    // The day's place comes back after the results screen is up: shown there, and kept beside the day.
    publishDailyRun: (run) =>
        publishSteamDailyRun(run, (dateKey, result) => {
            const ranked = normalizeSaveData(recordDailyRank(useAppStore.getState().saveData, dateKey, result.rank));
            useAppStore.setState({ dailyBoardResult: { dateKey, rank: result.rank, entries: result.entries }, saveData: ranked });
            runPersistenceInBackground(() => persistSaveDataSafely(ranked));
        }),
    runSurfaceReset: RUN_SURFACE_RESET,
    setState: (patch) => useAppStore.setState(patch)
});

const applyResolveBoardTurn = (run: RunState): void => runResolutionController.applyResolveBoardTurn(run);
const applyResolvedRun = (resolvedRun: RunState): void => runResolutionController.applyResolvedRun(resolvedRun);
const applyImmediateGameOverFromTilePress = (resolvedRun: RunState): void =>
    runResolutionController.applyImmediateGameOverFromTilePress(resolvedRun);

const runTimerController = createRunTimerController({
    getState: () => useAppStore.getState(),
    onResolveBoardTurn: applyResolveBoardTurn,
    setRun: (run) => useAppStore.setState({ run })
});

const clearAllTimers = (): void => runTimerController.clearAllTimers();
const clearResolveTimer = (): void => runTimerController.clearResolveTimer();
const freezeRun = (run: RunState): RunState => runTimerController.freezeRun(run);
const freezeRunSnapshotForPlayingMetaOverlay = (run: RunState): RunState =>
    runTimerController.freezeRunSnapshotForPlayingMetaOverlay(run);
const prepareMemorizeTimerForBoardReady = (run: RunState): void =>
    runTimerController.prepareMemorizeTimerForBoardReady(run);
const resumeRunWithTimers = (run: RunState): RunState => runTimerController.resumeRunWithTimers(run);
const scheduleDebugRevealTimer = (duration: number): void => runTimerController.scheduleDebugRevealTimer(duration);
const scheduleResolveTimer = (duration: number): void => runTimerController.scheduleResolveTimer(duration);


const runLifecycleController = createRunLifecycleController({
    clearAllTimers,
    getState: () => useAppStore.getState(),
    playRunStartSfx: playRunStartUiSfxFromStore,
    prepareMemorizeTimerForBoardReady,
    scheduleDebugRevealTimer,
    setState: (patch) => useAppStore.setState(patch)
});

/**
 * Voluntary replay (R13, `replay-record.ts`): a run that really started marks the newest run end as
 * followed, saying whether the player came straight from the results screen. Kept on the device.
 */
const noteReplayAfterRunStart = (before: Pick<AppState, 'run' | 'view'>): void => {
    const state = useAppStore.getState();
    if (!state.run || state.run === before.run) return;
    const nextSave = withReplayRunStart(state.saveData, { fromResults: before.view === 'gameOver' });
    if (nextSave) {
        useAppStore.setState({ saveData: nextSave });
        runPersistenceInBackground(() => persistSaveDataSafely(nextSave));
    }
    askPlaytestRunEndQuestions();
};

/** The self-guided playtest (ST-8): the finished run's questions, once the player has left its results screen. */
const askPlaytestRunEndQuestions = (): void => {
    const patch = playtestRunEndAskAfterLeaving(useAppStore.getState());
    if (patch) useAppStore.setState(patch);
};

const executeStoreRunStartRequest = (
    request: RunStartRequest,
    set: (patch: Partial<AppState>) => void,
    get: () => AppState
): void => {
    const { run, view } = get();
    executeRunStartRequest(request, {
        clearAllTimers,
        getState: get,
        playRunStartSfx: playRunStartUiSfxFromStore,
        prepareMemorizeTimerForBoardReady,
        setState: set,
        trackRunStart: (payload) => trackEvent('run_start', payload)
    });
    noteReplayAfterRunStart({ run, view });
};

const executeStoreMetaOverlayOpen = (
    pointer: MetaOverlayReturnPointer,
    transitionAction: StoreNavigationAction,
    set: (patch: Partial<AppState>) => void,
    get: () => AppState,
    requestedReturnView?: SubscreenReturnView
): void => {
    executeMetaOverlayOpen(
        pointer,
        transitionAction,
        {
            applyResolvedRun,
            clearAllTimers,
            freezeRunSnapshotForPlayingMetaOverlay,
            getState: get,
            resumeRunWithTimers,
            setState: set
        },
        requestedReturnView
    );
};

const executeStoreMetaOverlayClose = (
    pointer: MetaOverlayReturnPointer,
    transitionAction: 'closeSettings' | 'closeSubscreen',
    set: (patch: Partial<AppState>) => void,
    get: () => AppState
): void => {
    executeMetaOverlayClose(pointer, transitionAction, {
        applyResolvedRun,
        clearAllTimers,
        freezeRunSnapshotForPlayingMetaOverlay,
        getState: get,
        resumeRunWithTimers,
        setState: set
    });
};

export const useAppStore = create<AppState>((set, get) => ({
    ...createAppStoreInitialState(),
    ...createPlaytestStoreSlice<AppState>({ get, set, persistSaveData: persistSaveDataSafely }),
    clearAchievementBridgeNotice: () => {
        set({ achievementBridgeNotice: null });
    },
    clearPersistenceWriteNotice: () => {
        set({ persistenceWriteNotice: null });
    },
    clearSaveReadFailureNotice: () => {
        set({ saveReadFailureNotice: null });
    },
    recoverUnreadableSave: async () => {
        if (!get().saveWritesBlockedByReadFailure) {
            return;
        }
        try {
            const recovered = normalizeUnknownSaveDataOrThrow(await desktopClient.recoverUnreadableSave());
            set({
                saveData: recovered,
                saveReadFailureNotice: null,
                saveWritesBlockedByReadFailure: false,
                settings: recovered.settings
            });
        } catch (error) {
            // The old save stays where it is and writes stay blocked, which is the safe half of the
            // pair: the notice is still up, so the player can try again or move the file themselves.
            console.error('[save] could not start a fresh profile', error);
            set({ saveReadFailureNotice: SAVE_RECOVERY_FAILED_NOTICE });
        }
    },
    importSaveData: async (incoming) => {
        // A profile carried over from another device: its progress, this device's settings. The run
        // put down here belongs to the profile being replaced, so it goes with it.
        const replacing = { ...normalizeUnknownSaveDataOrThrow(incoming), settings: get().settings };
        clearSuspendedRun();
        const committed = normalizeUnknownSaveDataOrThrow(await persistSaveDataSafely(replacing));
        set({ saveData: committed, settings: committed.settings, suspendedRun: null });
    },

    deleteAllProgress: async () => {
        // A fresh profile on this device: records, history, unlocks and the run put down are gone;
        // the settings are the player's preferences about the device, not progress, so they stay.
        const fresh = { ...createDefaultSaveData(), settings: get().settings };
        clearSuspendedRun();
        const committed = normalizeUnknownSaveDataOrThrow(await persistSaveDataSafely(fresh));
        set({ saveData: committed, settings: committed.settings, suspendedRun: null });
    },
    dismissMatchScorePop: () => {
        set({ matchScorePop: null });
    },
    dismissMismatchScorePop: () => {
        set({ mismatchScorePop: null });
    },

    hydrate: async () => {
        if (get().hydrating || get().hydrated) {
            return;
        }

        set({ hydrating: true });

        const patch = await createHydratedAppStatePatch({ desktop: desktopClient, persistSaveData: persistSaveDataSafely });
        set({ ...patch, suspendedRun: summarizeSuspendedRun(readSuspendedRun()) });
        runPersistenceInBackground(() =>
            syncPersistedAchievements(patch.saveData, patch.steamConnected).then(({ failures }) => {
                if (failures.length > 0) {
                    set({ achievementBridgeNotice: ACHIEVEMENT_SYNC_FAILURE_NOTICE });
                }
            })
        );
    },

    continueSuspendedRun: () => {
        const suspended = readSuspendedRun();
        if (!suspended) {
            set({ suspendedRun: null });
            return;
        }
        clearAllTimers();
        markSuspendedRunContinued();
        // A snapshot is frozen (paused, or between floors), so the board waits behind the pause
        // menu and Resume restarts its clocks with the time they had left.
        set({ ...createRunStartStatePatch(suspended.run, suspended.runStartSaveData ?? get().saveData), suspendedRun: null });
    },

    startRun: (setup) => {
        executeStoreRunStartRequest({ kind: 'endless', setup }, set, get);
    },

    toggleRelicBan: (id) => {
        // Held to the current rules here as well as at each run's start (`relic-ban-rules.ts`): the Collection shows what a run keeps.
        const saveData = get().saveData;
        // The demo's list is the relics it holds back (`content-lock.ts`); the player's opens in the full game.
        if (!getActiveContentLock().relicBanListOpen) return;
        const next = toggleRelicBanRule(saveData.relicBans, id, GAME_RULES_VERSION);
        if (next === null) return;
        const { relicBans: _old, ...rest } = saveData;
        const nextSave: SaveData = next.length > 0 ? { ...rest, relicBans: next } : rest;
        set({ saveData: nextSave });
        runPersistenceInBackground(() => persistSaveDataSafely(nextSave));
    },

    equipCosmetic: (id) => {
        const nextSave = equipCosmeticRule(get().saveData, id);
        if (!nextSave) return;
        set({ saveData: nextSave });
        runPersistenceInBackground(() => persistSaveDataSafely(nextSave));
    },

    startPassAndPlayRun: (seats = PASS_AND_PLAY_MIN_SEATS) => {
        executeStoreRunStartRequest({ kind: 'passAndPlay', seats }, set, get);
    },



    revealSaveFile: () => {
        // Nothing to update and nothing to await: the file manager is the whole outcome, and a
        // browser build has no file to reveal, so a false answer is a normal one.
        void desktopClient.revealSaveFile().catch((error: unknown) => {
            console.warn('[store] reveal save file failed', error);
        });
    },


    startDailySeedRun: () => {
        // Closed in the demo (`content-lock.ts`); the start plan refuses it too, so nothing is spent here.
        if (!getActiveContentLock().dailySeedOpen) return;
        // The UTC day as the run starts: the run keeps it, however long it lasts (`daily-seed.ts`).
        const dateKey = dailyDateKeyUtc(Date.now());
        const counted = !dailyAttemptUsed(get().saveData, dateKey) && !fastDescentRequested() && !comboCashInRequested();
        executeStoreRunStartRequest({ counted, dateKey, kind: 'dailySeed' }, set, get);
        const started = get().run;
        if (started?.dailySeed?.counted !== true || started.dailySeed.dateKey !== dateKey) return;
        // Spent as it starts, so leaving it or closing the game does not hand the day back.
        const spent = normalizeSaveData(recordDailyAttemptStart(get().saveData, dateKey, started.runRulesVersion));
        set({ saveData: spent, dailyBoardResult: null });
        runPersistenceInBackground(() => persistSaveDataSafely(spent));
    },

    startWeeklyTrialRun: () => {
        if (!getActiveContentLock().dailySeedOpen) return;
        // The ISO week (UTC) as the run starts: the run keeps it, however long it lasts.
        const weekKey = weeklyWeekKeyUtc(Date.now());
        const counted = !dailyAttemptUsed(get().saveData, weekKey) && !fastDescentRequested() && !comboCashInRequested();
        executeStoreRunStartRequest({ counted, dateKey: weekKey, kind: 'dailySeed' }, set, get);
        const started = get().run;
        if (started?.dailySeed?.counted !== true || started.dailySeed.dateKey !== weekKey) return;
        // Spent as it starts, the daily's rule.
        const spent = normalizeSaveData(recordDailyAttemptStart(get().saveData, weekKey, started.runRulesVersion));
        set({ saveData: spent, dailyBoardResult: null });
        runPersistenceInBackground(() => persistSaveDataSafely(spent));
    },

    startChallengeRun: (challengeId) => {
        executeStoreRunStartRequest({ challengeId, kind: 'challenge' }, set, get);
    },

    startSharedRun: (pastedText) => {
        const key = parseRunShareKey(pastedText);
        if (!key) {
            return;
        }
        executeStoreRunStartRequest({ key, kind: 'shared' }, set, get);
    },





    dismissPowersFtue: async () => {
        await executePowersFtueDismiss({
            getState: get,
            persistSaveData: persistSaveDataSafely,
            persistSaveSettings,
            setState: set
        });
    },

    dismissMemoryHelpNote: async () => {
        await executeMemoryHelpNoteDismiss({
            getState: get,
            persistSaveData: persistSaveDataSafely,
            persistSaveSettings,
            setState: set
        });
    },

    /** Abandon confirm / NAV-004: clears the run and normalizes return pointers so meta overlays cannot strand `inventory|codex` without a run (SIDE-014). */
    goToMenu: () => {
        clearAllTimers();
        set(createMenuSurfacePatch());
        askPlaytestRunEndQuestions();
    },

    leaveRunForLater: () => {
        const { run, runStartSaveData } = get();
        // Only closing the app kept a run; leaving from the pause menu always lost it.
        const kept = isSuspendableRun(run) && writeSuspendedRun(freezeRunSnapshotForPlayingMetaOverlay(run), runStartSaveData);
        clearAllTimers();
        keepSuspendedRunOnLeave = kept;
        set({ ...createMenuSurfacePatch(), suspendedRun: kept ? summarizeSuspendedRun(readSuspendedRun()) : null });
    },

    openModeSelect: () => {
        executeStoreMetaOverlayOpen('subscreenReturnView', 'openModeSelect', set, get);
    },

    openCollection: () => {
        executeStoreMetaOverlayOpen('subscreenReturnView', 'openCollection', set, get);
    },

    openProfile: () => {
        executeStoreMetaOverlayOpen('subscreenReturnView', 'openProfile', set, get);
    },

    openInventoryFromMenu: () => {
        executeStoreMetaOverlayOpen('subscreenReturnView', 'openInventoryFromMenu', set, get);
    },

    openCodexFromMenu: () => {
        executeStoreMetaOverlayOpen('subscreenReturnView', 'openCodexFromMenu', set, get);
    },

    openInventoryFromPlaying: () => {
        executeStoreMetaOverlayOpen('subscreenReturnView', 'openInventoryFromPlaying', set, get);
    },

    openCodexFromPlaying: () => {
        executeStoreMetaOverlayOpen('subscreenReturnView', 'openCodexFromPlaying', set, get);
    },

    closeSubscreen: () => {
        executeStoreMetaOverlayClose('subscreenReturnView', 'closeSubscreen', set, get);
    },

    openSettings: (returnView = 'menu') => {
        executeStoreMetaOverlayOpen('settingsReturnView', 'openSettings', set, get, returnView);
    },

    closeSettings: () => {
        executeStoreMetaOverlayClose('settingsReturnView', 'closeSettings', set, get);
    },

    updateSettings: async (settings) => {
        await executeSettingsUpdate(settings, {
            getState: get,
            persistSaveData: persistSaveDataSafely,
            persistSaveSettings,
            setState: set
        });
    },


    claimMetaProgressionReward: (rowId) => {
        return executeMetaProgressionRewardClaim(rowId, {
            getState: get,
            persistSaveData: persistSaveDataSafely,
            persistSaveSettings,
            setState: set
        });
    },

    pressTile: (tileId) => {
        const {
            run: pressedRun,
            view,
            boardPinMode,
            peekModeArmed,
            regionShuffleArmed,
            tileSwapArmed,
            tileSwapFirstTileId
        } = get();

        if (!pressedRun || view !== 'playing') {
            return;
        }

        /*
         * The next player has acted, so the pass banner has done its job. Cleared into the run this
         * press works from, not with a separate write: everything below derives a new run from this
         * one, so a write here would be overwritten by the flip a moment later and the banner would
         * come back. It is cleared on an action rather than on a timer because the beat waits for
         * whoever the device went to, and a table can take as long as it likes to hand a laptop
         * across.
         */
        const run =
            pressedRun.passAndPlay?.handoffPending === true
                ? { ...pressedRun, passAndPlay: acknowledgePassAndPlayHandoff(pressedRun.passAndPlay) }
                : pressedRun;

        /*
         * Tapping one of the two missed cards goes on at once. A miss can hold for a while when the
         * Gambit or Undo is in hand (`MISS_DECISION_HOLD_MS`); this is how a player who does not want
         * either says so.
         */
        if (run.status === 'resolving' && run.board?.flippedTileIds.length === 2 && run.board.flippedTileIds.includes(tileId)) {
            scheduleResolveTimer(0);
            return;
        }

        // In the Zone a press turns a card and nothing resolves; the last allowed card resolves the Zone.
        if (isZoneActive(run)) {
            const next = zoneFlipTile(run, tileId);
            if (next === run) return;
            void resumeAudioContext();
            playFlipSfx(sfxGainFromStore(), comboMeterFromStore());
            set({ run: next });
            return;
        }

        const gambitThirdPick =
            run.status === 'resolving' &&
            run.board &&
            run.gambitAvailableThisFloor &&
            !run.gambitThirdFlipUsed &&
            run.board.flippedTileIds.length === 2;

        if (gambitThirdPick) {
            const result = createGambitThirdPickPressResult(run, tileId);
            if (result.kind === 'unchanged') {
                return;
            }
            if (result.playFlipSfx) {
                void resumeAudioContext();
                const g = sfxGainFromStore();
                playFlipSfx(g, comboMeterFromStore());
                if (projectGameplayFeedback(result.events).some((feedback) => feedback.audioCategory === 'gambit-commit')) {
                    playGambitCommitSfx(g);
                }
            }
            if (result.kind === 'flipGameOver') {
                applyImmediateGameOverFromTilePress(result.run);
                return;
            }
            set(createRunWithPeekDisarmedPatch(result.run));
            if (result.resolveDelayMs !== null) {
                scheduleResolveTimer(result.resolveDelayMs);
            }
            return;
        }

        // The Flurry: in a deep floor's study, two cards of a pair are grabbed at once; two that are not end the study.
        if (canFlurryGrab(run)) {
            const next = flurryPress(run, tileId);
            if (next === run) return;
            void resumeAudioContext();
            playFlipSfx(sfxGainFromStore(), comboMeterFromStore());
            if (next.status === 'playing') {
                runTimerController.endMemorizePhase(returnFlurryHeld(run));
                return;
            }
            set({ run: next });
            return;
        }

        if (run.status !== 'playing') {
            return;
        }

        applyPlayingTilePressSurfaceResult(
            createPlayingTilePressSurfaceResult({
                boardPinMode,
                peekModeArmed,
                regionShuffleArmed,
                run,
                tileSwapArmed,
                tileSwapFirstTileId,
                tileId
            }),
            {
                applyImmediateGameOverFromTilePress,
                applyResolvedRun,
                clearAllTimers,
                freezeRunSnapshotForPlayingMetaOverlay,
                playTilePressAudioCues: (audio) => {
                    playTilePressAudioCues(audio, {
                        getComboMeter: comboMeterFromStore,
                        getSfxGain: sfxGainFromStore,
                        playFlipSfx,
                        playPeekPowerSfx,
                        resumeAudioContext
                    });
                },
                scheduleResolveTimer,
                setState: (patch) => useAppStore.setState(patch)
            }
        );
    },

    togglePeekMode: () => {
        const { run, view, boardPinMode, peekModeArmed, tileSwapArmed } = get();
        const result = createPeekModeToggleResult({
            boardPinMode,
            peekModeArmed,
            tileSwapArmed,
            run,
            view
        });
        if (result.kind === 'ignored') {
            return;
        }
        if (result.playArmSfx) {
            void resumeAudioContext();
            playPowerArmSfx(sfxGainFromStore());
        }
        set(result.patch);
    },

    toggleTileSwapArmed: () => {
        const { run, view, peekModeArmed, tileSwapArmed } = get();
        const result = createTileSwapToggleResult({
            peekModeArmed,
            run,
            tileSwapArmed,
            view
        });
        if (result.kind === 'ignored') {
            return;
        }
        if (result.playArmSfx) {
            void resumeAudioContext();
            playPowerArmSfx(sfxGainFromStore() * 0.9);
        }
        set(result.patch);
    },

    undoResolvingFlip: () => {
        const { run, view } = get();
        const result = createUndoResolvingSurfaceResult({ run, view });
        if (result.kind === 'ignored') {
            return;
        }
        clearResolveTimer();
        set(result.patch);
    },

    goOnFromMiss: () => {
        const { run, view } = get();
        if (!run || view !== 'playing' || run.status !== 'resolving' || run.board?.flippedTileIds.length !== 2) {
            return;
        }
        scheduleResolveTimer(0);
    },


    shuffleBoard: () => {
        const { run, view } = get();
        const result = createShuffleBoardSurfaceResult({ run, view });
        if (result.kind === 'ignored') {
            return;
        }
        set(result.patch);
    },

    toggleRegionShuffleArmed: () => {
        const { regionShuffleArmed, run, view } = get();
        const result = createRegionShuffleArmToggleSurfaceResult({ armed: regionShuffleArmed, run, view });
        if (result.kind === 'ignored') {
            return;
        }
        if (result.playArmSfx) {
            void resumeAudioContext();
            playPowerArmSfx(sfxGainFromStore() * 0.9);
        }
        set(result.patch);
    },

    notifyMemorizeBoardReady: (boardKey) => {
        runTimerController.notifyMemorizeBoardReady(boardKey);
    },

    skipMemorizePhase: () => {
        runTimerController.skipMemorizePhase();
    },

    buyStoreItem: (id) => {
        const { run } = get();
        // The store stop opens at a cleared floor (`isStoreStopFloor`), before the next one builds.
        if (!run || run.status !== 'levelComplete' || !isStoreStopFloor(run.lastLevelResult?.level)) {
            return;
        }
        const bought = buyStoreItem(run, id);
        if (bought) {
            set({ run: bought });
        }
    },

    // Rules 113 (`stop-choice-rules.ts`): reroll, sell and set aside, only while the stop is open.
    rerollAtStop: () => {
        const { run } = get();
        if (!run || run.status !== 'levelComplete' || !isStoreStopFloor(run.lastLevelResult?.level)) return;
        const next = rerollStopShelf(run);
        if (next) set({ run: next });
    },

    sellRelicAtStop: (id) => {
        const { run } = get();
        if (!run || run.status !== 'levelComplete' || !isStoreStopFloor(run.lastLevelResult?.level)) return;
        const next = sellRelic(run, id);
        if (next) set({ run: next });
    },

    setAsideAtStop: (id) => {
        const { run } = get();
        if (!run || run.status !== 'levelComplete' || !isStoreStopFloor(run.lastLevelResult?.level)) return;
        const next = setAsideRelic(run, id);
        if (next) set({ run: next });
    },

    evolveAtStop: (id) => {
        const { run } = get();
        if (!run || run.status !== 'levelComplete' || !isStoreStopFloor(run.lastLevelResult?.level)) {
            return;
        }
        const evolved = applyEvolution(run, id);
        if (evolved) {
            set({ run: evolved });
        }
    },

    fuseAtStop: (id) => {
        const { run } = get();
        if (!run || run.status !== 'levelComplete' || !isStoreStopFloor(run.lastLevelResult?.level)) {
            return;
        }
        const fused = applyFusion(run, id);
        if (fused) {
            set({ run: fused });
        }
    },

    descendIntoEndless: () => {
        const { run } = get();
        if (!run || !awaitsWardenChoice(run)) {
            return;
        }
        set({ run: descendIntoEndless(run) });
        get().continueToNextLevel();
    },

    travelThroughRealmDoor: (index) => {
        const { run } = get();
        if (!run || run.status !== 'levelComplete') {
            return;
        }
        const chosen = chooseRealmDoor(run, index);
        if (chosen !== run) {
            set({ run: chosen });
        }
        get().continueToNextLevel();
    },

    armMeteor: () => {
        if (get().view === 'inventory') get().closeSubscreen();
        const {run,view}=get();
        if (!run || view !== 'playing') return;
        if (run.meteorArmed) { set({run:{...run,meteorArmed:false}}); return; }
        if (!canAimMeteor(run)) return;
        void resumeAudioContext();
        playPowerArmSfx(sfxGainFromStore());
        set({run:{...run,meteorArmed:true},boardPinMode:false,peekModeArmed:false,regionShuffleArmed:false,tileSwapArmed:false,tileSwapFirstTileId:null});
    },
    useMeteor: (tileId) => {
        const {run,view}=get();
        if (!run?.meteorArmed || view !== 'playing') return;
        const command = createGameplayMeteorCommand(`meteor:${run.runSeed}:${run.board?.level}:${run.meteorCharges}:${tileId}`, tileId);
        const result = reduceGameplayCommand(run, command);
        if (!result.accepted) return;
        // The strike's own sound plays off the journal (`useItemEffectPublisher`), with its effect.
        void resumeAudioContext();
        applyResolvedRun(appendGameplayJournal(result.run, [command], result.events));
    },
    useBomb: () => {
        const { run, view } = get();
        if (!run || view !== 'playing') {
            return;
        }
        const target = bombTargetTileId(run);
        if (!target) {
            return;
        }
        const command = createGameplayBombCommand(
            `bomb:${run.runSeed}:${run.board?.level ?? 0}:${run.bombCharges}:${target}`,
            target
        );
        const result = reduceGameplayCommand(run, command);
        if (!result.accepted) {
            return;
        }
        // The blast's own sound plays off the journal (`useItemEffectPublisher`), with its effect.
        void resumeAudioContext();
        set({ run: appendGameplayJournal(result.run, [command], result.events) });
    },

    useSweep: (trait) => {
        const { run, view } = get();
        if (!run || view !== 'playing') return;
        const command = createGameplaySweepCommand(`sweep:${run.runSeed}:${run.board?.level ?? 0}:${runNonNegativeInteger(run.sweepsThisFloor)}:${trait}`, trait);
        const result = reduceGameplayCommand(run, command);
        if (!result.accepted) return;
        // The pair goes the bomb's way on the board, off the journal (`useItemEffectPublisher`).
        void resumeAudioContext();
        set({ run: appendGameplayJournal(result.run, [command], result.events) });
    },
    useInscribe: (tileId, trait) => {
        const { run, view } = get();
        if (!run || view !== 'playing') return;
        const command = createGameplayInscribeCommand(`inscribe:${run.runSeed}:${run.board?.level ?? 0}:${runNonNegativeInteger(run.inscriptionsThisFloor)}:${tileId}`, tileId, trait);
        const result = reduceGameplayCommand(run, command);
        if (!result.accepted) return;
        void resumeAudioContext();
        set({ run: appendGameplayJournal(result.run, [command], result.events) });
    },

    takeMisersPurse: (replaceRelicId) => {
        const { run, view } = get();
        if (!run || view !== 'playing' || !canTakeMisersPurse(run)) return;
        const command = createGameplayTakeRelicCommand(`take-relic:${run.runSeed}:${run.board?.level ?? 0}:misers_purse`, replaceRelicId);
        const result = reduceGameplayCommand(run, command);
        if (!result.accepted) return;
        void resumeAudioContext();
        set({ run: appendGameplayJournal(result.run, [command], result.events) });
    },
    useStillBell: () => {
        const { run, view } = get();
        if (!run || view !== 'playing' || !canRingStillBell(run)) return;
        const command = createGameplayStillBellCommand(`still-bell:${run.runSeed}:${run.board?.level ?? 0}:${runNonNegativeInteger(run.stillBellUsesThisRun)}`);
        const result = reduceGameplayCommand(run, command);
        if (!result.accepted) return;
        void resumeAudioContext();
        set({ run: appendGameplayJournal(result.run, [command], result.events) });
    },
    useStormGlass: () => {
        const { run, view } = get();
        if (!run || view !== 'playing' || !canBreakStormGlass(run)) return;
        const command = createGameplayStormGlassCommand(`storm-glass:${run.runSeed}:${run.board?.level ?? 0}:${runNonNegativeInteger(run.stormGlassUsesThisRun)}`);
        const result = reduceGameplayCommand(run, command);
        if (!result.accepted) return;
        // The storm's sound plays off the journal (`useItemEffectPublisher`), with its effect.
        void resumeAudioContext();
        set({ run: appendGameplayJournal(result.run, [command], result.events) });
    },
    useCrucible: () => {
        const { run, view } = get();
        if (!run || view !== 'playing') return;
        const target = crucibleTargetTileId(run);
        if (!target) return;
        const command = createGameplayCrucibleCommand(
            `crucible:${run.runSeed}:${run.board?.level ?? 0}:${runNonNegativeInteger(run.crucibleUsesThisRun)}:${target}`,
            target
        );
        const result = reduceGameplayCommand(run, command);
        if (!result.accepted) return;
        // The melt's sound plays off the journal (`useItemEffectPublisher`), with its effect.
        void resumeAudioContext();
        set({ run: appendGameplayJournal(result.run, [command], result.events) });
    },

    igniteZone: () => {
        const { run, view } = get();
        if (!run || view !== 'playing' || !canIgniteZone(run)) return;
        playVerbEffect(verbItemEffect('ignite', run.board));
        set({ run: igniteZoneRule(run) });
    },

    cashInCombo: () => {
        const { run, view } = get();
        if (!run || view !== 'playing' || !canCashIn(run)) return;
        void resumeAudioContext();
        playPowerArmSfx(sfxGainFromStore());
        set({ run: cashInComboRule(run) });
    },

    startHold: () => {
        const { run, view } = get();
        if (!run || view !== 'playing' || !canStartHold(run)) return;
        playVerbEffect(verbItemEffect('hold', run.board));
        set({ run: startHoldRule(run) });
    },

    carve: (direction) => {
        const { run, view } = get();
        if (!run || view !== 'playing' || !canCarve(run)) return;
        playVerbEffect(verbItemEffect('carve', run.board, { direction }));
        set({ run: carveRule(run, direction) });
    },

    reprise: () => {
        const { run, view } = get();
        if (!run || view !== 'playing' || !canReprise(run)) return;
        playVerbEffect(verbItemEffect('reprise', run.board));
        applyResolvedRun(repriseRule(run, applyMissBudget));
    },

    releaseHold: () => {
        const { run, view } = get();
        if (!run || view !== 'playing') return;
        const released = releaseHoldRule(run);
        if (!released) return;
        playVerbEffect(verbItemEffect('hold_release', run.board, { heldTileIds: run.heldSeedIds ?? [] }));
        applyResolvedRun(released.run);
    },

    resolveZone: () => {
        const { run, view } = get();
        if (!run || view !== 'playing' || !isZoneActive(run)) return;
        playVerbEffect(verbItemEffect('resolve', run.board));
        set({ run: resolveZoneRule(run) });
    },

    applyFlashPairPower: () => {
        const { run, view } = get();
        const result = createFlashPairSurfaceResult({ run, view });
        if (result.kind === 'ignored') {
            return;
        }
        if (result.playArmSfx) {
            void resumeAudioContext();
            playPowerArmSfx(sfxGainFromStore() * 0.78);
        }
        set(result.patch);
    },

    greetFloorResident: () => {
        const { run, view } = get();
        const result = createGreetCurioSurfaceResult({ run, view });
        if (result.kind === 'ignored') {
            return;
        }
        if (result.playArmSfx) {
            void resumeAudioContext();
            playPowerArmSfx(sfxGainFromStore() * 0.7);
        }
        set(result.patch);
    },

    toggleBoardPinMode: () => {
        const { boardPinMode, run, view } = get();
        const result = createBoardPinModeToggleResult({ boardPinMode, run, view });
        if (result.kind === 'ignored') {
            return;
        }
        if (result.playArmSfx) {
            void resumeAudioContext();
            playPowerArmSfx(sfxGainFromStore() * 0.92);
        }
        set(result.patch);
    },


    pause: () => {
        executePauseRun({
            applyResolvedRun,
            clearAllTimers,
            freezeRun,
            getState: get,
            playPauseOpenSfx: () => playPauseOpenSfx(sfxGainFromStore()),
            playPauseResumeSfx: () => playPauseResumeSfx(sfxGainFromStore()),
            resumeRunWithTimers,
            resumeUiSfxContext,
            setState: set
        });
    },

    resume: () => {
        executeResumeRun({
            applyResolvedRun,
            clearAllTimers,
            freezeRun,
            getState: get,
            playPauseOpenSfx: () => playPauseOpenSfx(sfxGainFromStore()),
            playPauseResumeSfx: () => playPauseResumeSfx(sfxGainFromStore()),
            resumeRunWithTimers,
            resumeUiSfxContext,
            setState: set
        });
    },

    autoMatchFinalPair: () => {
        const { run, view } = get();
        if (!run || view !== 'playing') return;
        const command = createGameplayFinalPairRevealCommand(`final-pair:${run.runSeed}:${run.board?.level ?? 0}:${run.gameplayCommandJournal?.length ?? 0}`);
        const result = reduceGameplayCommand(run, command);
        if (!result.accepted) return;
        set({ ...BOARD_FLOATER_POP_CLEAR, boardPinMode: false, peekModeArmed: false, tileSwapArmed: false,
            tileSwapFirstTileId: null, regionShuffleArmed: false,
            run: appendGameplayJournal(result.run, [command], result.events) });
        void resumeAudioContext();
        playFlipSfx(sfxGainFromStore(), comboMeterFromStore());
        scheduleResolveTimer(result.run.timerState.resolveRemainingMs ?? 0);
    },

    reflowBoard: (columns) => {
        const run = get().run;
        if (!run) return;
        const next = reflowRunBoard(run, columns);
        if (next === run) return;
        const command = createGameplayReflowCommand(`board-reflow:${run.runSeed}:${run.board!.level}:${run.gameplayCommandJournal?.length ?? 0}`, columns);
        const result = reduceGameplayCommand(run, command);
        if (!result.accepted) return;
        runTimerController.refreshPendingMemorizeBoard(result.run);
        set({ run: appendGameplayJournal(result.run, [command], result.events) });
    },

    continueToNextLevel: () => {
        executeContinueToNextLevel({
            applyResolvedRun,
            clearAllTimers,
            continueToNextLevel: () => get().continueToNextLevel(),
            getState: get,
            prepareMemorizeTimerForBoardReady,
            setState: set
        });
    },

    restartRun: () => {
        const { run, view } = get();
        runLifecycleController.restartRun();
        noteReplayAfterRunStart({ run, view });
    },

    endRun: () => {
        runLifecycleController.endRun();
    },

    triggerDebugReveal: () => {
        runLifecycleController.triggerDebugReveal();
    }
}));

registerPersistenceWriteFailureHandler(({ consecutive }) => {
    useAppStore.setState({
        persistenceWriteNotice: persistenceNoticeForConsecutiveFailures(consecutive)
    });
});

// The save changed on disk under the running game (SR-B3): load it rather than write over it.
const saveFileWatch = createSaveFileWatch({
    check: () => desktopClient.checkSaveFile(),
    isActive: () => {
        const state = useAppStore.getState();
        return state.hydrated && !state.saveWritesBlockedByReadFailure;
    },
    onReload: (saveData, revision) => {
        noteSaveRevision(revision);
        const merged = mergeHonorUnlockTags(saveData);
        useAppStore.setState({ saveData: merged, settings: merged.settings, persistenceWriteNotice: SAVE_RELOADED_NOTICE });
        if (merged !== saveData) runPersistenceInBackground(() => persistSaveDataSafely(merged));
    },
    onRewrite: () => runPersistenceInBackground(() => persistSaveDataSafely(useAppStore.getState().saveData))
});
registerSaveWrittenHandler(() => void saveFileWatch.checkNow());
// Only the desktop shell has a file that can change under the game; read the bridge directly, as tests mock desktop-client.
if (typeof window !== 'undefined' && window.desktop != null) startSaveFileWatch(saveFileWatch.checkNow);

// Item drops are read off the run as it changes (`itemDropFeed.ts`), so a drop landing while the
// game screen remounts between floors is still shown.
useAppStore.subscribe((state, previous) => {
    if (state.run !== previous.run) enqueueItemDrops(itemDropsBetween(previous.run, state.run));
});

// A run put down and picked up again (`suspendedRun.ts`): a frozen snapshot is kept at the run's
// safe moments, and dropped once the run is over, so closing the game mid-run loses nothing.
const isSuspendMoment = (previous: RunState | null, next: RunState): boolean =>
    previous === null ||
    previous.runSeed !== next.runSeed ||
    (next.status !== previous.status && (next.status === 'paused' || next.status === 'levelComplete')) ||
    next.board?.level !== previous.board?.level;

useAppStore.subscribe((state, previous) => {
    if (state.run === previous.run) return;
    if (previous.run && (!state.run || state.run.status === 'gameOver')) {
        // Save and leave wrote the snapshot on purpose; leaving any other way ends the run.
        if (keepSuspendedRunOnLeave && !state.run) {
            keepSuspendedRunOnLeave = false;
            return;
        }
        clearSuspendedRun();
        return;
    }
    if (isSuspendableRun(state.run) && isSuspendMoment(previous.run, state.run)) {
        try {
            writeSuspendedRun(freezeRunSnapshotForPlayingMetaOverlay(state.run), state.runStartSaveData);
        } catch (error) {
            // Keeping the run for later must never cost the run now.
            console.warn('[suspended-run] could not snapshot the run', error);
        }
    }
});

// The self-guided playtest (ST-8): run-end questions a reload or a closed tab left owed are asked when the menu shows,
// once the save is loaded (`playtestPendingRunEndAsk`). The normal path, leaving the results screen, asks first.
useAppStore.subscribe((state, previous) => {
    if (!state.hydrated || state.view !== 'menu' || (previous.hydrated && previous.view === 'menu')) return;
    const patch = playtestPendingRunEndAsk(state);
    if (patch) useAppStore.setState(patch);
});

// Pair-distance hints or seen-card marks on at any point mark the run as assisted when it ends (`runAssist.ts`).
useAppStore.subscribe((state, previous) => {
    trackRunAssist(previous.run, state.run, assistSettingsOn(state.settings));
});

// The cards seen this floor, for the seen-card marks (`seenCards.ts`); tracked with the setting off too.
useAppStore.subscribe((state, previous) => {
    if (state.run !== previous.run) trackSeenCards(previous.run, state.run);
});

/**
 * Leaving the game - another app, a minimised window, a closed tab - pauses the run and keeps it,
 * as a phone game must: the board is not played while nobody is looking at it.
 */
export const putTheRunDown = (): void => {
    const { run, view, runStartSaveData } = useAppStore.getState();
    if (view !== 'playing' || !isSuspendableRun(run)) return;
    if (run.status === 'paused' || run.status === 'levelComplete') {
        writeSuspendedRun(run, runStartSaveData);
        return;
    }
    useAppStore.getState().pause();
    const after = useAppStore.getState().run;
    // A run that would not pause (a beat between states) is still kept, frozen where it stands.
    if (after && after.status !== 'paused' && isSuspendableRun(after)) {
        writeSuspendedRun(freezeRunSnapshotForPlayingMetaOverlay(after), runStartSaveData);
    }
};

/**
 * What counts as leaving: the tab hidden or closed, and the window losing focus (alt-tab, a click
 * on another app, the Steam overlay taking the input). Visibility alone missed alt-tab on desktop,
 * where a window behind another is still "visible", so the run's timers kept going (SR-A4).
 * steamworks.js 0.4.0 exposes no GameOverlayActivated callback; the overlay is covered by blur
 * only where it takes the window's focus.
 */
export const installRunPutDownTriggers = (
    win: Pick<Window, 'addEventListener'>,
    doc: Pick<Document, 'addEventListener' | 'visibilityState'>,
    putDown: () => void = putTheRunDown
): void => {
    doc.addEventListener('visibilitychange', () => {
        if (doc.visibilityState === 'hidden') putDown();
    });
    win.addEventListener('pagehide', putDown);
    // `blur` does not bubble and this listener is not a capturing one, so a control inside the page
    // losing focus never reaches it: only the window's own blur does.
    win.addEventListener('blur', putDown);
};

if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    installRunPutDownTriggers(window, document);
}
