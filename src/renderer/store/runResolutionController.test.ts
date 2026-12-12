import { describe, expect, it, vi } from 'vitest';
import type { AchievementId, BoardState, RunState, SaveData, Settings, Tile, ViewState } from '../../shared/contracts';
import { createNewRun } from '../../shared/game-core';
import { createDefaultSaveData } from '../../shared/save-data';
import { getModeRecords } from '../../shared/mode-records';
import { enableDebugPeek } from '../../shared/run-timer-rules';
import type { MatchScorePop, MismatchScorePop } from './matchScorePop';
import { createRunResolutionController } from './runResolutionController';
import { steamLeaderboardRunFrom } from './steamRunStats';

const gameSfxMocks = vi.hoisted(() => ({
    playDeepGameSfx: vi.fn(),
    playFloorClearSfx: vi.fn(),
    playMatchPayoffSfx: vi.fn(),
    playResolveSfx: vi.fn(),
    resumeAudioContext: vi.fn()
}));

const telemetryMocks = vi.hoisted(() => ({
    trackEvent: vi.fn()
}));

vi.mock('../audio/gameSfx', () => gameSfxMocks);
vi.mock('../../shared/telemetry', () => telemetryMocks);

type ResolutionPatch = Partial<{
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
}>;

interface Harness {
    patches: ResolutionPatch[];
    persistSaveData: ReturnType<typeof vi.fn>;
    persistSaveDataThenUnlockAchievements: ReturnType<typeof vi.fn>;
    publishRunStats: ReturnType<typeof vi.fn>;
    publishLeaderboardRun: ReturnType<typeof vi.fn>;
    state: {
        run: RunState | null;
        runStartSaveData: SaveData | null;
        saveData: SaveData;
    } & ResolutionPatch;
    controller: ReturnType<typeof createRunResolutionController>;
}

const runSurfaceReset = {
    boardPinMode: false,
    matchScorePop: null,
    mismatchScorePop: null,
    peekModeArmed: false,
    tileSwapArmed: false,
    tileSwapFirstTileId: null
} satisfies ResolutionPatch;

const createHarness = (run: RunState | null = null): Harness => {
    const saveData = createDefaultSaveData();
    const state: Harness['state'] = {
        run,
        runStartSaveData: saveData,
        saveData,
        ...runSurfaceReset,
        view: 'playing'
    };
    const patches: ResolutionPatch[] = [];
    const persistSaveData = vi.fn(async (nextSave: SaveData) => nextSave);
    const persistSaveDataThenUnlockAchievements = vi.fn(async () => ({ failures: [] }));
    const publishRunStats = vi.fn();
    const publishLeaderboardRun = vi.fn();
    const controller = createRunResolutionController({
        getSfxGain: () => 0.5,
        getState: () => state,
        persistSaveData,
        persistSaveDataThenUnlockAchievements,
        publishRunStats,
        publishLeaderboardRun,
        runSurfaceReset,
        setState: (patch) => {
            patches.push(patch);
            Object.assign(state, patch);
        }
    });

    return {
        controller,
        patches,
        persistSaveData,
        persistSaveDataThenUnlockAchievements,
        publishRunStats,
        publishLeaderboardRun,
        state
    };
};

const tile = (id: string, pairKey: string, state: Tile['state'] = 'hidden'): Tile => ({
    id,
    label: id,
    pairKey,
    state,
    symbol: id
});

const board = (tiles: Tile[], overrides: Partial<BoardState> = {}): BoardState => ({
    columns: 2,
    featuredObjectiveId: null,
    flippedTileIds: [],
    floorArchetypeId: null,
    level: 1,
    matchedPairs: 0,
    pairCount: Math.floor(tiles.length / 2),
    rows: Math.ceil(tiles.length / 2),
    tiles,
    ...overrides
});

describe('runResolutionController', () => {
    it('applies level-complete runs, updates save data, and persists without achievement bridge work when no unlocks fire', () => {
        const baseRun = createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless' });
        const harness = createHarness(baseRun);
        const levelCompleteRun: RunState = {
            ...baseRun,
            achievementsEnabled: false,
            status: 'levelComplete',
            stats: {
                ...baseRun.stats,
                bestScore: 250,
                totalScore: 250
            }
        };

        harness.controller.applyResolvedRun(levelCompleteRun);

        expect(harness.state.run?.status).toBe('levelComplete');
        expect(harness.state.view).toBe('playing');
        expect(harness.state.saveData.bestScore).toBe(250);
        expect(harness.state.newlyUnlockedAchievements).toEqual([]);
        expect(harness.persistSaveData).toHaveBeenCalledWith(harness.state.saveData);
        expect(harness.persistSaveDataThenUnlockAchievements).not.toHaveBeenCalled();
        expect(gameSfxMocks.playFloorClearSfx).toHaveBeenCalledWith(0.5);
    });

    it('keeps the starting kit a floor was cleared with across runs, and only from a run that counts achievements', () => {
        const kitted = createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless', startingKit: 'seer' });
        expect(kitted.startingKit).toBe('seer');
        const cleared = (run: RunState): RunState => ({ ...run, status: 'levelComplete', stats: { ...run.stats, levelsCleared: 1 } });
        const harness = createHarness(kitted);
        harness.controller.applyResolvedRun(cleared(kitted));
        expect(harness.state.saveData.playerStats?.startingKitsCleared).toEqual(['seer']);
        const practice = createHarness({ ...kitted, achievementsEnabled: false });
        practice.controller.applyResolvedRun(cleared({ ...kitted, achievementsEnabled: false }));
        expect(practice.state.saveData.playerStats?.startingKitsCleared).toBeUndefined();
    });

    /*
     * The mode's own card promises this before anyone starts: "A shared game does not set your
     * personal best or write a run to your history." It was enforced by one branch and asserted by
     * nothing, which is the shape of defect this batch has been finding all along — and it is also
     * what lets REG-051 keep saying no multiplayer field is persisted.
     */
    describe('a shared game does not touch this save', () => {
        const finishedRun = (run: RunState): RunState => ({
            ...run,
            status: 'gameOver',
            stats: { ...run.stats, bestScore: 4200, highestLevel: 6, levelsCleared: 5, totalScore: 4200 }
        });

        it('writes no best score, no history and no summary for a pass-and-play run', () => {
            const baseRun = createNewRun(0, {
                echoFeedbackEnabled: false,
                gameMode: 'endless',
                passAndPlaySeats: 2
            });
            const harness = createHarness(baseRun);
            const before = harness.state.saveData;

            harness.controller.applyResolvedRun(finishedRun(baseRun));

            expect(harness.state.view, 'the table still sees its results screen').toBe('gameOver');
            expect(harness.state.run?.lastRunSummary, 'the summary is still built for the screen').not.toBeNull();
            expect(harness.state.saveData.bestScore, 'personal best').toBe(before.bestScore);
            expect(harness.state.saveData.runHistory ?? [], 'run history').toEqual(before.runHistory ?? []);
            expect(harness.state.saveData.lastRunSummary, 'last run summary').toEqual(before.lastRunSummary);
            expect(harness.state.newlyUnlockedAchievements, 'achievements').toEqual([]);
        });

        it('still writes all of it for the same run played alone, so the guard is the seats and not a no-op', () => {
            const baseRun = createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless' });
            const harness = createHarness(baseRun);

            harness.controller.applyResolvedRun(finishedRun(baseRun));

            expect(harness.state.saveData.bestScore).toBe(4200);
            expect(harness.state.saveData.runHistory ?? []).toHaveLength(1);
            expect(harness.state.saveData.lastRunSummary).not.toBeNull();
        });

        it('leaves the profile with no mode record to show for it', () => {
            // Profile's per-mode records are derived from run history rather than written beside
            // it, so a shared game that writes no history cannot set a record either. Asserted
            // rather than assumed: it is the reason the earlier check is enough.
            const baseRun = createNewRun(0, {
                echoFeedbackEnabled: false,
                gameMode: 'endless',
                passAndPlaySeats: 4
            });
            const harness = createHarness(baseRun);

            harness.controller.applyResolvedRun(finishedRun(baseRun));

            expect(getModeRecords(harness.state.saveData.runHistory ?? [])).toEqual([]);
        });

        it('creates a pass-and-play run with achievements already disabled, like practice', () => {
            expect(
                createNewRun(0, { gameMode: 'endless', passAndPlaySeats: 3 }).achievementsEnabled
            ).toBe(false);
            expect(createNewRun(0, { gameMode: 'endless' }).achievementsEnabled).toBe(true);
        });
    });

    it('deactivates debug reveal through the gameplay core when a phase ends', () => {
        const baseRun = enableDebugPeek(
            createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless' }),
            false
        );
        const harness = createHarness(baseRun);

        harness.controller.applyResolvedRun({ ...baseRun, status: 'levelComplete' });

        expect(harness.state.run).toMatchObject({
            debugPeekActive: false,
            timerState: { debugRevealRemainingMs: null },
            gameplayCommandJournal: [
                expect.objectContaining({ type: 'debug.reveal_deactivate', reason: 'phase_ended' })
            ],
            gameplayEventJournal: [
                expect.objectContaining({ type: 'debug.reveal_deactivated', reason: 'phase_ended' }),
                expect.objectContaining({ type: 'feedback.requested', cue: 'debug.reveal.phase_ended' })
            ]
        });
    });

    it('turns game-over runs into summaries, resets run surface state, and tracks completion', () => {
        const baseRun = createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless' });
        const harness = createHarness(baseRun);
        Object.assign(harness.state, {
            boardPinMode: true,
            peekModeArmed: true,
            tileSwapArmed: true,
            tileSwapFirstTileId: baseRun.board!.tiles[0]?.id ?? null
        });
        const gameOverRun: RunState = {
            ...baseRun,
            achievementsEnabled: false,
            status: 'gameOver',
            stats: {
                ...baseRun.stats,
                bestScore: 500,
                highestLevel: 3,
                totalScore: 500
            }
        };

        harness.controller.applyResolvedRun(gameOverRun);

        expect(harness.state.view).toBe('gameOver');
        expect(harness.state.run?.status).toBe('gameOver');
        expect(harness.state.run?.lastRunSummary).not.toBeNull();
        expect(harness.state.saveData.lastRunSummary).toEqual(harness.state.run?.lastRunSummary);
        expect(harness.state.saveData.bestScore).toBe(500);
        expect(harness.state.boardPinMode).toBe(false);
        expect(harness.state.peekModeArmed).toBe(false);
        expect(harness.state.tileSwapArmed).toBe(false);
        expect(harness.state.tileSwapFirstTileId).toBeNull();
        expect(telemetryMocks.trackEvent).toHaveBeenCalledWith(
            'run_complete',
            expect.objectContaining({ highestLevel: 3, totalScore: 500 })
        );
    });

    it('normalizes malformed summary arrays before run completion telemetry', () => {
        const baseRun = createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless' });
        const harness = createHarness(baseRun);
        const gameOverRun: RunState = {
            ...baseRun,
            achievementsEnabled: false,
            activeMutators: { length: 3 },
            status: 'gameOver',
            stats: {
                ...baseRun.stats,
                bestScore: 200,
                highestLevel: 2,
                totalScore: 200
            }
        } as unknown as RunState;

        harness.controller.applyResolvedRun(gameOverRun);

        expect(telemetryMocks.trackEvent).toHaveBeenCalledWith(
            'run_complete',
            expect.objectContaining({
                mutatorCount: 0
            })
        );
    });

    it('sets the achievement bridge notice when unlock persistence reports failures', async () => {
        const baseRun = createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless' });
        const harness = createHarness(baseRun);
        harness.persistSaveDataThenUnlockAchievements.mockResolvedValueOnce({
            failures: [{ id: 'ACH_FIRST_CLEAR', result: { ok: false, reason: 'not_connected' } }]
        });
        const levelCompleteRun: RunState = {
            ...baseRun,
            achievementsEnabled: true,
            status: 'levelComplete',
            stats: {
                ...baseRun.stats,
                levelsCleared: 1
            }
        };

        harness.controller.applyResolvedRun(levelCompleteRun);
        await Promise.resolve();

        expect(harness.persistSaveData).not.toHaveBeenCalled();
        expect(harness.persistSaveDataThenUnlockAchievements).toHaveBeenCalledWith(
            expect.objectContaining({
                achievements: expect.objectContaining({ ACH_FIRST_CLEAR: true })
            }),
            ['ACH_FIRST_CLEAR']
        );
        expect(harness.state.newlyUnlockedAchievements).toEqual(['ACH_FIRST_CLEAR']);
        expect(harness.state.achievementBridgeNotice).toBe(
            'Some achievements could not sync with Steam. Your unlocks are saved in this build.'
        );
    });

    it('does not replay earlier achievement unlocks across rapid sequential resolutions', () => {
        const baseRun = createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless' });
        const harness = createHarness(baseRun);
        const firstClearRun: RunState = {
            ...baseRun,
            achievementsEnabled: true,
            status: 'levelComplete',
            stats: {
                ...baseRun.stats,
                levelsCleared: 1
            }
        };

        harness.controller.applyResolvedRun(firstClearRun);
        expect(harness.state.newlyUnlockedAchievements).toEqual(['ACH_FIRST_CLEAR']);
        expect(harness.persistSaveDataThenUnlockAchievements).toHaveBeenLastCalledWith(
            expect.objectContaining({
                achievements: expect.objectContaining({
                    ACH_FIRST_CLEAR: true,
                    ACH_LEVEL_FIVE: false
                })
            }),
            ['ACH_FIRST_CLEAR']
        );

        const levelFiveRun: RunState = {
            ...firstClearRun,
            stats: {
                ...firstClearRun.stats,
                highestLevel: 5
            }
        };

        harness.controller.applyResolvedRun(levelFiveRun);

        expect(harness.state.newlyUnlockedAchievements).toEqual(['ACH_LEVEL_FIVE']);
        expect(harness.state.saveData.achievements).toMatchObject({
            ACH_FIRST_CLEAR: true,
            ACH_LEVEL_FIVE: true
        });
        expect(harness.state.saveData.unlocks).toEqual(['achievement:ACH_FIRST_CLEAR', 'achievement:ACH_LEVEL_FIVE']);
        expect(harness.persistSaveDataThenUnlockAchievements).toHaveBeenLastCalledWith(
            expect.objectContaining({
                achievements: expect.objectContaining({
                    ACH_FIRST_CLEAR: true,
                    ACH_LEVEL_FIVE: true
                }),
                unlocks: ['achievement:ACH_FIRST_CLEAR', 'achievement:ACH_LEVEL_FIVE']
            }),
            ['ACH_LEVEL_FIVE']
        );
    });




    it('plays a payoff cue from the match pop payload when a board resolve creates match feedback', () => {
        const baseRun = createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless' });
        const matchBoard = board([
            {
                ...tile('a1', 'a', 'flipped'),
                findableKind: 'score_glint',
                tileTraitKind: 'conduit'
            },
            tile('b1', 'b'),
            {
                ...tile('a2', 'a', 'flipped'),
                findableKind: 'score_glint',
                tileTraitKind: 'conduit'
            },
            { ...tile('b2', 'b'), tileTraitKind: 'echo' }
        ], { flippedTileIds: ['a1', 'a2'] });
        const run: RunState = {
            ...baseRun,
            status: 'resolving',
            board: matchBoard,
            findablesClaimedThisFloor: 0,
            findablesTotalThisFloor: 1,
            stats: {
                ...baseRun.stats,
                currentStreak: 2,
                matchesFound: 2,
                tries: 2
            }
        };
        const harness = createHarness(run);

        harness.controller.applyResolveBoardTurn(run);

        expect(harness.state.matchScorePop).not.toBeNull();
        expect(harness.state.matchScorePop).toMatchObject({
            pickupRewardText: expect.any(String),
            traitInteractionTexts: ['Conduit: adjacent trait charge', 'Conduit + Echo: peek spark'],
            key: expect.stringContaining('board-turn:')
        });
        expect(harness.state.run?.gameplayEventJournal).toContainEqual(expect.objectContaining({
            type: 'board.turn_resolved',
            matchedFindableKind: 'score_glint',
            traitInteractionTags: ['conduit:adjacent-score', 'conduit:echo-peek'],
            floaterTileIds: ['a1', 'a2']
        }));
        expect(harness.state.run?.gameplayCommandJournal).toContainEqual(expect.objectContaining({
            type: 'board.turn_resolve'
        }));
        expect(gameSfxMocks.playResolveSfx).toHaveBeenCalledWith(run, expect.any(Object), 0.5);
        expect(gameSfxMocks.playMatchPayoffSfx).toHaveBeenCalledWith(0.5, harness.state.matchScorePop);
    });

    it('does not play a payoff cue for mismatch-only board resolves', () => {
        const baseRun = createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless' });
        const mismatchBoard = board([tile('a1', 'a', 'flipped'), tile('b1', 'b', 'flipped')], {
            flippedTileIds: ['a1', 'b1']
        });
        const run: RunState = {
            ...baseRun,
            status: 'resolving',
            board: mismatchBoard,
            stats: {
                ...baseRun.stats,
                currentStreak: 3,
                matchesFound: 3,
                tries: 3
            }
        };
        const harness = createHarness(run);

        harness.controller.applyResolveBoardTurn(run);

        expect(harness.state.mismatchScorePop).not.toBeNull();
        expect(gameSfxMocks.playResolveSfx).toHaveBeenCalledWith(run, expect.any(Object), 0.5);
        expect(gameSfxMocks.playMatchPayoffSfx).not.toHaveBeenCalled();
    });

    it('applies immediate game-over reset after resolved-run processing', () => {
        const baseRun = createNewRun(0, { echoFeedbackEnabled: false, gameMode: 'endless' });
        const harness = createHarness(baseRun);
        Object.assign(harness.state, {
            boardPinMode: true,
            peekModeArmed: true,
            tileSwapArmed: true,
            tileSwapFirstTileId: baseRun.board!.tiles[0]?.id ?? null
        });

        harness.controller.applyImmediateGameOverFromTilePress({
            ...baseRun,
            achievementsEnabled: false,
            status: 'gameOver'
        });

        expect(harness.state.view).toBe('gameOver');
        expect(harness.state.boardPinMode).toBe(false);
        expect(harness.state.peekModeArmed).toBe(false);
        expect(harness.state.tileSwapArmed).toBe(false);
        expect(harness.state.tileSwapFirstTileId).toBeNull();
        expect(harness.patches.at(-1)).toEqual(runSurfaceReset);
    });

    it('records a finished run in the history, so it survives the next one starting', () => {
        const baseRun = createNewRun(0);
        const harness = createHarness(baseRun);

        harness.controller.applyResolvedRun({
            ...baseRun,
            status: 'gameOver',
            stats: { ...baseRun.stats, bestScore: 700, highestLevel: 5, totalScore: 700 }
        });

        const history = harness.state.saveData.runHistory ?? [];
        expect(history).toHaveLength(1);
        expect(history[0]?.mode).toBe('Classic Dungeon');
        expect(history[0]?.highestLevel).toBe(5);
        expect(history[0]?.totalScore).toBe(700);
        expect(history[0]?.shareKey).toMatch(/^md1:classic:/u);
        expect(Number.isNaN(Date.parse(history[0]?.endedAtIso ?? ''))).toBe(false);
    });

    it('keeps the run before it rather than replacing the history each time', () => {
        const baseRun = createNewRun(0);
        const harness = createHarness(baseRun);
        harness.state.saveData = {
            ...harness.state.saveData,
            runHistory: [
                {
                    endedAtIso: '2026-09-01T09:00:00.000Z',
                    highestLevel: 2,
                    mode: 'Practice',
                    shareKey: 'md1:practice:33:77',
                    totalScore: 100
                }
            ]
        };

        harness.controller.applyResolvedRun({
            ...baseRun,
            status: 'gameOver',
            stats: { ...baseRun.stats, bestScore: 700, highestLevel: 5, totalScore: 700 }
        });

        const history = harness.state.saveData.runHistory ?? [];
        expect(history.map((entry) => entry.mode)).toEqual(['Classic Dungeon', 'Practice']);
    });

    it('sends Steam the profile totals once a recorded run ends, and nothing for a test-pace run (SR-B4)', () => {
        const baseRun = createNewRun(0);
        const harness = createHarness(baseRun);
        harness.controller.applyResolvedRun({
            ...baseRun,
            status: 'gameOver',
            stats: { ...baseRun.stats, highestLevel: 5 }
        });
        expect(harness.publishRunStats).toHaveBeenCalledTimes(1);
        const sent = harness.publishRunStats.mock.calls[0]?.[0] as SaveData;
        expect(sent.playerStats?.runsFinished).toBe(1);
        expect(sent).toBe(harness.state.saveData);

        const fastRun = { ...createNewRun(0), descentPace: 'fast' as const };
        const fast = createHarness(fastRun);
        fast.controller.applyResolvedRun({ ...fastRun, status: 'gameOver' });
        expect(fast.publishRunStats).not.toHaveBeenCalled();
    });

    it('offers a recorded run to the Steam leaderboards once, and a test-pace run never (SR-B5)', () => {
        const baseRun = createNewRun(0);
        const harness = createHarness(baseRun);
        const ended: RunState = { ...baseRun, status: 'gameOver', stats: { ...baseRun.stats, highestLevel: 5, totalScore: 900 } };
        harness.controller.applyResolvedRun(ended);
        expect(harness.publishLeaderboardRun).toHaveBeenCalledTimes(1);
        const sentRun = harness.publishLeaderboardRun.mock.calls[0]?.[0] as RunState;
        const entry = steamLeaderboardRunFrom(sentRun);
        expect(entry).toMatchObject({ testPace: false, sharedTable: false, debugUsed: false, practiceMode: false });
        expect(entry?.score).toBe(sentRun.lastRunSummary?.totalScore);
        expect(entry?.floor).toBe(sentRun.lastRunSummary?.highestLevel);
        // The same ended run resolving again (the controller does not guard it) keys the same, so main uploads once.
        harness.controller.applyResolvedRun({ ...harness.state.run!, status: 'gameOver' });
        const again = harness.publishLeaderboardRun.mock.calls.at(-1)?.[0] as RunState;
        expect(steamLeaderboardRunFrom(again)?.runKey).toBe(entry?.runKey);

        const fastRun = { ...createNewRun(0), descentPace: 'fast' as const };
        const fast = createHarness(fastRun);
        fast.controller.applyResolvedRun({ ...fastRun, status: 'gameOver' });
        expect(fast.publishLeaderboardRun).not.toHaveBeenCalled();
    });
});
