import { DEFAULT_CLASSIC_RUN_SETUP } from '../../shared/classic-run-setup';
import { makePair, makeRun } from '../../shared/test/game-fixtures';
import { isTileFlipBlocked } from '../../shared/realm-weather-rules';
import { MISS_DECISION_HOLD_MS } from '../../shared/scoring-rules';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { BoardState, RunState, Tile } from '../../shared/contracts';
import { buildBoard, countFindablePairs } from '../../shared/board-generation';
import { createNewRun, createRunSummary } from '../../shared/game-core';
import { createPlayablePathFixture, type PlayablePathFixtureId } from '../../shared/playable-path-fixtures';
import { createDefaultSaveData } from '../../shared/save-data';
import { calculateTileTraitMismatchPenalty } from '../../shared/tile-trait-rules';
import { BOARD_FLOATER_POP_CLEAR } from './matchScorePop';
import { installRunPutDownTriggers, useAppStore } from './useAppStore';
import { MEMORIZE_SKIP_MOMENTUM_MAX } from '../../shared/memorize-skip-reward-rules';
import { runChainMomentumPairs, runChainTier } from '../../shared/chain-tier-rules';
import { readSuspendedRun, summarizeSuspendedRun, writeSuspendedRun } from './suspendedRun';
import { summarizeReplayRecord } from '../../shared/replay-record';
import { withPlaytestModeOn } from './playtestAnswerHooks';
import { withPlaytestRun } from './replayRecordHooks';
import { activateContentLockFromEnv, DEMO_HELD_BACK_RELIC_IDS } from '../../shared/content-lock';
import { FULL_CONTENT_LOCK, setActiveContentLock } from '../../shared/content-lock-state';
import { legalRelicBans } from '../../shared/relic-ban-rules';
import { GAME_RULES_VERSION } from '../../shared/contracts';

const gameSfxMocks = vi.hoisted(() => ({
    playDeepGameSfx: vi.fn(),
    playFlipSfx: vi.fn(),
    playFloorClearSfx: vi.fn(),
    playGambitCommitSfx: vi.fn(),
    playMatchPayoffSfx: vi.fn(),
    playPeekPowerSfx: vi.fn(),
    playPowerArmSfx: vi.fn(),
    playResolveSfx: vi.fn(),
    resumeAudioContext: vi.fn(),
    sfxGainFromSettings: (masterVolume: number, sfxVolume: number) =>
        Math.max(0, Math.min(1, masterVolume)) * Math.max(0, Math.min(1, sfxVolume))
}));

const uiSfxMocks = vi.hoisted(() => ({
    playPauseOpenSfx: vi.fn(),
    playPauseResumeSfx: vi.fn(),
    playRunStartSfx: vi.fn(),
    playUiConfirmSfx: vi.fn(),
    resumeUiSfxContext: vi.fn()
}));

vi.mock('../audio/gameSfx', () => gameSfxMocks);
vi.mock('../audio/uiSfx', () => uiSfxMocks);

const resetStore = (): void => {
    const saveData = createDefaultSaveData();

    useAppStore.setState({
        hydrated: true,
        hydrating: false,
        steamConnected: false,
        view: 'menu',
        settingsReturnView: 'menu',
        subscreenReturnView: 'menu',
        saveData,
        settings: saveData.settings,
        run: null,
        runStartSaveData: null,
        newlyUnlockedAchievements: [],
        achievementBridgeNotice: null,
        persistenceWriteNotice: null,
        saveReadFailureNotice: null,
        saveWritesBlockedByReadFailure: false,
        boardPinMode: false,
        peekModeArmed: false,
        tileSwapArmed: false,
        tileSwapFirstTileId: null,
        ...BOARD_FLOATER_POP_CLEAR
    });
};

const currentBoardReadyKey = (): string => {
    const board = useAppStore.getState().run?.board;
    if (!board) {
        throw new Error('Expected an active board');
    }
    return `${board.level}|${board.columns}x${board.rows}|${[...board.tiles]
        .map((tile) => tile.id)
        .sort()
        .join('|')}`;
};

const notifyCurrentBoardReady = (): void => {
    useAppStore.getState().notifyMemorizeBoardReady(currentBoardReadyKey());
};

const normalPairGroups = (board: BoardState): Tile[][] => {
    const groups = new Map<string, Tile[]>();
    for (const tile of board.tiles) {
        if (tile.pairKey === '__wild__') {
            continue;
        }
        const group = groups.get(tile.pairKey) ?? [];
        group.push(tile);
        groups.set(tile.pairKey, group);
    }
    return [...groups.values()].filter((group) => group.length === 2);
};

const installPlayablePathFixture = (id: PlayablePathFixtureId): void => {
    const fixture = createPlayablePathFixture(id);

    useAppStore.setState({
        run: fixture.run,
        saveData: fixture.saveData,
        settings: fixture.saveData.settings,
        view: fixture.view
    });
};

const visibleProgressionSignature = (): string => {
    const { run, view } = useAppStore.getState();
    return [
        view,
        run?.status ?? 'no-run',
        run?.board?.level ?? 'no-board'
    ].join('|');
};

const driveOneVisibleProgressionStep = (): boolean => {
    const { run, view } = useAppStore.getState();
    if (!run) {
        return false;
    }

    if (view !== 'playing' || run.status !== 'levelComplete') {
        return false;
    }

    useAppStore.getState().continueToNextLevel();
    return true;
};

describe('useAppStore timers', () => {
    beforeEach(() => {
        window.localStorage.clear();
        vi.useFakeTimers();
        resetStore();
    });

    afterEach(() => {
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
        vi.clearAllMocks();
    });

    it('auto-matches the final pair once through the normal resolve timer', () => {
        const run = makeRun(makePair('ember', 'ember'));
        useAppStore.setState({ run, view: 'playing' });
        useAppStore.getState().autoMatchFinalPair();
        expect(useAppStore.getState().run?.status).toBe('resolving');
        expect(useAppStore.getState().run?.board?.flippedTileIds).toHaveLength(2);
        useAppStore.getState().autoMatchFinalPair();
        vi.advanceTimersByTime(300);
        const cleared = useAppStore.getState().run!;
        expect(cleared.status).toBe('levelComplete');
        expect(cleared.stats.matchesFound).toBe(run.stats.matchesFound + 1);
        expect(cleared.gameplayCommandJournal?.map(command => command.type)).toEqual(['board.final_pair_reveal', 'board.turn_resolve']);
        expect(gameSfxMocks.playFloorClearSfx).toHaveBeenCalledTimes(1);
        useAppStore.getState().autoMatchFinalPair();
        expect(useAppStore.getState().run).toBe(cleared);
    });

    it('freezes an automatic final pair on pause and finishes it on resume', () => {
        useAppStore.setState({ run: makeRun(makePair('ember', 'ember')), view: 'playing' });
        useAppStore.getState().autoMatchFinalPair();
        vi.advanceTimersByTime(100);
        useAppStore.getState().pause();
        vi.advanceTimersByTime(1000);
        expect(useAppStore.getState().run?.status).toBe('paused');
        useAppStore.getState().autoMatchFinalPair();
        expect(useAppStore.getState().run?.status).toBe('paused');
        useAppStore.getState().resume();
        vi.advanceTimersByTime(200);
        expect(useAppStore.getState().run?.status).toBe('levelComplete');
    });

    it.each([
        'floorClearWithRouteChoices'
    ] satisfies PlayablePathFixtureId[])(
        'drives the %s playable interlude fixture to the next playable state',
        (fixtureId) => {
            installPlayablePathFixture(fixtureId);

            for (let step = 0; step < 6; step += 1) {
                const { run, view } = useAppStore.getState();
                if (view === 'playing' && run?.status !== 'levelComplete') {
                    break;
                }

                const before = visibleProgressionSignature();
                expect(driveOneVisibleProgressionStep()).toBe(true);
                expect(visibleProgressionSignature()).not.toBe(before);
            }

            const { run, view } = useAppStore.getState();
            expect(view).toBe('playing');
            expect(run?.status).not.toBe('levelComplete');
        }
    );

    it('starts the memorize countdown only after the current board reports ready', async () => {
        useAppStore.getState().startRun();

        const memorizeDuration = useAppStore.getState().run?.timerState.memorizeRemainingMs ?? 0;
        await vi.advanceTimersByTimeAsync(memorizeDuration + 1000);
        expect(useAppStore.getState().run?.status).toBe('memorize');

        useAppStore.getState().notifyMemorizeBoardReady('stale-board');
        await vi.advanceTimersByTimeAsync(memorizeDuration + 1000);
        expect(useAppStore.getState().run?.status).toBe('memorize');

        notifyCurrentBoardReady();
        await vi.advanceTimersByTimeAsync(memorizeDuration + 1);
        expect(useAppStore.getState().run?.status).toBe('playing');
    });

    it('ends the study period when the player says so, and stops the clock ending it twice', async () => {
        useAppStore.getState().startRun();
        notifyCurrentBoardReady();

        const memorizeDuration = useAppStore.getState().run?.timerState.memorizeRemainingMs ?? 0;
        expect(useAppStore.getState().run?.status).toBe('memorize');

        useAppStore.getState().skipMemorizePhase();

        expect(useAppStore.getState().run?.status).toBe('playing');
        expect(useAppStore.getState().run?.timerState.memorizeRemainingMs).toBeNull();

        // The countdown that was running has to be cancelled, not merely outrun: firing it into
        // a phase that is already over is how a skipped study period would undo itself.
        const flipHistoryAfterSkip = useAppStore.getState().run?.flipHistory;
        await vi.advanceTimersByTimeAsync(memorizeDuration + 1);
        expect(useAppStore.getState().run?.status).toBe('playing');
        expect(useAppStore.getState().run?.flipHistory).toEqual(flipHistoryAfterSkip);
    });

    /*
     * The gesture used to be pure subtraction - give up clock, get back the clock you gave up.
     * It banks chain momentum now, so that reading the board fast is worth something on the
     * board. Capped below the first rung, so it is a head start and never a free tier.
     */
    it('banks chain momentum for the study time the player hands back', () => {
        useAppStore.getState().startRun();
        notifyCurrentBoardReady();
        expect(useAppStore.getState().run?.status).toBe('memorize');
        expect(useAppStore.getState().run?.skipMomentumThisChain ?? 0).toBe(0);

        useAppStore.getState().skipMemorizePhase();

        const run = useAppStore.getState().run;
        // Skipped with the whole window still in front of them: the full payout.
        expect(run?.skipMomentumThisChain).toBe(MEMORIZE_SKIP_MOMENTUM_MAX);
        expect(runChainMomentumPairs(run!)).toBe(MEMORIZE_SKIP_MOMENTUM_MAX);
        // A head start, not a rung: the streak is still zero and the ladder still reads none.
        expect(run?.stats.currentStreak).toBe(0);
        expect(runChainTier(run!)).toBe('none');
    });

    it('pays nothing when the clock runs the study period out by itself', async () => {
        useAppStore.getState().startRun();
        notifyCurrentBoardReady();

        const memorizeDuration = useAppStore.getState().run?.timerState.memorizeRemainingMs ?? 0;
        await vi.advanceTimersByTimeAsync(memorizeDuration + 1);

        expect(useAppStore.getState().run?.status).toBe('playing');
        expect(useAppStore.getState().run?.skipMomentumThisChain ?? 0).toBe(0);
    });

    it('ignores a skip when there is no study period to end', () => {
        useAppStore.getState().skipMemorizePhase();

        expect(useAppStore.getState().run).toBeNull();
    });

    it('GLD-P0-006: hydrate read failure is visible and blocks default-profile autosave', async () => {
        window.localStorage.setItem('memory-dungeon-save-data', '{not-valid-json');
        useAppStore.setState({
            hydrated: false,
            hydrating: false,
            saveReadFailureNotice: null,
            saveWritesBlockedByReadFailure: false
        });

        await useAppStore.getState().hydrate();

        expect(useAppStore.getState().hydrated).toBe(true);
        expect(useAppStore.getState().saveReadFailureNotice).toContain('Save read failed');
        expect(useAppStore.getState().saveWritesBlockedByReadFailure).toBe(true);
        expect(window.localStorage.getItem('memory-dungeon-save-data')).toBe('{not-valid-json');

        await useAppStore.getState().dismissPowersFtue();

        expect(useAppStore.getState().saveData.powersFtueSeen).toBe(true);
        expect(useAppStore.getState().saveData.onboardingDismissed).toBe(false);
        expect(window.localStorage.getItem('memory-dungeon-save-data')).toBe('{not-valid-json');
    });

    it('ST-8: a tester who reloaded on the results screen is asked the run-end questions once the menu shows', async () => {
        const ended: RunState = { ...createNewRun(0, { runSeed: 7, gameMode: 'endless' }), relics: ['tallow_candle'], status: 'gameOver', runEndReason: 'quit' };
        const saved = withPlaytestRun(withPlaytestModeOn(createDefaultSaveData(), 500), ended, 1_000);
        window.localStorage.setItem('memory-dungeon-save-data', JSON.stringify(saved));
        useAppStore.setState({ hydrated: false, hydrating: false, view: 'boot', playtestLastRunEnd: null, playtestRunEndAsk: null });

        await useAppStore.getState().hydrate();

        expect(useAppStore.getState().view).toBe('menu');
        expect(useAppStore.getState().playtestRunEndAsk).toEqual({ endedAtMs: 1_000, relicIds: ['tallow_candle'] });
        // Skipped, the record stops owing them: the next visit to the menu asks nothing.
        useAppStore.getState().answerPlaytestRunEnd(null);
        expect(useAppStore.getState().playtestRunEndAsk).toBeNull();
        useAppStore.setState({ view: 'settings' });
        useAppStore.setState({ view: 'menu' });
        expect(useAppStore.getState().playtestRunEndAsk).toBeNull();
        expect(useAppStore.getState().saveData.playerStats?.playtestRuns?.at(-1)?.answers?.runEndSkipped).toBe(true);
    });

    it('ST-8: leaving the results screen for the menu still asks about the run that just ended', () => {
        const ended: RunState = { ...createNewRun(0, { runSeed: 7, gameMode: 'endless' }), relics: ['tallow_candle'], status: 'gameOver', runEndReason: 'quit' };
        const saveData = withPlaytestRun(withPlaytestModeOn(createDefaultSaveData(), 500), ended, 1_000);
        const lastEnd = { endedAtMs: 1_000, relicIds: ['tallow_candle' as const] };
        useAppStore.setState({ saveData, run: ended, view: 'gameOver', playtestLastRunEnd: lastEnd, playtestRunEndAsk: null });

        useAppStore.getState().goToMenu();

        expect(useAppStore.getState().playtestLastRunEnd).toBeNull();
        expect(useAppStore.getState().playtestRunEndAsk).toEqual(lastEnd);
    });

    it('treats valid JSON with a non-object save root as a protected read failure', async () => {
        window.localStorage.setItem('memory-dungeon-save-data', '["corrupt"]');
        useAppStore.setState({ hydrated: false, hydrating: false });

        await useAppStore.getState().hydrate();

        expect(useAppStore.getState().saveWritesBlockedByReadFailure).toBe(true);
        expect(window.localStorage.getItem('memory-dungeon-save-data')).toBe('["corrupt"]');
    });

    it('protects an unrecognizable object-shaped browser save from autosave', async () => {
        window.localStorage.setItem('memory-dungeon-save-data', '{"undocumentedSave":true}');
        useAppStore.setState({ hydrated: false, hydrating: false });

        await useAppStore.getState().hydrate();

        expect(useAppStore.getState().saveWritesBlockedByReadFailure).toBe(true);
        expect(window.localStorage.getItem('memory-dungeon-save-data')).toBe('{"undocumentedSave":true}');
    });

    it('protects a browser save from a newer schema instead of downgrading it', async () => {
        const defaultSave = createDefaultSaveData();
        const futureSave = JSON.stringify({ ...defaultSave, schemaVersion: defaultSave.schemaVersion + 1 });
        window.localStorage.setItem('memory-dungeon-save-data', futureSave);
        useAppStore.setState({ hydrated: false, hydrating: false });

        await useAppStore.getState().hydrate();

        expect(useAppStore.getState().saveWritesBlockedByReadFailure).toBe(true);
        expect(window.localStorage.getItem('memory-dungeon-save-data')).toBe(futureSave);
    });


    it('freezes a pending board resolution while settings are open', async () => {
        useAppStore.getState().startRun();
        notifyCurrentBoardReady();

        const memorizeDuration = useAppStore.getState().run?.timerState.memorizeRemainingMs ?? 0;
        await vi.advanceTimersByTimeAsync(memorizeDuration + 1);

        const run = useAppStore.getState().run;
        expect(run?.status).toBe('playing');

        const board = run?.board;
        expect(board).not.toBeNull();

        const pairGroups = normalPairGroups(board!);
        const firstTile = pairGroups[0]?.[0];
        const mismatchTile = pairGroups[1]?.[0];

        expect(firstTile).toBeDefined();
        expect(mismatchTile).toBeDefined();

        const expectedTriesAfterResolve =
            1 + calculateTileTraitMismatchPenalty(run!, [firstTile!, mismatchTile!], board!).triesDelta;

        useAppStore.getState().pressTile(firstTile!.id);
        useAppStore.getState().pressTile(mismatchTile!.id);

        expect(useAppStore.getState().run?.status).toBe('resolving');

        useAppStore.getState().openSettings('playing');
        expect(useAppStore.getState().view).toBe('settings');
        expect(useAppStore.getState().run?.status).toBe('paused');

        await vi.advanceTimersByTimeAsync(1200);

        expect(useAppStore.getState().run?.stats.tries).toBe(0);

        useAppStore.getState().closeSettings();
        expect(useAppStore.getState().view).toBe('playing');
        expect(useAppStore.getState().run?.status).toBe('resolving');

        // A new run holds the Gambit, so a miss waits out the decision hold (`MISS_DECISION_HOLD_MS`).
        await vi.advanceTimersByTimeAsync(MISS_DECISION_HOLD_MS + 200);

        expect(useAppStore.getState().run?.status).toBe('playing');
        expect(useAppStore.getState().run?.stats.tries).toBe(expectedTriesAfterResolve);
    });


    it('holds a miss for the player with Wait for me on a miss, through a pause, until Go on', async () => {
        useAppStore.setState({ settings: { ...useAppStore.getState().settings, waitOnMiss: true } });
        useAppStore.getState().startRun();
        notifyCurrentBoardReady();

        const memorizeDuration = useAppStore.getState().run?.timerState.memorizeRemainingMs ?? 0;
        await vi.advanceTimersByTimeAsync(memorizeDuration + 1);
        expect(useAppStore.getState().run?.waitOnMiss).toBe(true);

        const pairGroups = normalPairGroups(useAppStore.getState().run!.board!);
        const firstTile = pairGroups[0]?.[0];
        const mismatchTile = pairGroups[1]?.[0];
        useAppStore.getState().pressTile(firstTile!.id);
        useAppStore.getState().pressTile(mismatchTile!.id);
        expect(useAppStore.getState().run?.status).toBe('resolving');
        expect(useAppStore.getState().run?.timerState.resolveRemainingMs).toBeNull();

        // A minute passes: no clock runs, so nothing resolves by itself.
        await vi.advanceTimersByTimeAsync(60_000);
        expect(useAppStore.getState().run?.status).toBe('resolving');
        expect(useAppStore.getState().run?.stats.mismatches).toBe(0);

        // A pause and back keeps it held.
        useAppStore.getState().openSettings('playing');
        expect(useAppStore.getState().run?.status).toBe('paused');
        useAppStore.getState().closeSettings();
        await vi.advanceTimersByTimeAsync(MISS_DECISION_HOLD_MS * 3);
        expect(useAppStore.getState().run?.status).toBe('resolving');

        useAppStore.getState().goOnFromMiss();
        await vi.advanceTimersByTimeAsync(50);
        expect(useAppStore.getState().run?.status).toBe('playing');
        expect(useAppStore.getState().run?.stats.mismatches).toBe(1);
    });

    it('goes on at once when a missed card is tapped during the decision hold', async () => {
        useAppStore.getState().startRun();
        notifyCurrentBoardReady();

        const memorizeDuration = useAppStore.getState().run?.timerState.memorizeRemainingMs ?? 0;
        await vi.advanceTimersByTimeAsync(memorizeDuration + 1);

        const board = useAppStore.getState().run?.board;
        expect(board).not.toBeNull();

        const pairGroups = normalPairGroups(board!);
        const firstTile = pairGroups[0]?.[0];
        const mismatchTile = pairGroups[1]?.[0];

        expect(firstTile).toBeDefined();
        expect(mismatchTile).toBeDefined();

        useAppStore.getState().pressTile(firstTile!.id);
        useAppStore.getState().pressTile(mismatchTile!.id);

        expect(useAppStore.getState().run?.status).toBe('resolving');

        useAppStore.getState().pressTile(firstTile!.id);
        await vi.advanceTimersByTimeAsync(50);

        expect(useAppStore.getState().run?.status).toBe('playing');
        expect(useAppStore.getState().run?.stats.mismatches).toBe(1);
        expect(useAppStore.getState().matchScorePop).toBeNull();
        expect(useAppStore.getState().mismatchScorePop).not.toBeNull();
        expect(useAppStore.getState().mismatchScorePop?.tileIdA).toBe(firstTile!.id);
        expect(useAppStore.getState().mismatchScorePop?.tileIdB).toBe(mismatchTile!.id);
    });
    it('does not set matchScorePop on mismatch resolve; mismatches increment and mismatchScorePop payload is stored', async () => {
        useAppStore.getState().startRun();
        notifyCurrentBoardReady();

        const memorizeDuration = useAppStore.getState().run?.timerState.memorizeRemainingMs ?? 0;
        await vi.advanceTimersByTimeAsync(memorizeDuration + 1);

        const board = useAppStore.getState().run?.board;
        expect(board).not.toBeNull();

        const pairGroups = normalPairGroups(board!);
        const firstTile = pairGroups[0]?.[0];
        const mismatchTile = pairGroups[1]?.[0];

        expect(firstTile).toBeDefined();
        expect(mismatchTile).toBeDefined();

        useAppStore.getState().pressTile(firstTile!.id);
        useAppStore.getState().pressTile(mismatchTile!.id);

        expect(useAppStore.getState().run?.status).toBe('resolving');

        // A new run holds the Gambit, so a miss waits out the decision hold (`MISS_DECISION_HOLD_MS`).
        await vi.advanceTimersByTimeAsync(MISS_DECISION_HOLD_MS + 200);

        expect(useAppStore.getState().run?.status).toBe('playing');
        expect(useAppStore.getState().run?.stats.mismatches).toBe(1);
        expect(useAppStore.getState().matchScorePop).toBeNull();
        expect(useAppStore.getState().mismatchScorePop).not.toBeNull();
        expect(useAppStore.getState().mismatchScorePop?.tileIdA).toBe(firstTile!.id);
        expect(useAppStore.getState().mismatchScorePop?.tileIdB).toBe(mismatchTile!.id);
    });

    it('gambit triple-no-match sets mismatchScorePop with tileIdC in flip order', async () => {
        useAppStore.getState().startRun();
        notifyCurrentBoardReady();

        const memorizeDuration = useAppStore.getState().run?.timerState.memorizeRemainingMs ?? 0;
        await vi.advanceTimersByTimeAsync(memorizeDuration + 1);

        const runAfterMem = useAppStore.getState().run!;
        const threePairBoard = buildBoard(2, {
            runSeed: runAfterMem.runSeed,
            runRulesVersion: runAfterMem.runRulesVersion,
            activeMutators: runAfterMem.activeMutators
        });
        useAppStore.setState({
            run: {
                ...runAfterMem,
                board: threePairBoard,
                findablesTotalThisFloor: countFindablePairs(threePairBoard.tiles)
            }
        });

        const board = useAppStore.getState().run?.board;
        expect(board).not.toBeNull();

        const hidden = board!.tiles.filter((tile) => tile.state === 'hidden');
        const first = hidden[0]!;
        const second = hidden.find((tile) => tile.pairKey !== first.pairKey)!;
        const third = hidden.find(
            (tile) => tile.pairKey !== first.pairKey && tile.pairKey !== second.pairKey
        )!;

        expect(third).toBeDefined();

        useAppStore.getState().pressTile(first.id);
        useAppStore.getState().pressTile(second.id);

        expect(useAppStore.getState().run?.status).toBe('resolving');

        useAppStore.getState().pressTile(third.id);
        expect(useAppStore.getState().run?.board?.flippedTileIds).toEqual([first.id, second.id, third.id]);

        await vi.advanceTimersByTimeAsync(2500);

        expect(useAppStore.getState().run?.status).toBe('playing');
        expect(useAppStore.getState().matchScorePop).toBeNull();

        const miss = useAppStore.getState().mismatchScorePop;
        expect(miss?.tileIdA).toBe(first.id);
        expect(miss?.tileIdB).toBe(second.id);
        expect(miss?.tileIdC).toBe(third.id);
    });

    it('resolves matches immediately so the next pair can be started right away', async () => {
        useAppStore.getState().startRun();
        notifyCurrentBoardReady();

        const memorizeDuration = useAppStore.getState().run?.timerState.memorizeRemainingMs ?? 0;
        await vi.advanceTimersByTimeAsync(memorizeDuration + 1);

        const run = useAppStore.getState().run;
        expect(run?.status).toBe('playing');

        const board = run?.board;
        expect(board).not.toBeNull();

        const pairGroups = normalPairGroups(board!);
        const firstTile = pairGroups[0]?.[0];
        const matchingTile = pairGroups[0]?.[1];
        const nextPairTile = pairGroups[1]?.[0];

        expect(firstTile).toBeDefined();
        expect(matchingTile).toBeDefined();
        expect(nextPairTile).toBeDefined();

        useAppStore.getState().pressTile(firstTile!.id);
        useAppStore.getState().pressTile(matchingTile!.id);

        const matchedRun = useAppStore.getState().run;
        expect(matchedRun?.board).not.toBeNull();
        const matchedBoard = matchedRun?.board;

        if (!matchedBoard) {
            throw new Error('Expected board to exist after immediate match resolution.');
        }

        // The match itself resolves in the same press, which is what this test is about.
        expect(matchedBoard.flippedTileIds).toHaveLength(0);
        expect(matchedBoard.tiles.find((tile) => tile.id === firstTile!.id)?.state).toBe('matched');
        expect(matchedBoard.tiles.find((tile) => tile.id === matchingTile!.id)?.state).toBe('matched');

        /*
         * Floor one is three pairs of one suit, authored so the match's pop takes at least one of
         * the other two - and when it takes both, the floor ends there and then. Either way the
         * turn resolved without waiting: if the floor is
         * still open the next tile flips on the next press, and if it is not, nothing is left to
         * flip because the break took it.
         */
        if (matchedRun?.status === 'playing') {
            // Which of the two other pairs the pop took depends on the deal, so press whatever is
            // still face down rather than a pair chosen before the match resolved.
            const stillHidden = matchedBoard.tiles.find((tile) => tile.state === 'hidden');
            expect(stillHidden).toBeDefined();
            useAppStore.getState().pressTile(stillHidden!.id);
            const runAfterNextPress = useAppStore.getState().run;
            expect(runAfterNextPress?.board).not.toBeNull();
            expect(runAfterNextPress?.board?.flippedTileIds).toContain(stillHidden!.id);
        } else {
            expect(matchedRun?.status).toBe('levelComplete');
            expect(matchedBoard.tiles.filter((tile) => tile.state === 'hidden' && tile.pairKey === nextPairTile!.pairKey)).toEqual([]);
        }
    });




    it('SIDE-013: inventory overlay and run settings modal use the same frozen run snapshot after memorize', async () => {
        useAppStore.getState().startRun();
        notifyCurrentBoardReady();
        const memorizeDuration = useAppStore.getState().run?.timerState.memorizeRemainingMs ?? 0;
        await vi.advanceTimersByTimeAsync(memorizeDuration + 1);
        expect(useAppStore.getState().run?.status).toBe('playing');

        useAppStore.getState().openInventoryFromPlaying();
        const frozenForInventory = useAppStore.getState().run;
        expect(useAppStore.getState().view).toBe('inventory');
        expect(frozenForInventory?.status).toBe('paused');
        expect(frozenForInventory?.timerState.pausedFromStatus).toBe('playing');
        expect(frozenForInventory?.gameplayCommandJournal).toEqual(
            expect.arrayContaining([expect.objectContaining({ type: 'run.pause' })])
        );

        useAppStore.getState().closeSubscreen();
        expect(useAppStore.getState().view).toBe('playing');
        expect(useAppStore.getState().run?.status).toBe('playing');
        expect(useAppStore.getState().run?.gameplayCommandJournal).toEqual(
            expect.arrayContaining([expect.objectContaining({ type: 'run.resume' })])
        );

        useAppStore.getState().openSettings('playing');
        const frozenForSettings = useAppStore.getState().run;
        expect(useAppStore.getState().view).toBe('settings');
        expect(frozenForSettings?.status).toBe('paused');
        expect(frozenForSettings?.timerState.pausedFromStatus).toBe('playing');
        expect(frozenForSettings?.timerState).toEqual(frozenForInventory?.timerState);
        expect(frozenForSettings?.gameplayCommandJournal?.filter((command) => command.type === 'run.pause')).toHaveLength(2);
    });

    it('SIDE-014: closing in-run inventory when run was cleared routes to menu instead of a blank playing shell', () => {
        useAppStore.getState().startRun();
        useAppStore.getState().openInventoryFromPlaying();
        expect(useAppStore.getState().view).toBe('inventory');
        useAppStore.setState({ run: null });
        useAppStore.getState().closeSubscreen();
        expect(useAppStore.getState().view).toBe('menu');
        expect(useAppStore.getState().run).toBeNull();
        expect(useAppStore.getState().subscreenReturnView).toBe('menu');
    });

    it('SIDE-014: closing run settings when run was cleared routes to menu', () => {
        useAppStore.getState().startRun();
        useAppStore.getState().openSettings('playing');
        expect(useAppStore.getState().view).toBe('settings');
        useAppStore.setState({ run: null });
        useAppStore.getState().closeSettings();
        expect(useAppStore.getState().view).toBe('menu');
        expect(useAppStore.getState().run).toBeNull();
        expect(useAppStore.getState().settingsReturnView).toBe('menu');
    });



























    it('GLD-P0-003: continueToNextLevel ignores non-complete runs', () => {
        const base = createNewRun(0, { echoFeedbackEnabled: false, runSeed: 30_003 });
        const statuses: RunState['status'][] = ['memorize', 'playing', 'resolving', 'paused', 'gameOver'];

        for (const status of statuses) {
            const run: RunState = { ...base, status };
            useAppStore.setState({ view: 'playing', run });

            useAppStore.getState().continueToNextLevel();

            expect(useAppStore.getState().view).toBe('playing');
            expect(useAppStore.getState().run).toBe(run);
        }
    });





    it('REG-044: menu meta screens can open settings and return to the intended surface', () => {
        useAppStore.getState().openModeSelect();
        expect(useAppStore.getState().view).toBe('modeSelect');

        useAppStore.getState().openSettings('modeSelect');
        expect(useAppStore.getState().view).toBe('settings');
        expect(useAppStore.getState().settingsReturnView).toBe('modeSelect');

        useAppStore.getState().closeSettings();
        expect(useAppStore.getState().view).toBe('modeSelect');
        expect(useAppStore.getState().run).toBeNull();

        useAppStore.getState().openCollection();
        useAppStore.getState().openSettings('collection');
        expect(useAppStore.getState().settingsReturnView).toBe('collection');

        useAppStore.getState().closeSettings();
        expect(useAppStore.getState().view).toBe('collection');

        useAppStore.getState().goToMenu();
        useAppStore.getState().openProfile();
        expect(useAppStore.getState().view).toBe('profile');
        useAppStore.getState().openSettings('profile');
        expect(useAppStore.getState().settingsReturnView).toBe('profile');
        useAppStore.getState().closeSettings();
        expect(useAppStore.getState().view).toBe('profile');
    });

    it('REG-044: impossible nested settings return targets normalize to menu', () => {
        const invalidSettingsReturn = 'settings' as unknown as Parameters<typeof useAppStore.getState>['length'];
        useAppStore.getState().openSettings(invalidSettingsReturn as never);
        expect(useAppStore.getState().settingsReturnView).toBe('menu');
        useAppStore.getState().closeSettings();
        expect(useAppStore.getState().view).toBe('menu');
    });

    it('plays pause and resume cues from store transitions', async () => {
        useAppStore.getState().startRun();
        const memorizeDuration = useAppStore.getState().run?.timerState.memorizeRemainingMs ?? 0;
        await vi.advanceTimersByTimeAsync(memorizeDuration + 1);

        useAppStore.getState().pause();
        expect(uiSfxMocks.resumeUiSfxContext).toHaveBeenCalled();
        expect(uiSfxMocks.playPauseOpenSfx).toHaveBeenCalledTimes(1);
        expect(useAppStore.getState().run?.gameplayCommandJournal).toEqual(
            expect.arrayContaining([expect.objectContaining({ type: 'run.pause' })])
        );
        expect(useAppStore.getState().run?.gameplayEventJournal).toEqual(
            expect.arrayContaining([expect.objectContaining({ type: 'run.paused' })])
        );

        useAppStore.getState().resume();
        expect(uiSfxMocks.playPauseResumeSfx).toHaveBeenCalledTimes(1);
        expect(useAppStore.getState().run?.gameplayCommandJournal).toEqual(
            expect.arrayContaining([expect.objectContaining({ type: 'run.resume' })])
        );
        expect(useAppStore.getState().run?.gameplayEventJournal).toEqual(
            expect.arrayContaining([expect.objectContaining({ type: 'run.resumed' })])
        );
    });

    it('serializes the elapsed memorize timer before manual pause clears browser timers', async () => {
        useAppStore.getState().startRun();
        notifyCurrentBoardReady();
        const initialRemainingMs = useAppStore.getState().run?.timerState.memorizeRemainingMs ?? 0;

        await vi.advanceTimersByTimeAsync(350);
        useAppStore.getState().pause();

        const paused = useAppStore.getState().run!;
        expect(paused.status).toBe('paused');
        expect(paused.timerState.memorizeRemainingMs).toBe(Math.max(0, initialRemainingMs - 350));
        expect(paused.gameplayCommandJournal?.at(-1)).toMatchObject({
            type: 'run.pause',
            timerSnapshot: { memorizeRemainingMs: Math.max(0, initialRemainingMs - 350) }
        });
    });

    it('does not play pause or resume cues for no-op transitions', () => {
        const levelComplete = { ...createNewRun(0), status: 'levelComplete' as const };
        useAppStore.setState({ view: 'playing', run: levelComplete });

        useAppStore.getState().pause();
        expect(useAppStore.getState().run).toBe(levelComplete);
        expect(uiSfxMocks.playPauseOpenSfx).not.toHaveBeenCalled();

        useAppStore.getState().resume();
        expect(useAppStore.getState().run).toBe(levelComplete);
        expect(uiSfxMocks.playPauseResumeSfx).not.toHaveBeenCalled();
    });

    it('turns an impossible paused resolving snapshot into game over without a resume cue', () => {
        const run = createNewRun(0);
        const pausedResolvingWithoutBoard: RunState = {
            ...run,
            status: 'paused',
            board: null,
            timerState: {
                ...run.timerState,
                resolveRemainingMs: 250,
                pausedFromStatus: 'resolving'
            }
        };
        useAppStore.setState({ view: 'playing', run: pausedResolvingWithoutBoard });

        useAppStore.getState().resume();

        expect(useAppStore.getState().view).toBe('gameOver');
        expect(useAppStore.getState().run?.status).toBe('gameOver');
        expect(uiSfxMocks.playPauseResumeSfx).not.toHaveBeenCalled();
    });









    it('clears stale in-run armed modes when leaving or replacing a run', () => {
        useAppStore.setState({
            view: 'playing',
            run: createNewRun(0),
            boardPinMode: true,
            peekModeArmed: true,
            tileSwapArmed: true,
            tileSwapFirstTileId: 'stale-tile'
        });

        useAppStore.getState().goToMenu();

        expect(useAppStore.getState().boardPinMode).toBe(false);
        expect(useAppStore.getState().peekModeArmed).toBe(false);
        expect(useAppStore.getState().tileSwapArmed).toBe(false);
        expect(useAppStore.getState().tileSwapFirstTileId).toBeNull();

        useAppStore.setState({
            boardPinMode: true,
            peekModeArmed: true,
            tileSwapArmed: true,
            tileSwapFirstTileId: 'stale-tile'
        });
        useAppStore.getState().startRun();

        expect(useAppStore.getState().view).toBe('playing');
        expect(useAppStore.getState().boardPinMode).toBe(false);
        expect(useAppStore.getState().peekModeArmed).toBe(false);
        expect(useAppStore.getState().tileSwapArmed).toBe(false);
        expect(useAppStore.getState().tileSwapFirstTileId).toBeNull();

        useAppStore.setState({
            boardPinMode: true,
            peekModeArmed: true,
            tileSwapArmed: true,
            tileSwapFirstTileId: 'stale-tile'
        });
        useAppStore.getState().restartRun();

        expect(useAppStore.getState().boardPinMode).toBe(false);
        expect(useAppStore.getState().peekModeArmed).toBe(false);
        expect(useAppStore.getState().tileSwapArmed).toBe(false);
        expect(useAppStore.getState().tileSwapFirstTileId).toBeNull();

        useAppStore.setState({
            boardPinMode: true,
            peekModeArmed: true,
            tileSwapArmed: true,
            tileSwapFirstTileId: 'stale-tile'
        });
        useAppStore.getState().startRun({ ...DEFAULT_CLASSIC_RUN_SETUP, chaos: true });

        expect(useAppStore.getState().boardPinMode).toBe(false);
        expect(useAppStore.getState().peekModeArmed).toBe(false);
        expect(useAppStore.getState().tileSwapArmed).toBe(false);
        expect(useAppStore.getState().tileSwapFirstTileId).toBeNull();
    });





    it('REG-088: first classic run can clear, continue, end locally, and persist first-win progress', async () => {
        useAppStore.getState().startRun();
        expect(useAppStore.getState().view).toBe('playing');
        notifyCurrentBoardReady();

        const memorizeDuration = useAppStore.getState().run?.timerState.memorizeRemainingMs ?? 0;
        await vi.advanceTimersByTimeAsync(memorizeDuration + 1);
        expect(useAppStore.getState().run?.status).toBe('playing');

        for (let floor = 1; floor <= 2; floor += 1) {
            let run = useAppStore.getState().run;
            expect(run?.board?.level).toBe(floor);

            const pairGroups = new Map<string, string[]>();
            for (const tile of run!.board!.tiles) {
                if (
                    tile.pairKey === '__wild__' ||
                    tile.pairKey === '__shop__'
                ) {
                    continue;
                }
                const ids = pairGroups.get(tile.pairKey) ?? [];
                ids.push(tile.id);
                pairGroups.set(tile.pairKey, ids);
            }

            // Every matched pair casts its element (`element-group-rules.ts`): Frost or Grove can
            // hold a card, so take the next pair whose two halves can both be turned, not a fixed order.
            for (let guard = 0; guard < 64 && useAppStore.getState().run?.status === 'playing'; guard += 1) {
                const tiles = useAppStore.getState().run!.board!.tiles;
                const ids = [...pairGroups.values()].find(
                    (group) => group.length === 2 && group.every((id) => { const t = tiles.find((tile) => tile.id === id); return t?.state === 'hidden' && !isTileFlipBlocked(t); })
                );
                if (!ids) break;
                useAppStore.getState().pressTile(ids[0]!);
                useAppStore.getState().pressTile(ids[1]!);
                // A new run holds the Gambit, so a miss waits out the decision hold (`MISS_DECISION_HOLD_MS`).
                await vi.advanceTimersByTimeAsync(MISS_DECISION_HOLD_MS + 200);
            }

            run = useAppStore.getState().run;
            expect(run?.status).toBe('levelComplete');
            expect(run?.lastLevelResult?.perfect).toBe(true);

            if (floor === 1) {
                expect(useAppStore.getState().saveData.onboardingDismissed).toBe(true);
                useAppStore.getState().continueToNextLevel();
                notifyCurrentBoardReady();
                const nextMemorizeMs = useAppStore.getState().run?.timerState.memorizeRemainingMs ?? 0;
                await vi.advanceTimersByTimeAsync(nextMemorizeMs + 1);
                expect(useAppStore.getState().run?.status).toBe('playing');
            }
        }

        const state = useAppStore.getState();
        expect(state.view).toBe('playing');
        expect(state.run?.status).toBe('levelComplete');
        expect(state.saveData.bestScore).toBeGreaterThan(0);
        expect(state.saveData.achievements.ACH_FIRST_CLEAR).toBe(true);
        // Both floors are cleared flawlessly here, and since 2026-09-29 the whole chain crosses the
        // stairs (`chain-carryover-rules.ts`): floor one's clean clear walks floor two straight up
        // to Fever, so a perfect floor two lands the first Fever and clears at it - Extreme Fever.
        // This case is about clear/continue/end and what gets persisted, so it asserts the
        // unlocks rather than pretending the chain still resets.
        // Since 2026-10-02 a plain match pops nothing on a realm floor (`elementPopSpec`), so how fast
        // the ladder climbs depends on the reactions the seed deals; the clear still lands at Fever.
        expect(state.newlyUnlockedAchievements).toContain('ACH_EXTREME_FEVER');
        // The seeded layout can also unlock Chain Reaction; every reported unlock must persist.
        for (const id of state.newlyUnlockedAchievements) expect(state.saveData.achievements[id]).toBe(true);
        expect(state.run?.stats.highestLevel).toBe(2);
        expect(state.run?.stats.levelsCleared).toBe(2);
        expect(state.run?.achievementsEnabled).toBe(true);

        useAppStore.getState().endRun();
        expect(useAppStore.getState().view).toBe('menu');
        expect(useAppStore.getState().run).toBeNull();
    });
});


describe('useAppStore restartRun menu modes', () => {
    beforeEach(() => {
        window.localStorage.clear();
        vi.useFakeTimers();
        resetStore();
    });

    afterEach(() => {
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
    });


    it('restartRun keeps the guided safe first floor until onboarding is completed', () => {
        const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(1.1 / 0x7fffffff);
        try {
            useAppStore.setState({
                saveData: {
                    ...useAppStore.getState().saveData,
                    onboardingDismissed: false
                }
            });
            useAppStore.getState().startRun();
            const started = useAppStore.getState().run;

            useAppStore.setState({
                run: createRunSummary({ ...started!, status: 'gameOver', runEndReason: 'quit' }, []),
                view: 'gameOver'
            });

            useAppStore.getState().restartRun();

            const next = useAppStore.getState().run;
            expect(next?.gameMode).toBe('endless');
            expect(next?.activeMutators).toEqual([]);
            expect(next?.findablesTotalThisFloor).toBe(0);
        } finally {
            randomSpy.mockRestore();
        }
    });


    it('restartRun after Pin vow keeps maxPinsTotalRun contract', async () => {
        useAppStore.getState().startRun({ ...DEFAULT_CLASSIC_RUN_SETUP, vows: ['pin_vow'] });
        notifyCurrentBoardReady();
        const started = useAppStore.getState().run;
        expect(started?.activeContract).toEqual({
            noShuffle: false,
            maxMismatches: null,
            maxPinsTotalRun: 10
        });

        const memorizeDuration = started?.timerState.memorizeRemainingMs ?? 0;
        await vi.advanceTimersByTimeAsync(memorizeDuration + 1);
        expect(useAppStore.getState().run?.status).toBe('playing');

        useAppStore.getState().restartRun();

        expect(useAppStore.getState().run?.activeContract).toEqual({
            noShuffle: false,
            maxMismatches: null,
            maxPinsTotalRun: 10
        });
    });
});

describe('a run put down and picked up again', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        resetStore();
        window.localStorage.clear();
    });

    afterEach(() => {
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
        vi.clearAllMocks();
    });

    it('keeps the run from its start, paused when the player pauses, and forgets it on a retreat', () => {
        useAppStore.getState().startRun();
        const started = useAppStore.getState().run!;
        expect(readSuspendedRun()?.run.runSeed).toBe(started.runSeed);
        notifyCurrentBoardReady();
        useAppStore.getState().pause();
        expect(readSuspendedRun()?.run.status).toBe('paused');
        useAppStore.getState().endRun();
        expect(readSuspendedRun()).toBeNull();
    });

    it('pauses and keeps the run when the window loses focus (alt-tab, the Steam overlay), not on a control blurring', () => {
        useAppStore.getState().startRun();
        notifyCurrentBoardReady();
        vi.advanceTimersByTime((useAppStore.getState().run?.timerState.memorizeRemainingMs ?? 0) + 1000);
        expect(useAppStore.getState().run?.status).toBe('playing');

        const button = document.createElement('button');
        document.body.appendChild(button);
        button.focus();
        button.blur();
        expect(useAppStore.getState().run?.status).toBe('playing');
        button.remove();

        window.dispatchEvent(new FocusEvent('blur'));
        expect(useAppStore.getState().run?.status).toBe('paused');
        expect(readSuspendedRun()?.run.status).toBe('paused');
    });

    it('installs blur beside the visibility and pagehide triggers', () => {
        const win = new EventTarget() as unknown as Window;
        let visibility: DocumentVisibilityState = 'visible';
        const docTarget = new EventTarget();
        const doc = {
            addEventListener: docTarget.addEventListener.bind(docTarget),
            get visibilityState() {
                return visibility;
            }
        } as unknown as Document;
        const putDown = vi.fn();
        installRunPutDownTriggers(win, doc, putDown);

        win.dispatchEvent(new Event('blur'));
        expect(putDown).toHaveBeenCalledTimes(1);
        win.dispatchEvent(new Event('pagehide'));
        expect(putDown).toHaveBeenCalledTimes(2);
        docTarget.dispatchEvent(new Event('visibilitychange'));
        expect(putDown).toHaveBeenCalledTimes(2);
        visibility = 'hidden';
        docTarget.dispatchEvent(new Event('visibilitychange'));
        expect(putDown).toHaveBeenCalledTimes(3);
    });

    it('deleting all progress starts a fresh profile, keeps the settings, and forgets the run put down', async () => {
        const saveData = createDefaultSaveData();
        const settings = { ...saveData.settings, reduceMotion: true };
        useAppStore.setState({ saveData: { ...saveData, bestScore: 9001, settings }, settings });
        writeSuspendedRun(createNewRun(0, { runSeed: 3 }), null);
        useAppStore.setState({ suspendedRun: summarizeSuspendedRun(readSuspendedRun()) });

        await useAppStore.getState().deleteAllProgress();
        const state = useAppStore.getState();
        expect(state.saveData.bestScore).toBe(0);
        expect(state.saveData.runHistory ?? []).toEqual([]);
        expect(state.settings.reduceMotion).toBe(true);
        expect(state.suspendedRun).toBeNull();
        expect(readSuspendedRun()).toBeNull();
    });

    it('importing a profile takes its progress, keeps the settings of this device, and drops the run put down here', async () => {
        const saveData = createDefaultSaveData();
        const settings = { ...saveData.settings, reduceMotion: true };
        useAppStore.setState({ saveData: { ...saveData, settings }, settings });
        writeSuspendedRun(createNewRun(0, { runSeed: 4 }), null);

        await useAppStore.getState().importSaveData({ ...createDefaultSaveData(), bestScore: 5_150 });
        const state = useAppStore.getState();
        expect(state.saveData.bestScore).toBe(5_150);
        expect(state.settings.reduceMotion).toBe(true);
        expect(readSuspendedRun()).toBeNull();
    });

    it('offers the run back paused where it was left, and plays on from there', () => {
        useAppStore.getState().startRun();
        notifyCurrentBoardReady();
        useAppStore.getState().pause();
        const left = useAppStore.getState().run!;
        // A new launch: the store starts empty, with the snapshot on disk.
        resetStore();
        writeSuspendedRun(left, createDefaultSaveData());
        useAppStore.setState({ suspendedRun: summarizeSuspendedRun(readSuspendedRun()) });

        useAppStore.getState().continueSuspendedRun();
        const state = useAppStore.getState();
        expect(state.view).toBe('playing');
        expect(state.suspendedRun).toBeNull();
        expect(state.run?.status).toBe('paused');
        expect(state.run?.board?.tiles).toEqual(left.board?.tiles);
        useAppStore.getState().resume();
        expect(useAppStore.getState().run?.status).not.toBe('paused');
    });

    it('Save and leave goes to the menu with the run kept for Continue, and Abandon does not', () => {
        useAppStore.getState().startRun();
        notifyCurrentBoardReady();
        useAppStore.getState().pause();
        const left = useAppStore.getState().run!;

        useAppStore.getState().leaveRunForLater();
        const state = useAppStore.getState();
        expect(state.view).toBe('menu');
        expect(state.run).toBeNull();
        expect(state.suspendedRun?.floor).toBe(left.board!.level);
        expect(readSuspendedRun()?.run.board?.tiles).toEqual(left.board?.tiles);

        useAppStore.getState().continueSuspendedRun();
        expect(useAppStore.getState().run?.status).toBe('paused');
        useAppStore.getState().goToMenu();
        expect(readSuspendedRun()).toBeNull();
    });
});

describe('useAppStore replay record (R13)', () => {
    beforeEach(() => {
        window.localStorage.clear();
        vi.useFakeTimers();
        resetStore();
    });

    afterEach(() => {
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
    });

    /** Ends a run through the store's own resolution path: a paused resolve with no board is game over. */
    const endARun = (): void => {
        const run = createNewRun(0);
        useAppStore.setState({
            view: 'playing',
            run: {
                ...run,
                status: 'paused',
                board: null,
                timerState: { ...run.timerState, resolveRemainingMs: 250, pausedFromStatus: 'resolving' }
            }
        });
        useAppStore.getState().resume();
        expect(useAppStore.getState().view).toBe('gameOver');
    };

    const replay = () => summarizeReplayRecord(useAppStore.getState().saveData.playerStats?.replayRecord);

    it('records the end, then Play again from the results screen as one replay', () => {
        endARun();
        expect(replay()).toMatchObject({ runsEnded: 1, replays: 0, awaitingReplay: true });

        vi.advanceTimersByTime(42_000);
        useAppStore.getState().restartRun();
        expect(replay()).toMatchObject({
            runsEnded: 1,
            replays: 1,
            replaysFromResults: 1,
            replaysSameSession: 1,
            replaysWithinTenMinutes: 1,
            medianSecondsToNextRun: 42,
            awaitingReplay: false
        });

        // A restart in the middle of the next run follows no end: nothing more is counted.
        useAppStore.getState().restartRun();
        expect(replay().replays).toBe(1);
    });

    it('counts a run started from the menu after an end, but not as one from the results screen', () => {
        endARun();
        useAppStore.getState().goToMenu();
        useAppStore.getState().startRun();
        expect(replay()).toMatchObject({ runsEnded: 1, replays: 1, replaysFromResults: 0 });
    });

    it('counts nothing for a first run with no end before it', () => {
        useAppStore.getState().startRun();
        expect(useAppStore.getState().saveData.playerStats?.replayRecord).toBeUndefined();
    });
});

describe('today\'s descent in the store (daily seed)', () => {
    beforeEach(() => {
        window.localStorage.clear();
        vi.useFakeTimers();
        vi.setSystemTime(Date.parse('2026-12-11T22:30:00Z'));
        resetStore();
    });

    afterEach(() => {
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
    });

    /** Ends the live run through the store's own resolution path: a paused resolve with no board is game over. */
    const endTheRun = (): void => {
        const run = useAppStore.getState().run!;
        useAppStore.setState({
            view: 'playing',
            run: { ...run, status: 'paused', board: null, timerState: { ...run.timerState, resolveRemainingMs: 250, pausedFromStatus: 'resolving' } }
        });
        useAppStore.getState().resume();
        expect(useAppStore.getState().view).toBe('gameOver');
    };

    const today = () => useAppStore.getState().saveData.playerStats?.dailySeed?.days.find((day) => day.dateKey === '20261211');

    it('spends the day as the first attempt starts, so leaving it does not give the day back', () => {
        useAppStore.getState().startDailySeedRun();
        expect(useAppStore.getState().run?.dailySeed).toEqual({ dateKey: '20261211', counted: true });
        expect(today()).toMatchObject({ ended: false });

        useAppStore.getState().goToMenu();
        useAppStore.getState().startDailySeedRun();
        // The same board, counted nothing.
        expect(useAppStore.getState().run?.dailySeed).toEqual({ dateKey: '20261211', counted: false });
        endTheRun();
        expect(today()).toMatchObject({ ended: false, score: 0 });
        expect(useAppStore.getState().saveData.playerStats?.dailySeed?.daysPlayed).toBe(1);
    });

    it('writes the counted attempt\'s ending to the day, even when it ends after midnight', () => {
        useAppStore.getState().startDailySeedRun();
        vi.setSystemTime(Date.parse('2026-12-12T00:10:00Z'));
        endTheRun();
        expect(today()).toMatchObject({ ended: true });
        expect(useAppStore.getState().run?.dailySeed).toEqual({ dateKey: '20261211', counted: true });
        // The next day is a new attempt.
        useAppStore.getState().startDailySeedRun();
        expect(useAppStore.getState().run?.dailySeed).toEqual({ dateKey: '20261212', counted: true });
    });
});

describe('the demo flavour in the store (content-lock.ts)', () => {
    beforeEach(() => {
        window.localStorage.clear();
        vi.useFakeTimers();
        vi.setSystemTime(Date.parse('2026-12-11T22:30:00Z'));
        resetStore();
        activateContentLockFromEnv('demo');
    });

    afterEach(() => {
        setActiveContentLock(FULL_CONTENT_LOCK);
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
    });

    it('starts no Today\'s descent and spends no day', () => {
        const before = useAppStore.getState().saveData;
        useAppStore.getState().startDailySeedRun();
        expect(useAppStore.getState().run).toBeNull();
        expect(useAppStore.getState().saveData).toBe(before);
    });

    it('keeps the ban list closed and starts runs on the held-back relics with only the open kit', () => {
        useAppStore.getState().toggleRelicBan('cinder_heart');
        expect(useAppStore.getState().saveData.relicBans).toBeUndefined();
        useAppStore.getState().startRun({ ...DEFAULT_CLASSIC_RUN_SETUP, kit: 'sapper' });
        const run = useAppStore.getState().run!;
        expect(run.startingKit).toBeUndefined();
        expect(run.relicBans).toEqual(legalRelicBans(DEMO_HELD_BACK_RELIC_IDS, GAME_RULES_VERSION));
        useAppStore.getState().goToMenu();
        useAppStore.getState().startRun({ ...DEFAULT_CLASSIC_RUN_SETUP, kit: 'seer' });
        expect(useAppStore.getState().run?.startingKit).toBe('seer');
        // Play again keeps the demo's kit and list.
        useAppStore.getState().restartRun();
        expect(useAppStore.getState().run?.startingKit).toBe('seer');
        expect(useAppStore.getState().run?.relicBans).toEqual(legalRelicBans(DEMO_HELD_BACK_RELIC_IDS, GAME_RULES_VERSION));
    });
});
